import { ErrorCrm } from '@/lib/crm/contactos';
import { requireApi, cuerpoJson, errorJson } from '@/lib/crm/panel';
import { esUuid } from '@/lib/pipeline/validar';
import { actualizarTarea, borrarTarea } from '@/lib/tareas/datos';
import { validarTarea } from '@/lib/tareas/validar';

export const dynamic = 'force-dynamic';

/** Edita la tarea o la marca hecha/pendiente ({ hecha: true|false }). */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await requireApi();
  if ('error' in s) return s.error;
  try {
    const { id } = await params;
    if (!esUuid(id)) throw new ErrorCrm('no_encontrado', 'La tarea no existe.');
    const tarea = await actualizarTarea(s.db, id, validarTarea(await cuerpoJson(req), true));
    return Response.json({ tarea });
  } catch (e) {
    return errorJson(e);
  }
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await requireApi();
  if ('error' in s) return s.error;
  try {
    const { id } = await params;
    if (!esUuid(id)) throw new ErrorCrm('no_encontrado', 'La tarea no existe.');
    await borrarTarea(s.db, id);
    return Response.json({ ok: true });
  } catch (e) {
    return errorJson(e);
  }
}
