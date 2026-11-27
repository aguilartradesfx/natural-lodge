// Unir dos fichas duplicadas: qué datos del contacto que se va completan al que queda.
// Lógica pura (se prueba con vitest). La transacción la hace la función de Postgres
// crm_unir_contactos (supabase/migrations/20261111200000_contactos_y_usuarios.sql).
//
// Reglas: nunca se pisa un dato del que queda; solo se llenan los vacíos. Lo que se
// suma (etiquetas, campos personalizados) se junta. Las fechas toman lo que tenga
// sentido (el contacto más viejo, el mensaje más reciente). "No contactar" gana si
// cualquiera de los dos lo tenía.

import type { Contacto, TipoContacto } from '@/lib/crm/tipos';

/** Columnas que la función de Postgres sabe cambiar (las claves de p_cambios). */
export type CampoUnible =
  | 'nombre'
  | 'apellidos'
  | 'telefono'
  | 'email'
  | 'empresa'
  | 'tipo'
  | 'idioma'
  | 'pais'
  | 'ciudad'
  | 'origen'
  | 'foto_url'
  | 'responsable_id'
  | 'dnd'
  | 'bot_pausado_hasta'
  | 'bot_pausado_por'
  | 'bandeja_leida_at'
  | 'ultimo_contacto_at'
  | 'ultimo_entrante_at'
  | 'ghl_id'
  | 'created_at'
  | 'etiquetas'
  | 'campos'
  | 'atribucion';

export type CambiosUnion = Partial<Record<CampoUnible, unknown>>;

export interface PlanUnion {
  cambios: CambiosUnion;
  /** Para mostrar antes de confirmar: "Teléfono", "Correo"… */
  completados: string[];
  etiquetasNuevas: string[];
  camposNuevos: string[];
}

const TEXTOS: { campo: CampoUnible & keyof Contacto; label: string }[] = [
  { campo: 'nombre', label: 'Nombre' },
  { campo: 'apellidos', label: 'Apellidos' },
  { campo: 'telefono', label: 'Teléfono' },
  { campo: 'email', label: 'Correo' },
  { campo: 'empresa', label: 'Empresa' },
  { campo: 'idioma', label: 'Idioma' },
  { campo: 'pais', label: 'País' },
  { campo: 'ciudad', label: 'Ciudad' },
  { campo: 'foto_url', label: 'Foto' },
  { campo: 'responsable_id', label: 'Responsable' },
  { campo: 'ghl_id', label: '' },
];

/** Prospecto y Otro son "sin definir": un tipo concreto del otro contacto los reemplaza. */
const TIPO_GENERICO = new Set<TipoContacto>(['prospecto', 'otro']);

export function vacio(v: unknown): boolean {
  if (v === null || v === undefined) return true;
  if (typeof v === 'string') return v.trim() === '';
  if (Array.isArray(v)) return v.length === 0;
  return false;
}

const ms = (iso: string | null | undefined) => (iso ? Date.parse(iso) : NaN);

function masReciente(a: string | null, b: string | null): string | null {
  if (!a) return b;
  if (!b) return a;
  return ms(b) > ms(a) ? b : a;
}

/** Junta etiquetas sin repetir (sin distinguir mayúsculas), las del que queda primero. */
export function juntarEtiquetas(principal: string[], otro: string[]): string[] {
  const vistas = new Set(principal.map((t) => t.toLowerCase()));
  const out = [...principal];
  for (const t of otro) {
    const k = t.toLowerCase();
    if (!t.trim() || vistas.has(k)) continue;
    vistas.add(k);
    out.push(t);
  }
  return out;
}

/** Completa las claves vacías de `principal` con las de `otro`. Devuelve el objeto y qué claves se llenaron. */
export function juntarObjeto(
  principal: Record<string, unknown>,
  otro: Record<string, unknown>,
): { valor: Record<string, unknown>; llenadas: string[] } {
  const valor = { ...principal };
  const llenadas: string[] = [];
  for (const [k, v] of Object.entries(otro ?? {})) {
    if (vacio(v)) continue;
    if (vacio(valor[k])) {
      valor[k] = v;
      llenadas.push(k);
    }
  }
  return { valor, llenadas };
}

export function planUnion(principal: Contacto, otro: Contacto): PlanUnion {
  const cambios: CambiosUnion = {};
  const completados: string[] = [];

  for (const { campo, label } of TEXTOS) {
    if (vacio(principal[campo]) && !vacio(otro[campo])) {
      cambios[campo] = otro[campo];
      if (label) completados.push(label);
    }
  }

  if (TIPO_GENERICO.has(principal.tipo) && !TIPO_GENERICO.has(otro.tipo)) {
    cambios.tipo = otro.tipo;
    completados.push('Tipo');
  }

  // Un contacto creado a mano no dice de dónde llegó: gana el origen real del otro.
  if (principal.origen === 'manual' && otro.origen && otro.origen !== 'manual') {
    cambios.origen = otro.origen;
    completados.push('Origen');
  }

  const etiquetas = juntarEtiquetas(principal.etiquetas ?? [], otro.etiquetas ?? []);
  const etiquetasNuevas = etiquetas.slice((principal.etiquetas ?? []).length);
  if (etiquetasNuevas.length) cambios.etiquetas = etiquetas;

  const campos = juntarObjeto(principal.campos ?? {}, otro.campos ?? {});
  if (campos.llenadas.length) cambios.campos = campos.valor;

  const atribucion = juntarObjeto(principal.atribucion ?? {}, otro.atribucion ?? {});
  if (atribucion.llenadas.length) cambios.atribucion = atribucion.valor;

  if (!principal.dnd && otro.dnd) {
    cambios.dnd = true;
    completados.push('No contactar');
  }

  // La pausa del bot más larga sigue valiendo.
  if (otro.bot_pausado_hasta && masReciente(principal.bot_pausado_hasta, otro.bot_pausado_hasta) === otro.bot_pausado_hasta && otro.bot_pausado_hasta !== principal.bot_pausado_hasta) {
    cambios.bot_pausado_hasta = otro.bot_pausado_hasta;
    cambios.bot_pausado_por = otro.bot_pausado_por;
  }

  for (const campo of ['ultimo_contacto_at', 'ultimo_entrante_at', 'bandeja_leida_at'] as const) {
    const r = masReciente(principal[campo], otro[campo]);
    if (r !== principal[campo]) cambios[campo] = r;
  }

  // "Cliente desde": la fecha del contacto más viejo.
  if (ms(otro.created_at) < ms(principal.created_at)) cambios.created_at = otro.created_at;

  return { cambios, completados, etiquetasNuevas, camposNuevos: campos.llenadas };
}
