import { cuerpoJson, errorJson, requireApi } from '@/lib/crm/panel';
import { marcarTarea } from '@/lib/contactos/acciones';

export const dynamic = 'force-dynamic';

/** Marcar o desmarcar una tarea del contacto: { hecha: boolean }. */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string; tareaId: string }> }) {
  const s = await requireApi();
  if ('error' in s) return s.error;
  try {
    const { id, tareaId } = await params;
    const b = await cuerpoJson(req);
    return Response.json({ tarea: await marcarTarea(s.db, id, tareaId, b.hecha, s.autor) });
  } catch (e) {
    return errorJson(e);
  }
}
