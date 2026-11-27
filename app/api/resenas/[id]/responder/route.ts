import { requireApi, errorJson, cuerpoJson } from '@/lib/crm/panel';
import { ErrorCrm } from '@/lib/crm/contactos';
import { publicarRespuestaResena } from '@/lib/resenas/zernio';
import type { Resena } from '@/lib/resenas/mapeo';

// "Publicar respuesta": la publica en Google o Facebook por Zernio (botón explícito).

export const maxDuration = 60;

type Ctx = { params: Promise<{ id: string }> };

export async function POST(req: Request, { params }: Ctx) {
  const s = await requireApi();
  if ('error' in s) return s.error;
  try {
    const { id } = await params;
    const { texto } = await cuerpoJson<{ texto?: string }>(req);
    const { data, error } = await s.db.from('resenas').select('*').eq('id', id).maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) throw new ErrorCrm('no_encontrado', 'La reseña no existe.');
    const resena = data as Resena;
    if (resena.estado === 'respondida') throw new ErrorCrm('ocupado', 'Esta reseña ya tiene respuesta publicada.');
    if (resena.eliminada_at) throw new ErrorCrm('datos', 'Google ya no muestra esta reseña: no se puede responder.');
    const actualizada = await publicarRespuestaResena(s.db, resena, String(texto ?? ''), s.autor);
    return Response.json({ ok: true, resena: actualizada });
  } catch (e) {
    return errorJson(e);
  }
}
