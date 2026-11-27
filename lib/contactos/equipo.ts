import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { ErrorCrm, normalizarEmail, normalizarTelefono } from '@/lib/crm/contactos';
import type { Equipo } from '@/lib/crm/tipos';
import { UUID } from './cambios';

// El equipo (/usuarios): las personas que atienden, con o sin usuario del panel.

export interface PersonaUsuarios extends Equipo {
  /** Último ingreso al panel (de Supabase Auth), si tiene usuario. */
  ultimo_ingreso: string | null;
  /** Hay un usuario del panel con su correo que todavía no está enlazado. */
  cuenta_sin_enlazar: boolean;
  contactos_asignados: number;
}

const ROL_VALIDO = new Set<Equipo['rol']>(['admin', 'agente', 'solo_lectura']);
const COLOR = /^#[0-9a-f]{6}$/i;

interface UsuarioAuth {
  id: string;
  email: string | null;
  last_sign_in_at: string | null;
}

/** Usuarios del panel (Supabase Auth). Solo lectura. */
async function usuariosAuth(db: SupabaseClient): Promise<UsuarioAuth[]> {
  const out: UsuarioAuth[] = [];
  for (let page = 1; page <= 10; page++) {
    const { data, error } = await db.auth.admin.listUsers({ page, perPage: 200 });
    if (error) {
      console.error('equipo: no se pudieron leer los usuarios del panel', error);
      break;
    }
    out.push(...data.users.map((u) => ({ id: u.id, email: u.email?.toLowerCase() ?? null, last_sign_in_at: u.last_sign_in_at ?? null })));
    if (data.users.length < 200) break;
  }
  return out;
}

export async function listarUsuarios(db: SupabaseClient): Promise<PersonaUsuarios[]> {
  const [{ data, error }, auth, asignados] = await Promise.all([
    db.from('equipo').select('*').order('activo', { ascending: false }).order('nombre'),
    usuariosAuth(db),
    db.from('contactos').select('responsable_id').not('responsable_id', 'is', null).limit(10_000),
  ]);
  if (error) throw new Error(`No se pudo leer el equipo (${error.message})`);
  const porId = new Map(auth.map((u) => [u.id, u]));
  const porCorreo = new Map(auth.filter((u) => u.email).map((u) => [u.email!, u]));
  const conteo = new Map<string, number>();
  for (const r of (asignados.data ?? []) as { responsable_id: string }[]) conteo.set(r.responsable_id, (conteo.get(r.responsable_id) ?? 0) + 1);
  return ((data ?? []) as Equipo[]).map((p) => {
    const cuenta = p.auth_user_id ? porId.get(p.auth_user_id) : undefined;
    return {
      ...p,
      ultimo_ingreso: cuenta?.last_sign_in_at ?? null,
      cuenta_sin_enlazar: !p.auth_user_id && !!p.email && porCorreo.has(p.email.toLowerCase()),
      contactos_asignados: conteo.get(p.id) ?? 0,
    };
  });
}

export interface DatosPersona {
  nombre?: string;
  email?: string | null;
  telefono?: string | null;
  rol?: Equipo['rol'];
  color?: string | null;
  activo?: boolean;
  recibe_avisos?: boolean;
}

/** Valida lo que llega del panel. `nueva` exige el nombre. */
export function validarPersona(cuerpo: Record<string, unknown>, nueva: boolean): DatosPersona {
  const d: DatosPersona = {};
  const tiene = (k: string) => Object.prototype.hasOwnProperty.call(cuerpo, k);
  if (tiene('nombre') || nueva) {
    const n = typeof cuerpo.nombre === 'string' ? cuerpo.nombre.trim().replace(/\s+/g, ' ').slice(0, 80) : '';
    if (!n) throw new ErrorCrm('datos', 'Escribí el nombre.');
    d.nombre = n;
  }
  if (tiene('email')) {
    const crudo = typeof cuerpo.email === 'string' ? cuerpo.email.trim() : '';
    const e = normalizarEmail(crudo);
    if (crudo && !e) throw new ErrorCrm('datos', 'El correo no parece válido.');
    d.email = e;
  }
  if (tiene('telefono')) {
    const crudo = typeof cuerpo.telefono === 'string' ? cuerpo.telefono.trim() : '';
    const t = normalizarTelefono(crudo);
    if (crudo && !t) throw new ErrorCrm('datos', 'El teléfono no parece válido. Usá 8 dígitos o el código de país.');
    d.telefono = t;
  }
  if (tiene('rol')) {
    if (!ROL_VALIDO.has(cuerpo.rol as Equipo['rol'])) throw new ErrorCrm('datos', 'Elegí un rol de la lista.');
    d.rol = cuerpo.rol as Equipo['rol'];
  }
  if (tiene('color')) {
    const c = cuerpo.color;
    if (c === null || c === '') d.color = null;
    else if (typeof c === 'string' && COLOR.test(c)) d.color = c.toUpperCase();
    else throw new ErrorCrm('datos', 'El color no es válido.');
  }
  for (const k of ['activo', 'recibe_avisos'] as const) {
    if (tiene(k)) {
      if (typeof cuerpo[k] !== 'boolean') throw new ErrorCrm('datos', 'Un interruptor no tiene un valor válido.');
      d[k] = cuerpo[k] as boolean;
    }
  }
  return d;
}

