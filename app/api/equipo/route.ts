import { cuerpoJson, errorJson, requireApi } from '@/lib/crm/panel';
import { crearPersona, listarUsuarios } from '@/lib/contactos/equipo';

export const dynamic = 'force-dynamic';

/** El equipo con su acceso al panel y su último ingreso. */
export async function GET() {
  const s = await requireApi();
  if ('error' in s) return s.error;
  try {
    return Response.json({ equipo: await listarUsuarios(s.db) });
  } catch (e) {
    return errorJson(e);
  }
}

/** "Agregar persona": { nombre, email?, telefono?, rol?, color?, recibe_avisos? }. No invita al panel. */
export async function POST(req: Request) {
  const s = await requireApi();
  if ('error' in s) return s.error;
  try {
    return Response.json({ persona: await crearPersona(s.db, await cuerpoJson(req)) }, { status: 201 });
  } catch (e) {
    return errorJson(e);
  }
}
