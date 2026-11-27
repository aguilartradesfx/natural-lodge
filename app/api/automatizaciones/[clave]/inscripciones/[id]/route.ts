import { cuerpoJson, errorJson, requireApi } from '@/lib/crm/panel';
import { ErrorCrm, registrarActividad } from '@/lib/crm/contactos';

export const dynamic = 'force-dynamic';

// PATCH /api/automatizaciones/<clave>/inscripciones/<id>  { accion: 'detener' }
// Saca a un contacto de la secuencia a mano. No vuelve a entrar solo aunque siga con la etiqueta.

export async function PATCH(req: Request, ctx: { params: Promise<{ clave: string; id: string }> }) {
  const s = await requireApi();
  if ('error' in s) return s.error;
  try {
    const { clave, id } = await ctx.params;
    const { accion } = await cuerpoJson<{ accion?: string }>(req);
    if (accion !== 'detener') throw new ErrorCrm('datos', 'Acción desconocida.');
    const { data: auto, error: e1 } = await s.db.from('automatizaciones').select('id').eq('clave', clave).maybeSingle();
    if (e1) throw new Error(e1.message);
    if (!auto) throw new ErrorCrm('no_encontrado', 'La automatización no existe.');
    const { data, error } = await s.db
      .from('automatizacion_inscripciones')
      .update({ estado: 'detenida', proximo_at: null, motivo: `Detenida a mano por ${s.autor}` })
      .eq('id', id)
      .eq('automatizacion_id', auto.id)
      .eq('estado', 'activa')
      .select('id, contacto_id')
      .maybeSingle();
    if (error) throw new Error(`No se pudo detener (${error.message})`);
    if (!data) throw new ErrorCrm('no_encontrado', 'Esa inscripción ya no está activa.');
    await registrarActividad(s.db, {
      contacto_id: data.contacto_id,
      tipo: 'automatizacion',
      contenido: 'Se sacó de la secuencia de prospección a mano.',
      autor: s.autor,
      datos: { automatizacion: clave, inscripcion_id: id },
    }).catch(() => {});
    return Response.json({ ok: true });
  } catch (e) {
    return errorJson(e);
  }
}
