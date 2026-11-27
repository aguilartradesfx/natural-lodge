import { requireApi, cuerpoJson, errorJson } from '@/lib/crm/panel';
import { ErrorCrm } from '@/lib/crm/contactos';

export const dynamic = 'force-dynamic';

// Interruptor general del asistente (nlcn_bot_state). Apagado: no contesta por ningún canal.
export async function PATCH(req: Request) {
  const s = await requireApi();
  if ('error' in s) return s.error;
  try {
    const b = await cuerpoJson<{ encendido?: unknown }>(req);
    if (typeof b.encendido !== 'boolean') throw new ErrorCrm('datos', 'Falta indicar si el asistente queda encendido o apagado.');
    const { data, error } = await s.db
      .from('nlcn_bot_state')
      .update({ is_enabled: b.encendido, updated_by: s.autor })
      .eq('id', 1)
      .select('is_enabled, updated_at, updated_by')
      .single();
    if (error) throw new Error(error.message);
    return Response.json({ ok: true, estado: data });
  } catch (e) {
    return errorJson(e);
  }
}
