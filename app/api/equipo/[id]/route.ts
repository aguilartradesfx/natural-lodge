import { cuerpoJson, errorJson, requireApi } from '@/lib/crm/panel';
import { actualizarPersona } from '@/lib/contactos/equipo';

export const dynamic = 'force-dynamic';

/** Editar a una persona del equipo: nombre, correo, teléfono, rol, color, activo, recibe_avisos. */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await requireApi();
  if ('error' in s) return s.error;
  try {
    const { id } = await params;
    return Response.json({ persona: await actualizarPersona(s.db, id, await cuerpoJson(req)) });
  } catch (e) {
    return errorJson(e);
  }
}
