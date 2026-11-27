// Filtros de la lista de contactos. Viven en la URL (?q=&tipo=&etiqueta=&origen=
// &responsable=&conversacion=1&orden=&pagina=) para que "atrás" desde una ficha vuelva
// a la misma lista y otras pantallas puedan enlazar directo (p. ej. ?etiqueta=usa).
// Lo mismo arma la consulta de Supabase de la lista, del "Cargar más" del teléfono,
// de la exportación y de las acciones en lote sobre "todos los que cumplen el filtro".
//
// Lógica pura: sin Supabase ni servidor, para probarla con vitest.

import type { TipoContacto } from '@/lib/crm/tipos';
import { TIPOS_CONTACTO } from '@/lib/crm/tipos';

export type OrdenContactos = 'reciente' | 'creado' | 'nombre';

export const ORDENES: { id: OrdenContactos; label: string }[] = [
  { id: 'reciente', label: 'Último contacto' },
  { id: 'creado', label: 'Recién creados' },
  { id: 'nombre', label: 'Nombre (A–Z)' },
];

export const POR_PAGINA = 50;

/** Responsable: el id de una persona del equipo, 'sin' (sin asignar) o '' (todos). */
export interface FiltrosContactos {
  q: string;
  tipo: TipoContacto | '';
  etiqueta: string;
  origen: string;
  responsable: string;
  conversacion: boolean;
  orden: OrdenContactos;
  pagina: number;
}

