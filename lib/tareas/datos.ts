import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { ErrorCrm } from '@/lib/crm/contactos';
import type { ContactoTarjeta } from '@/lib/pipeline/tipos';
import type { DatosTarea, TareaLista } from './tipos';
import type { CambiosTarea } from './validar';

// Lectura y escritura de tareas para /tareas y /api/tareas.

/** Cuántas hechas se muestran (las más recientes). */
const HECHAS_VISIBLES = 150;

const SELECT_TAREA =
  'id, titulo, notas, vence_at, prioridad, hecha, hecha_at, responsable_id, creada_por, oportunidad_id, created_at, contacto:contactos(id, nombre, apellidos, empresa, email, telefono, tipo)';

type FilaTarea = Omit<TareaLista, 'contacto'> & { contacto: ContactoTarjeta | ContactoTarjeta[] | null };

function aTarea(f: FilaTarea): TareaLista {
  return { ...f, contacto: Array.isArray(f.contacto) ? (f.contacto[0] ?? null) : f.contacto };
}

function errorEscritura(accion: string, error: { message: string; code?: string }): Error {
  if (error.code === '23503') return new ErrorCrm('datos', 'El contacto o el responsable ya no existe. Recargá la página.');
  return new Error(`No se pudo ${accion} (${error.message})`);
}

/** Todas las pendientes y las últimas hechas. */
export async function leerTareas(db: SupabaseClient): Promise<{ tareas: TareaLista[]; hechasTotal: number }> {
  const [p, h] = await Promise.all([
    db.from('tareas').select(SELECT_TAREA).eq('hecha', false).order('vence_at', { ascending: true, nullsFirst: false }).limit(2000),
    db.from('tareas').select(SELECT_TAREA, { count: 'exact' }).eq('hecha', true).order('hecha_at', { ascending: false, nullsFirst: false }).limit(HECHAS_VISIBLES),
  ]);
  if (p.error) throw new Error(`No se pudieron leer las tareas (${p.error.message})`);
  if (h.error) throw new Error(`No se pudieron leer las tareas hechas (${h.error.message})`);
  const tareas = [...((p.data ?? []) as unknown as FilaTarea[]), ...((h.data ?? []) as unknown as FilaTarea[])].map(aTarea);
  return { tareas, hechasTotal: h.count ?? 0 };
}

async function leerTarea(db: SupabaseClient, id: string): Promise<TareaLista> {
  const { data, error } = await db.from('tareas').select(SELECT_TAREA).eq('id', id).maybeSingle();
  if (error) throw new Error(`No se pudo leer la tarea (${error.message})`);
  if (!data) throw new ErrorCrm('no_encontrado', 'La tarea ya no existe.');
  return aTarea(data as unknown as FilaTarea);
}

export async function crearTarea(db: SupabaseClient, d: DatosTarea, autor: string): Promise<TareaLista> {
  const { data, error } = await db
    .from('tareas')
    .insert({
      titulo: d.titulo,
      notas: d.notas,
      vence_at: d.vence_at,
      prioridad: d.prioridad,
      responsable_id: d.responsable_id,
      contacto_id: d.contacto_id,
      creada_por: autor,
    })
    .select('id')
    .single();
  if (error) throw errorEscritura('crear la tarea', error);
  return leerTarea(db, data.id as string);
}

export async function actualizarTarea(db: SupabaseClient, id: string, c: CambiosTarea): Promise<TareaLista> {
  const cambios: Record<string, unknown> = { ...c };
  if (c.hecha !== undefined) cambios.hecha_at = c.hecha ? new Date().toISOString() : null;
  if (!Object.keys(cambios).length) return leerTarea(db, id);
  const { data, error } = await db.from('tareas').update(cambios).eq('id', id).select('id');
  if (error) throw errorEscritura('guardar la tarea', error);
  if (!data?.length) throw new ErrorCrm('no_encontrado', 'La tarea ya no existe.');
  return leerTarea(db, id);
}

export async function borrarTarea(db: SupabaseClient, id: string): Promise<void> {
  const { data, error } = await db.from('tareas').delete().eq('id', id).select('id');
  if (error) throw new Error(`No se pudo borrar la tarea (${error.message})`);
  if (!data?.length) throw new ErrorCrm('no_encontrado', 'La tarea ya no existe.');
}