function errorEscritura(que: string, error: { message: string; code?: string }): Error {
  if (error.code === '23505') return new ErrorCrm('duplicado', 'Ya hay alguien del equipo con ese correo.');
  return new Error(`No se pudo ${que} (${error.message})`);
}

export async function crearPersona(db: SupabaseClient, cuerpo: Record<string, unknown>): Promise<Equipo> {
  const d = validarPersona(cuerpo, true);
  const { data, error } = await db
    .from('equipo')
    .insert({ nombre: d.nombre, email: d.email ?? null, telefono: d.telefono ?? null, rol: d.rol ?? 'agente', color: d.color ?? null, activo: d.activo ?? true, recibe_avisos: d.recibe_avisos ?? false })
    .select('*')
    .single();
  if (error) throw errorEscritura('agregar a la persona', error);
  return data as Equipo;
}

export async function actualizarPersona(db: SupabaseClient, id: string, cuerpo: Record<string, unknown>): Promise<Equipo> {
  if (!UUID.test(id)) throw new ErrorCrm('no_encontrado', 'Esa persona no está en el equipo.');
  const d = validarPersona(cuerpo, false);
  if (!Object.keys(d).length) throw new ErrorCrm('datos', 'No hay nada para cambiar.');
  const { data, error } = await db.from('equipo').update(d).eq('id', id).select('*').maybeSingle();
  if (error) throw errorEscritura('guardar los cambios', error);
  if (!data) throw new ErrorCrm('no_encontrado', 'Esa persona ya no está en el equipo.');
  return data as Equipo;
}

/**
 * "Invitar al panel": SOLO desde el botón explícito del panel (manda un correo real).
 * Si ya hay un usuario del panel con ese correo, se enlaza sin mandar nada.
 */
export async function invitarPersona(db: SupabaseClient, id: string, redirectTo: string): Promise<{ persona: Equipo; enviado: boolean }> {
  if (!UUID.test(id)) throw new ErrorCrm('no_encontrado', 'Esa persona no está en el equipo.');
  const { data: p, error } = await db.from('equipo').select('*').eq('id', id).maybeSingle();
  if (error) throw new Error(`No se pudo leer el equipo (${error.message})`);
  if (!p) throw new ErrorCrm('no_encontrado', 'Esa persona ya no está en el equipo.');
  const persona = p as Equipo;
  if (persona.auth_user_id) throw new ErrorCrm('ocupado', `${persona.nombre} ya tiene acceso al panel.`);
  if (!persona.email) throw new ErrorCrm('datos', `Agregá el correo de ${persona.nombre} antes de invitarla.`);
  if (!persona.activo) throw new ErrorCrm('datos', `${persona.nombre} está inactiva. Activala antes de invitarla.`);

  const existente = (await usuariosAuth(db)).find((u) => u.email === persona.email!.toLowerCase());
  let authId = existente?.id ?? null;
  let enviado = false;
  if (!authId) {
    const r = await db.auth.admin.inviteUserByEmail(persona.email, { redirectTo, data: { nombre: persona.nombre } });
    if (r.error) throw new ErrorCrm('conexion', `No se pudo mandar la invitación (${r.error.message}).`);
    authId = r.data.user?.id ?? null;
    enviado = true;
  }
  if (!authId) throw new Error('La invitación no devolvió el usuario.');
  const { data, error: e2 } = await db.from('equipo').update({ auth_user_id: authId }).eq('id', persona.id).select('*').single();
  if (e2) throw errorEscritura('enlazar la cuenta', e2);
  return { persona: data as Equipo, enviado };
}
