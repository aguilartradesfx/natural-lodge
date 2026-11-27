import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { ErrorCrm, nombreCompleto, obtenerContacto } from '@/lib/crm/contactos';
import type { Contacto } from '@/lib/crm/tipos';
import { exigirId } from './acciones';
import { planUnion, type PlanUnion } from './unir';

// Unir dos fichas duplicadas: vista previa (qué va a pasar) y la unión, que hace la
// función de Postgres crm_unir_contactos en una sola transacción.

export interface ConteosUnion {
  actividades: number;
  tareas: number;
  oportunidades: number;
  reservas: number;
  canales: number;
}

export interface VistaPreviaUnion {
  principal: Pick<Contacto, 'id' | 'nombre' | 'apellidos' | 'email' | 'telefono' | 'empresa' | 'tipo'>;
  otro: Pick<Contacto, 'id' | 'nombre' | 'apellidos' | 'email' | 'telefono' | 'empresa' | 'tipo' | 'origen' | 'created_at'>;
  plan: Omit<PlanUnion, 'cambios'>;
  conteos: ConteosUnion;
}

async function par(db: SupabaseClient, principalId: string, otroId: string): Promise<[Contacto, Contacto]> {
  exigirId(principalId);
  exigirId(otroId, 'El otro contacto');
  if (principalId === otroId) throw new ErrorCrm('datos', 'Elegí otro contacto: es la misma ficha.');
  const [p, o] = await Promise.all([obtenerContacto(db, principalId), obtenerContacto(db, otroId)]);
  if (!p) throw new ErrorCrm('no_encontrado', 'Este contacto ya no existe.');
  if (!o) throw new ErrorCrm('no_encontrado', 'El otro contacto ya no existe. Puede que ya lo hayan unido o borrado.');
  return [p, o];
}

async function contar(db: SupabaseClient, tabla: string, otroId: string): Promise<number> {
  const { count, error } = await db.from(tabla).select('*', { count: 'exact', head: true }).eq('contacto_id', otroId);
  if (error) throw new Error(`No se pudo contar ${tabla} (${error.message})`);
  return count ?? 0;
}

export async function vistaPreviaUnion(db: SupabaseClient, principalId: string, otroId: string): Promise<VistaPreviaUnion> {
  const [p, o] = await par(db, principalId, otroId);
  const { cambios: _cambios, ...plan } = planUnion(p, o);
  void _cambios;
  const [actividades, tareas, oportunidades, reservas, canales] = await Promise.all([
    contar(db, 'actividades', o.id),
    contar(db, 'tareas', o.id),
    contar(db, 'oportunidades', o.id),
    contar(db, 'reservas_orbe', o.id),
    contar(db, 'contacto_canales', o.id),
  ]);
  return {
    principal: { id: p.id, nombre: p.nombre, apellidos: p.apellidos, email: p.email, telefono: p.telefono, empresa: p.empresa, tipo: p.tipo },
    otro: { id: o.id, nombre: o.nombre, apellidos: o.apellidos, email: o.email, telefono: o.telefono, empresa: o.empresa, tipo: o.tipo, origen: o.origen, created_at: o.created_at },
    plan,
    conteos: { actividades, tareas, oportunidades, reservas, canales },
  };
}

/** Une `otro` dentro de `principal` y borra `otro`. Devuelve cuántas filas pasó de cada tabla. */
export async function unirContactos(db: SupabaseClient, principalId: string, otroId: string, autor: string): Promise<Record<string, number>> {
  const [p, o] = await par(db, principalId, otroId);
  const { cambios } = planUnion(p, o);
  const { data, error } = await db.rpc('crm_unir_contactos', {
    p_principal: p.id,
    p_otro: o.id,
    p_cambios: cambios,
    p_autor: autor,
    p_nombre_otro: nombreCompleto(o),
  });
  if (error) {
    if (/union: el otro contacto ya no existe/.test(error.message)) throw new ErrorCrm('no_encontrado', 'El otro contacto ya no existe. Puede que ya lo hayan unido o borrado.');
    if (/union: el contacto principal no existe/.test(error.message)) throw new ErrorCrm('no_encontrado', 'Este contacto ya no existe.');
    if (/union: hay que elegir/.test(error.message)) throw new ErrorCrm('datos', 'Elegí otro contacto: es la misma ficha.');
    throw new Error(`No se pudieron unir los contactos. No se cambió nada. (${error.message})`);
  }
  return (data ?? {}) as Record<string, number>;
}