export const FILTROS_VACIOS: FiltrosContactos = {
  q: '',
  tipo: '',
  etiqueta: '',
  origen: '',
  responsable: '',
  conversacion: false,
  orden: 'reciente',
  pagina: 1,
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TIPOS = new Set<string>(TIPOS_CONTACTO.map((t) => t.id));
const ORDENES_VALIDOS = new Set<string>(ORDENES.map((o) => o.id));

type Entrada = URLSearchParams | Record<string, string | string[] | undefined>;

function valor(p: Entrada, k: string): string {
  if (p instanceof URLSearchParams) return p.get(k) ?? '';
  const v = p[k];
  return (Array.isArray(v) ? v[0] : v) ?? '';
}

/** Lee los filtros de la URL. Lo que no se reconoce se ignora (no se manda al servidor). */
export function leerFiltros(p: Entrada): FiltrosContactos {
  const tipo = valor(p, 'tipo');
  const responsable = valor(p, 'responsable');
  const orden = valor(p, 'orden');
  const pagina = Math.floor(Number(valor(p, 'pagina')));
  return {
    q: valor(p, 'q').trim().slice(0, 120),
    tipo: TIPOS.has(tipo) ? (tipo as TipoContacto) : '',
    etiqueta: valor(p, 'etiqueta').trim().slice(0, 80),
    origen: valor(p, 'origen').trim().slice(0, 60),
    responsable: responsable === 'sin' || UUID.test(responsable) ? responsable : '',
    conversacion: valor(p, 'conversacion') === '1',
    orden: ORDENES_VALIDOS.has(orden) ? (orden as OrdenContactos) : 'reciente',
    pagina: Number.isFinite(pagina) && pagina > 1 ? Math.min(pagina, 10_000) : 1,
  };
}

/** Los filtros como parámetros de URL, sin los valores por defecto (URL corta y estable). */
export function aParams(f: Partial<FiltrosContactos>): URLSearchParams {
  const p = new URLSearchParams();
  if (f.q?.trim()) p.set('q', f.q.trim());
  if (f.tipo) p.set('tipo', f.tipo);
  if (f.etiqueta) p.set('etiqueta', f.etiqueta);
  if (f.origen) p.set('origen', f.origen);
  if (f.responsable) p.set('responsable', f.responsable);
  if (f.conversacion) p.set('conversacion', '1');
  if (f.orden && f.orden !== 'reciente') p.set('orden', f.orden);
  if (f.pagina && f.pagina > 1) p.set('pagina', String(f.pagina));
  return p;
}

/** Cuántos filtros (sin contar búsqueda ni orden) están puestos. */
export function filtrosActivos(f: FiltrosContactos): number {
  return [f.tipo, f.etiqueta, f.origen, f.responsable, f.conversacion ? '1' : ''].filter(Boolean).length;
}

/**
 * Búsqueda libre como filtro `or` de PostgREST: nombre, apellidos, correo, empresa y
 * teléfono (por dígitos). "Ana Mora" también busca nombre=Ana y apellidos=Mora.
 * Se sacan los caracteres que rompen la sintaxis del filtro (coma, paréntesis, comodines).
 */
export function filtroBusqueda(q: string): string | null {
  const t = q
    .replace(/[%,()*"\\:]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!t) return null;
  const partes = [`nombre.ilike.*${t}*`, `apellidos.ilike.*${t}*`, `email.ilike.*${t}*`, `empresa.ilike.*${t}*`];
  const digitos = t.replace(/\D/g, '');
  if (digitos.length >= 3) partes.push(`telefono.ilike.*${digitos}*`);
  const palabras = t.split(' ');
  if (palabras.length >= 2) {
    partes.push(`and(nombre.ilike.*${palabras[0]}*,apellidos.ilike.*${palabras.slice(1).join(' ')}*)`);
  }
  return partes.join(',');
}

/**
 * Lo mínimo del constructor de consultas de supabase-js que usan los filtros. Con
 * esta forma las pruebas pasan un objeto que anota las llamadas.
 */
export interface ConsultaFiltrable<T> {
  eq(columna: string, valor: unknown): T;
  contains(columna: string, valor: unknown): T;
  or(filtro: string): T;
  is(columna: string, valor: null): T;
  not(columna: string, operador: string, valor: unknown): T;
  order(columna: string, opciones?: { ascending?: boolean; nullsFirst?: boolean }): T;
}

export function aplicarFiltros<T extends ConsultaFiltrable<T>>(consulta: T, f: FiltrosContactos): T {
  let c = consulta;
  if (f.tipo) c = c.eq('tipo', f.tipo);
  if (f.etiqueta) c = c.contains('etiquetas', [f.etiqueta]);
  if (f.origen) c = c.eq('origen', f.origen);
  if (f.responsable === 'sin') c = c.is('responsable_id', null);
  else if (f.responsable) c = c.eq('responsable_id', f.responsable);
  // "Con conversación": la persona escribió alguna vez (mensaje o comentario entrante).
  if (f.conversacion) c = c.not('ultimo_entrante_at', 'is', null);
  const busqueda = filtroBusqueda(f.q);
  if (busqueda) c = c.or(busqueda);
  return c;
}

/** Orden de la lista, con desempates para que la paginación no repita ni salte filas. */
export function aplicarOrden<T extends ConsultaFiltrable<T>>(consulta: T, orden: OrdenContactos): T {
  if (orden === 'nombre') {
    return consulta
      .order('nombre', { ascending: true, nullsFirst: false })
      .order('apellidos', { ascending: true, nullsFirst: false })
      .order('id', { ascending: true });
  }
  if (orden === 'creado') return consulta.order('created_at', { ascending: false }).order('id', { ascending: true });
  return consulta
    .order('ultimo_contacto_at', { ascending: false, nullsFirst: false })
    .order('created_at', { ascending: false })
    .order('id', { ascending: true });
}

/** Desde/hasta (inclusive) para `.range()` de una página. */
export function rangoPagina(pagina: number, porPagina = POR_PAGINA): [number, number] {
  const p = Math.max(1, Math.floor(pagina) || 1);
  return [(p - 1) * porPagina, p * porPagina - 1];
}

export function totalPaginas(total: number, porPagina = POR_PAGINA): number {
  return Math.max(1, Math.ceil(total / porPagina));
}
