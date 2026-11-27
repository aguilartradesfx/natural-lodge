import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { resolverMedia } from '@/lib/media';
import { describeImage } from '@/lib/vision';
import { transcribeAudio } from '@/lib/transcribe';
import { identificarAdjunto } from '@/lib/attachment-kind';
import type { ProcessedMessage } from '@/lib/chatbot-message';
import { adjuntosDe, textoDeActividad, type FilaMensaje } from './rafaga';

// Fotos y notas de voz → texto para el agente, con las mismas piezas que usaba el bot de
// GHL (lib/media.ts: visión con Claude, transcripción, y el Content-Type para los adjuntos
// de Instagram y Facebook que llegan sin extensión).
//
// Diferencia con antes: un adjunto que no se pudo leer ya no corta el turno con un texto
// fijo ("Por el momento no puedo procesar audios. Si querés…", en voseo y siempre en
// español, cuando los agentes tratan de usted y la mitad de los huéspedes escribe en
// inglés). Ahora se le describe al agente lo que pasó y contesta él, en su tono y en el
// idioma del huésped. Lo que se pudo leer se guarda en datos.bot_texto para no volver a
// pagar visión o transcripción.

function tipoPorMime(mime: string | null): ProcessedMessage['messageType'] | 'video' | 'archivo' {
  const m = (mime ?? '').toLowerCase();
  if (!m) return 'desconocido';
  if (m.startsWith('image/')) return 'image';
  if (m.startsWith('audio/')) return 'audio';
  if (m.startsWith('video/')) return 'video';
  return 'archivo';
}

async function urlDe(db: SupabaseClient, a: { url: string | null; bucket: string | null; path: string | null }): Promise<string | null> {
  if (a.bucket && a.path) {
    const { data } = await db.storage.from(a.bucket).createSignedUrl(a.path, 600);
    if (data?.signedUrl) return data.signedUrl;
  }
  return a.url;
}

/**
 * Texto de un mensaje del turno actual, con el adjunto ya convertido. Nunca lanza.
 * @param onError para dejar rastro de un fallo (transcripción, visión) sin cortar el turno.
 */
export async function textoParaElAgente(
  db: SupabaseClient,
  fila: FilaMensaje,
  onError?: (nodo: string, err: unknown) => void | Promise<void>,
): Promise<string> {
  const base = textoDeActividad(fila) ?? '';
  const d = (fila.datos ?? {}) as Record<string, unknown>;
  if (d.bot_texto || d.transcripcion || d.sticker) return base;
  const adjuntos = adjuntosDe(d);
  if (adjuntos.length === 0) return base;

  const caption = (fila.contenido ?? '').trim();
  const a = adjuntos[0];
  const tipo = tipoPorMime(a.mime);
  const conCaption = (nota: string) => (caption ? `${nota}\nMensaje del huésped: ${caption}` : nota);

  if (tipo === 'video') return conCaption('[El huésped envió un video que no podés ver]');
  if (tipo === 'archivo') return conCaption(`[El huésped envió un archivo${a.nombre ? ` (${a.nombre})` : ''} que no podés abrir]`);

  let url: string | null = null;
  try {
    url = await urlDe(db, a);
  } catch (e) {
    await onError?.('url_adjunto', e);
  }
  if (!url) return base;

  const r = await resolverMedia(
    { procesable: true, message: caption, messageType: tipo, attachmentUrl: url, inboundChannel: null },
    { describeImage, transcribeAudio, identificar: identificarAdjunto, onError },
  ).catch(async (e) => {
    await onError?.('resolver_media', e);
    return null;
  });

  if (!r) return base;
  if ('respuesta' in r) {
    const nota = tipo === 'audio' ? '[El huésped envió una nota de voz que no se pudo transcribir]' : '[El huésped envió un adjunto que no se pudo abrir]';
    return conCaption(nota);
  }
  const texto = r.texto.trim();
  if (!texto) return base;

  // Se guarda para la próxima vez (historial, reintentos). Si falla, da igual.
  await db
    .from('actividades')
    .update({ datos: { ...d, bot_texto: texto } })
    .eq('id', fila.id)
    .then(({ error }) => {
      if (error) console.error('bot: no se pudo guardar el texto del adjunto', error);
    });
  return texto;
}
