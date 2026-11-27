import { cuerpoJson, errorJson, requireApi } from '@/lib/crm/panel';
import { crearTarea } from '@/lib/contactos/acciones';

export const dynamic = 'force-dynamic';

/** Tarea nueva desde la ficha: { titulo, vence_at?, prioridad?, responsable_id? }. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await requireApi();
  if ('error' in s) return s.error;
  try {
    const { id } = await params;
    return Response.json({ tarea: await crearTarea(s.db, id, await cuerpoJson(req), s.autor) }, { status: 201 });
  } catch (e) {
    return errorJson(e);
  }
}
