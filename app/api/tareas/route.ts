import { requireApi, cuerpoJson, errorJson } from '@/lib/crm/panel';
import { crearTarea } from '@/lib/tareas/datos';
import { validarTarea } from '@/lib/tareas/validar';

export const dynamic = 'force-dynamic';

/** Crea una tarea: { titulo, notas?, vence_at?, prioridad?, responsable_id?, contacto_id? }. */
export async function POST(req: Request) {
  const s = await requireApi();
  if ('error' in s) return s.error;
  try {
    const d = validarTarea(await cuerpoJson(req), false);
    const tarea = await crearTarea(
      s.db,
      {
        titulo: d.titulo!,
        notas: d.notas ?? null,
        vence_at: d.vence_at ?? null,
        prioridad: d.prioridad ?? 'normal',
        responsable_id: d.responsable_id ?? null,
        contacto_id: d.contacto_id ?? null,
      },
      s.autor,
    );
    return Response.json({ tarea });
  } catch (e) {
    return errorJson(e);
  }
}
