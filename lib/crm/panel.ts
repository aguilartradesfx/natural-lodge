import 'server-only';
import { redirect } from 'next/navigation';
import type { SupabaseClient, User } from '@supabase/supabase-js';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { ErrorCrm, estadoHttp } from './contactos';
import { accesoDelEquipo } from './acceso';

// Acceso del panel: sesión de Supabase Y ser una persona activa de la tabla `equipo`
// (lib/crm/acceso.ts). Los datos se leen con el service role DESPUÉS de esa comprobación:
// las tablas tienen RLS sin políticas y la llave pública no alcanza a nada.

export interface SesionPanel {
  user: User;
  /** Correo de quien está usando el panel (autor de notas, mensajes, cambios). */
  autor: string;
  db: SupabaseClient;
}

/** Para Server Components y páginas: sin sesión, a /login. */
export async function requirePanel(): Promise<SesionPanel> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/login');
  const db = createAdminClient();
  if (!(await accesoDelEquipo(db, user)).permitido) redirect('/sin-acceso');
  return { user, autor: user.email ?? user.id, db };
}

/** Para rutas de /api del panel: sin sesión, 401 en JSON. */
export async function requireApi(): Promise<SesionPanel | { error: Response }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: Response.json({ error: 'No autorizado' }, { status: 401 }) };
  const db = createAdminClient();
  if (!(await accesoDelEquipo(db, user)).permitido) {
    return { error: Response.json({ error: 'Tu cuenta no tiene acceso al panel.' }, { status: 403 }) };
  }
  return { user, autor: user.email ?? user.id, db };
}

/** Respuesta JSON de error con el estado que corresponde (ErrorCrm → 4xx). */
export function errorJson(e: unknown): Response {
  const estado = estadoHttp(e);
  const mensaje = e instanceof Error ? e.message : String(e);
  if (estado >= 500) console.error('panel: error', e);
  return Response.json({ error: estado >= 500 && !(e instanceof ErrorCrm) ? `Error interno: ${mensaje}` : mensaje }, { status: estado });
}

/** Lee el cuerpo JSON o lanza ErrorCrm('datos'). */
export async function cuerpoJson<T = Record<string, unknown>>(req: Request): Promise<T> {
  try {
    return (await req.json()) as T;
  } catch {
    throw new ErrorCrm('datos', 'El cuerpo de la petición no es JSON válido.');
  }
}
