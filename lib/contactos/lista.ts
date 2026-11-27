import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { CampoPersonalizado, Contacto, Equipo } from '@/lib/crm/tipos';
import { POR_PAGINA, aplicarFiltros as filtrosPuros, aplicarOrden as ordenPuro, rangoPagina, type FiltrosContactos, type OrdenContactos } from './filtros';

// El constructor de supabase-js tiene tipos genéricos tan profundos que TypeScript no
// los resuelve contra ConsultaFiltrable: se pasa como `any` y se devuelve con su tipo.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Cualquiera = any;
function aplicarFiltros<T>(q: T, f: FiltrosContactos): T {
  return filtrosPuros(q as Cualquiera, f) as T;
}
function aplicarOrden<T>(q: T, orden: OrdenContactos): T {
  return ordenPuro(q as Cualquiera, orden) as T;
}

// Lecturas de la lista de contactos (/contactos), sus filtros y la exportación.

export const COLS_LISTA =
  'id, nombre, apellidos, telefono, email, empresa, tipo, origen, etiquetas, responsable_id, foto_url, pais, dnd, ultimo_contacto_at, ultimo_entrante_at, created_at';

export type ContactoFila = Pick<
  Contacto,
  | 'id'
  | 'nombre'
  | 'apellidos'
  | 'telefono'
  | 'email'
  | 'empresa'
  | 'tipo'
  | 'origen'
  | 'etiquetas'
  | 'responsable_id'
  | 'foto_url'
  | 'pais'
  | 'dnd'
  | 'ultimo_contacto_at'
  | 'ultimo_entrante_at'
  | 'created_at'
>;

export interface PaginaContactos {
  contactos: ContactoFila[];
  total: number;
  pagina: number;
  porPagina: number;
}

export type PersonaEquipo = Pick<Equipo, 'id' | 'nombre' | 'email' | 'color' | 'activo' | 'rol'>;

export interface OpcionesContactos {
  etiquetas: { etiqueta: string; n: number }[];
  origenes: { origen: string; n: number }[];
}

export async function listarContactos(db: SupabaseClient, f: FiltrosContactos, porPagina = POR_PAGINA): Promise<PaginaContactos> {
  const [desde, hasta] = rangoPagina(f.pagina, porPagina);
  const consulta = aplicarOrden(aplicarFiltros(db.from('contactos').select(COLS_LISTA, { count: 'exact' }), f), f.orden);
  const { data, error, count } = await consulta.range(desde, hasta);
  if (error?.code === 'PGRST103') {
    // Una página más allá del final (PostgREST responde 416): lista vacía con el total real.
    const r = await aplicarFiltros(db.from('contactos').select('id', { count: 'exact', head: true }), f);
    return { contactos: [], total: r.count ?? 0, pagina: f.pagina, porPagina };
  }
  if (error) throw new Error(`No se pudieron leer los contactos (${error.message})`);
  return { contactos: (data ?? []) as ContactoFila[], total: count ?? 0, pagina: f.pagina, porPagina };
}

export async function opcionesContactos(db: SupabaseClient): Promise<OpcionesContactos> {
  const { data, error } = await db.rpc('crm_contactos_opciones');
  if (error) throw new Error(`No se pudieron leer las etiquetas (${error.message})`);
  const d = (data ?? {}) as Partial<OpcionesContactos>;
  return { etiquetas: d.etiquetas ?? [], origenes: d.origenes ?? [] };
}

export async function listarEquipo(db: SupabaseClient): Promise<PersonaEquipo[]> {
  const { data, error } = await db.from('equipo').select('id, nombre, email, color, activo, rol').order('nombre');
  if (error) throw new Error(`No se pudo leer el equipo (${error.message})`);
  return (data ?? []) as PersonaEquipo[];
}

/** Contactos creados hoy (hora de Costa Rica), para el encabezado de la lista. */
export async function nuevosHoy(db: SupabaseClient, ahora = new Date()): Promise<number> {
  const dia = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Costa_Rica' }).format(ahora);
  const { count, error } = await db.from('contactos').select('id', { count: 'exact', head: true }).gte('created_at', `${dia}T00:00:00-06:00`);
  if (error) return 0;
  return count ?? 0;
}

/** Ids de todos los que cumplen el filtro (acciones en lote sobre "todos"). Con tope. */
export async function idsConFiltros(db: SupabaseClient, f: FiltrosContactos, tope = 5000): Promise<string[]> {
  const ids: string[] = [];
  for (let desde = 0; desde < tope; desde += 1000) {
    const { data, error } = await aplicarOrden(aplicarFiltros(db.from('contactos').select('id'), f), f.orden).range(desde, Math.min(desde + 999, tope - 1));
    if (error) throw new Error(`No se pudieron leer los contactos (${error.message})`);
    ids.push(...(data ?? []).map((r) => r.id as string));
    if (!data || data.length < 1000) break;
  }
  return ids;
}

/** Filas completas para exportar: por filtro o por ids elegidos. */
export async function contactosParaExportar(db: SupabaseClient, o: { filtros: FiltrosContactos; ids?: string[] }): Promise<Contacto[]> {
  const filas: Contacto[] = [];
  if (o.ids?.length) {
    for (let i = 0; i < o.ids.length; i += 200) {
      const lote = o.ids.slice(i, i + 200);
      const { data, error } = await aplicarOrden(db.from('contactos').select('*').in('id', lote), o.filtros.orden);
      if (error) throw new Error(`No se pudieron exportar los contactos (${error.message})`);
      filas.push(...((data ?? []) as Contacto[]));
    }
    return filas;
  }
  for (let desde = 0; desde < 50_000; desde += 1000) {
    const { data, error } = await aplicarOrden(aplicarFiltros(db.from('contactos').select('*'), o.filtros), o.filtros.orden).range(desde, desde + 999);
    if (error) throw new Error(`No se pudieron exportar los contactos (${error.message})`);
    filas.push(...((data ?? []) as Contacto[]));
    if (!data || data.length < 1000) break;
  }
  return filas;
}

export async function camposPersonalizados(db: SupabaseClient): Promise<CampoPersonalizado[]> {
  const { data, error } = await db.from('campos_personalizados').select('id, clave, nombre, tipo, opciones, orden, ghl_id').order('orden').order('nombre');
  if (error) throw new Error(`No se pudieron leer los campos personalizados (${error.message})`);
  return ((data ?? []) as CampoPersonalizado[]).map((c) => ({ ...c, opciones: Array.isArray(c.opciones) ? c.opciones : [] }));
}
