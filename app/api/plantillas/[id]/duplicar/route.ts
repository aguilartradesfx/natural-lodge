import { errorJson, requireApi } from '@/lib/crm/panel';
import { ErrorCrm } from '@/lib/crm/contactos';
import type { Plantilla } from '@/lib/crm/tipos';
import { nombreCopia } from '@/lib/plantillas/reglas';

export const dynamic = 'force-dynamic';

// POST /api/plantillas/<id>/duplicar → copia de una plantilla de correo ("… (copia)").

export async function POST(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const s = await requireApi();
  if ('error' in s) return s.error;
  try {
    const { id } = await ctx.params;
    const { data: original, error } = await s.db.from('plantillas').select('*').eq('id', id).maybeSingle();
    if (error) throw new Error(error.message);
    if (!original) throw new ErrorCrm('no_encontrado', 'La plantilla no existe.');
    const p = original as Plantilla;
    if (p.canal !== 'correo') throw new ErrorCrm('datos', 'Solo se duplican plantillas de correo.');
    const { data: nombres, error: e2 } = await s.db.from('plantillas').select('nombre').eq('canal', 'correo');
    if (e2) throw new Error(e2.message);
    const { data, error: e3 } = await s.db
      .from('plantillas')
      .insert({
        canal: 'correo',
        nombre: nombreCopia(p.nombre, (nombres ?? []).map((n) => n.nombre as string)),
        categoria: p.categoria,
        idioma: p.idioma,
        asunto: p.asunto,
        cuerpo: p.cuerpo,
        estado: 'lista',
      })
      .select('*')
      .single();
    if (e3) throw new Error(`No se pudo duplicar (${e3.message})`);
    return Response.json({ plantilla: data }, { status: 201 });
  } catch (e) {
    return errorJson(e);
  }
}
