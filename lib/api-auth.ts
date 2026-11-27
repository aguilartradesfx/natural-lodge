import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { accesoDelEquipo } from '@/lib/crm/acceso';

// Rutas viejas del bot (prompts, revisión). Mismo criterio que lib/crm/panel.ts: sesión y
// ser del equipo.

export async function requireUser() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { user: null, error: new Response('No autorizado', { status: 401 }) };
  if (!(await accesoDelEquipo(createAdminClient(), user)).permitido) {
    return { user: null, error: new Response('Tu cuenta no tiene acceso al panel.', { status: 403 }) };
  }
  return { user, error: null as null, supabase };
}
