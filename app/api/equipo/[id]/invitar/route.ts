import { errorJson, requireApi } from '@/lib/crm/panel';
import { invitarPersona } from '@/lib/contactos/equipo';

export const dynamic = 'force-dynamic';

/**
 * "Invitar al panel". Manda un correo REAL de Supabase Auth: solo se llama desde el
 * botón explícito de /usuarios. Si ya existe un usuario con ese correo, lo enlaza sin
 * mandar nada.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await requireApi();
  if ('error' in s) return s.error;
  try {
    const { id } = await params;
    const origen = new URL(req.url).origin;
    return Response.json(await invitarPersona(s.db, id, `${origen}/cuenta/activar`));
  } catch (e) {
    return errorJson(e);
  }
}
