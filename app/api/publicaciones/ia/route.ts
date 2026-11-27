import { cuerpoJson, errorJson, requireApi } from '@/lib/crm/panel';
import { ErrorCrm } from '@/lib/crm/contactos';
import { escribirConIa, type AccionIa, type IdiomaIa } from '@/lib/redes/caption-ia';
import { REDES_PUBLICABLES, type RedPublicable, type TipoInstagram } from '@/lib/redes/payload';

// "Escribir con IA": POST { accion, idioma, texto, redes, tipoInstagram?, medios? } → { texto }.
// Solo devuelve un texto propuesto; no guarda ni publica nada.

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const ACCIONES: AccionIa[] = ['redactar', 'mejorar', 'acortar', 'traducir'];

export async function POST(req: Request) {
  const s = await requireApi();
  if ('error' in s) return s.error;
  try {
    const b = await cuerpoJson<Record<string, unknown>>(req);
    const accion = ACCIONES.includes(b.accion as AccionIa) ? (b.accion as AccionIa) : null;
    if (!accion) throw new ErrorCrm('datos', 'Acción desconocida.');
    const idioma: IdiomaIa = b.idioma === 'en' || b.idioma === 'ambos' ? b.idioma : 'es';
    const redes = (Array.isArray(b.redes) ? b.redes : []).filter((r): r is RedPublicable => REDES_PUBLICABLES.includes(r as RedPublicable));
    const tipo = b.tipoInstagram === 'reel' || b.tipoInstagram === 'story' || b.tipoInstagram === 'feed' ? (b.tipoInstagram as TipoInstagram) : undefined;
    const m = (b.medios ?? {}) as { fotos?: number; videos?: number };
    const texto = await escribirConIa({
      accion,
      idioma,
      texto: typeof b.texto === 'string' ? b.texto.slice(0, 6000) : '',
      redes,
      tipoInstagram: tipo,
      medios: { fotos: Number(m.fotos) || 0, videos: Number(m.videos) || 0 },
    });
    return Response.json({ texto });
  } catch (e) {
    return errorJson(e);
  }
}
