import { cuerpoJson, errorJson, requireApi } from '@/lib/crm/panel';
import { ErrorCrm } from '@/lib/crm/contactos';
import type { Plantilla } from '@/lib/crm/tipos';
import { reapuntarReferencias, usosDePlantillas } from '@/lib/plantillas/datos';
import { validarPlantillaCorreo } from '@/lib/plantillas/reglas';

export const dynamic = 'force-dynamic';

// PATCH  /api/plantillas/<id> → guarda los cambios de una plantilla de correo.
// DELETE /api/plantillas/<id> → la borra (si ninguna automatización la usa).

async function leer(db: Parameters<typeof usosDePlantillas>[0], id: string): Promise<Plantilla> {
  const { data, error } = await db.from('plantillas').select('*').eq('id', id).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new ErrorCrm('no_encontrado', 'La plantilla no existe.');
  return data as Plantilla;
}

export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const s = await requireApi();
  if ('error' in s) return s.error;
  try {
    const { id } = await ctx.params;
    const actual = await leer(s.db, id);
    if (actual.canal !== 'correo') throw new ErrorCrm('datos', 'Las plantillas de WhatsApp se cambian en Meta: creá una nueva.');
    const v = validarPlantillaCorreo({ ...actual, ...(await cuerpoJson(req)) });
    if (!v.ok) throw new ErrorCrm('datos', v.error);
    if (v.datos.nombre !== actual.nombre) {
      const { data: ya } = await s.db.from('plantillas').select('id').eq('canal', 'correo').eq('nombre', v.datos.nombre).neq('id', id).limit(1);
      if (ya?.length) throw new ErrorCrm('duplicado', 'Ya hay una plantilla de correo con ese nombre.');
    }
    const { data, error } = await s.db.from('plantillas').update(v.datos).eq('id', id).select('*').single();
    if (error) throw new Error(`No se pudo guardar (${error.message})`);
    if (v.datos.nombre !== actual.nombre) await reapuntarReferencias(s.db, { id, nombreViejo: actual.nombre });
    return Response.json({ plantilla: data });
  } catch (e) {
    return errorJson(e);
  }
}

export async function DELETE(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const s = await requireApi();
  if ('error' in s) return s.error;
  try {
    const { id } = await ctx.params;
    const actual = await leer(s.db, id);
    const usos = (await usosDePlantillas(s.db, [actual]))[id] ?? [];
    if (usos.length) {
      throw new ErrorCrm('ocupado', `La usa «${usos[0].nombre}»${usos.length > 1 ? ` y ${usos.length - 1} más` : ''}: cambiá esa automatización primero.`);
    }
    const { error } = await s.db.from('plantillas').delete().eq('id', id);
    if (error) throw new Error(`No se pudo borrar (${error.message})`);
    return Response.json({ ok: true });
  } catch (e) {
    return errorJson(e);
  }
}
