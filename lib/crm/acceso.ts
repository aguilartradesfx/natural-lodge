import 'server-only';
import type { SupabaseClient, User } from '@supabase/supabase-js';

// Quién puede usar el panel: una persona ACTIVA de la tabla `equipo`, enlazada a su usuario
// (auth_user_id) o con el mismo correo.
//
// Antes alcanzaba con tener sesión, pero Supabase Auth tiene el registro abierto y la llave
// pública viaja en el navegador: cualquiera podía crearse una cuenta, confirmar su correo y
// ver todo el CRM. Ahora una cuenta que no es del equipo se queda en /sin-acceso.

export type Acceso = { permitido: true; equipoId: string } | { permitido: false };

export async function accesoDelEquipo(db: SupabaseClient, user: Pick<User, 'id' | 'email'>): Promise<Acceso> {
  const email = (user.email ?? '').trim().toLowerCase();
  // Valores entre comillas: un correo trae puntos y PostgREST los parte si no.
  const limpio = email.replace(/["\\,()]/g, '');
  const filtro = limpio ? `auth_user_id.eq.${user.id},email.eq."${limpio}"` : `auth_user_id.eq.${user.id}`;
  const { data, error } = await db.from('equipo').select('id, auth_user_id, activo').or(filtro).limit(2);
  if (error) {
    // Si no se pudo leer, no se deja pasar: el panel muestra datos personales.
    console.error('acceso: no se pudo leer el equipo', error);
    return { permitido: false };
  }
  const fila = (data ?? []).find((f) => f.auth_user_id === user.id) ?? data?.[0];
  if (!fila || fila.activo === false) return { permitido: false };
  // Primera entrada de alguien invitado o importado de GHL: queda enlazado a su usuario.
  if (!fila.auth_user_id) {
    const { error: e2 } = await db.from('equipo').update({ auth_user_id: user.id }).eq('id', fila.id).is('auth_user_id', null);
    if (e2) console.error('acceso: no se pudo enlazar el usuario', e2);
  }
  return { permitido: true, equipoId: fila.id as string };
}
