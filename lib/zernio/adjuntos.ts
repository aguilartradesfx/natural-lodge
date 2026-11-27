import 'server-only';
import { createHash } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { ZERNIO_BASE, type Obj } from './cliente';
import { extensionDeMime, tipoDeAdjunto } from './adjuntos-tipos';

// Adjuntos de los mensajes (fotos, notas de voz, videos, documentos). Meta borra los
// archivos después de un tiempo, así que se bajan apenas llega el mensaje y quedan en el
// bucket PRIVADO crm-adjuntos. El panel los abre con enlaces firmados.

export const BUCKET_ADJUNTOS = 'crm-adjuntos';
const MAXIMO = 50 * 1024 * 1024;

export interface AdjuntoGuardado {
  bucket: string;
  path: string;
  /** MIME (image/jpeg, audio/ogg…). */
  tipo: string;
  nombre: string;
  tamano: number;
}

function esZernio(url: string): boolean {
  try {
    const host = new URL(url).hostname;
    return host === 'zernio.com' || host.endsWith('.zernio.com');
  } catch {
    return false;
  }
}

/** La llave de Zernio solo viaja a Zernio: una URL de adjunto puede venir de cualquier lado. */
async function bajar(url: string): Promise<Response | null> {
  const absoluta = url.startsWith('/') ? `https://zernio.com${url}` : url;
  try {
    new URL(absoluta);
  } catch {
    return null;
  }
  const r = await fetch(absoluta, {
    headers: esZernio(absoluta) && process.env.ZERNIO_API_KEY ? { Authorization: `Bearer ${process.env.ZERNIO_API_KEY}` } : {},
    cache: 'no-store',
    signal: AbortSignal.timeout(30_000),
  });
  return r.ok ? r : null;
}

/** La respuesta trae el archivo, o un JSON con la URL nueva (refreshUrl de Zernio). */
async function bytesDe(r: Response): Promise<{ bytes: Buffer; tipo: string } | null> {
  const tipo = (r.headers.get('content-type') ?? '').split(';')[0].trim();
  if (tipo === 'application/json') {
    const j = (await r.json().catch(() => null)) as Obj | null;
    const nueva = j?.url ?? j?.data?.url ?? j?.attachment?.url;
    if (typeof nueva !== 'string') return null;
    const r2 = await bajar(nueva);
    return r2 ? bytesDe(r2) : null;
  }
  const bytes = Buffer.from(await r.arrayBuffer());
  return bytes.length ? { bytes, tipo } : null;
}

/**
 * Baja un adjunto y lo guarda en el bucket privado. Nunca lanza: devuelve null si no pudo
 * (el mensaje ya quedó guardado; el adjunto se marca como no disponible).
 */
export async function guardarAdjunto(
  db: SupabaseClient,
  a: Obj,
  canal: string,
): Promise<{ info: AdjuntoGuardado; bytes: Buffer } | null> {
  try {
    const url: string | undefined = a.url ?? a.payload?.url ?? a.link ?? undefined;
    const mediaId: string | undefined = a.mediaId ?? a.media_id ?? undefined;
    let r: Response | null = null;
    if (canal === 'whatsapp' && mediaId && (!url || url.includes('/whatsapp/media/'))) {
      r = await bajar(`${ZERNIO_BASE}/whatsapp/media/${encodeURIComponent(mediaId)}`);
    }
    if (!r && url) r = await bajar(url);
    if (!r && typeof a.refreshUrl === 'string') r = await bajar(a.refreshUrl);
    if (!r) return null;
    const leido = await bytesDe(r);
    if (!leido || leido.bytes.length > MAXIMO) return null;
    const tipo = leido.tipo && leido.tipo !== 'application/octet-stream' ? leido.tipo : (a.mimeType ?? a.mime_type ?? tipoDeAdjunto(a));
    const hash = createHash('sha256').update(leido.bytes).digest('hex').slice(0, 32);
    const mes = new Date().toISOString().slice(0, 7);
    const path = `zernio/${mes}/${hash}${extensionDeMime(tipo)}`;
    const { error } = await db.storage.from(BUCKET_ADJUNTOS).upload(path, leido.bytes, { contentType: tipo, upsert: false });
    if (error && !/exists|duplicate/i.test(error.message)) {
      console.error('zernio: no se pudo guardar un adjunto', error.message);
      return null;
    }
    return {
      info: { bucket: BUCKET_ADJUNTOS, path, tipo, nombre: String(a.name ?? a.filename ?? a.fileName ?? path.split('/').pop()), tamano: leido.bytes.length },
      bytes: leido.bytes,
    };
  } catch (e) {
    console.error('zernio: no se pudo bajar un adjunto', e);
    return null;
  }
}
