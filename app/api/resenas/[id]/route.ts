import { requireApi, errorJson, cuerpoJson } from '@/lib/crm/panel';
import { ErrorCrm } from '@/lib/crm/contactos';

// Cambios locales de una reseña: guardar el borrador editado, ignorarla o devolverla a
// pendientes. No toca Google ni Facebook.

type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(req: Request, { params }: Ctx) {
  const s = await requireApi();
  if ('error' in s) return s.error;
  try {
    const { id } = await params;
    const b = await cuerpoJson<Record<string, unknown>>(req);
    const { data: r, error: e1 } = await s.db.from('resenas').select('id, estado, borrador_ia').eq('id', id).maybeSingle();
    if (e1) throw new Error(e1.message);
    if (!r) throw new ErrorCrm('no_encontrado', 'La reseña no existe.');
    if (r.estado === 'respondida') throw new ErrorCrm('ocupado', 'Esta reseña ya tiene respuesta publicada.');

    const cambios: Record<string, unknown> = {};
    if (typeof b.borrador === 'string') {
      const t = b.borrador.trim().slice(0, 4000);
      cambios.borrador_ia = t || null;
      cambios.estado = t ? 'borrador_ia' : 'pendiente';
    }
    if (b.estado === 'ignorada' || b.estado === 'pendiente') cambios.estado = b.estado === 'pendiente' && (cambios.borrador_ia ?? r.borrador_ia) ? 'borrador_ia' : b.estado;
    if (!Object.keys(cambios).length) throw new ErrorCrm('datos', 'No hay nada que guardar.');
    const { error } = await s.db.from('resenas').update(cambios).eq('id', id);
    if (error) throw new Error(error.message);
    return Response.json({ ok: true });
  } catch (e) {
    return errorJson(e);
  }
}
