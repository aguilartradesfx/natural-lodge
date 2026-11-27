// Validación de lo que el panel cambia en una ficha (datos, campos personalizados,
// etiquetas) y el texto que queda en el historial. Lógica pura (vitest).

import { ErrorCrm, normalizarEmail, normalizarTelefono } from '@/lib/crm/contactos';
import type { CampoPersonalizado, Contacto, TipoContacto } from '@/lib/crm/tipos';
import { TIPOS_CONTACTO } from '@/lib/crm/tipos';

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Etiqueta que silencia al asistente para una persona (la usaba GHL y la respeta el bot). */
export const ETIQUETA_BOT_DESACTIVADO = 'bot desactivado';

export const IDIOMAS: { id: string; label: string }[] = [
  { id: 'es', label: 'Español' },
  { id: 'en', label: 'Inglés' },
  { id: 'fr', label: 'Francés' },
  { id: 'de', label: 'Alemán' },
  { id: 'pt', label: 'Portugués' },
  { id: 'it', label: 'Italiano' },
];

const TIPOS = new Set<string>(TIPOS_CONTACTO.map((t) => t.id));

export type CampoDatos =
  | 'nombre'
  | 'apellidos'
  | 'email'
  | 'telefono'
  | 'empresa'
  | 'tipo'
  | 'idioma'
  | 'pais'
  | 'ciudad'
  | 'responsable_id'
  | 'dnd';

export const LABEL_DATO: Record<CampoDatos, string> = {
  nombre: 'el nombre',
  apellidos: 'los apellidos',
  email: 'el correo',
  telefono: 'el teléfono',
  empresa: 'la empresa',
  tipo: 'el tipo',
  idioma: 'el idioma',
  pais: 'el país',
  ciudad: 'la ciudad',
  responsable_id: 'el responsable',
  dnd: '"no contactar"',
};

function texto(v: unknown, max = 120): string | null {
  if (v === null || v === undefined) return null;
  if (typeof v !== 'string') throw new ErrorCrm('datos', 'Un dato no tiene el formato esperado.');
  const t = v.trim().replace(/\s+/g, ' ');
  return t ? t.slice(0, max) : null;
}

/**
 * Del cuerpo de un PATCH, los datos de la ficha que vienen, validados y normalizados.
 * Lo que no viene no se toca. Un correo o teléfono que no se entiende es un error claro.
 */
export function validarDatos(cuerpo: Record<string, unknown>, equipoIds: ReadonlySet<string>): Partial<Record<CampoDatos, unknown>> {
  const out: Partial<Record<CampoDatos, unknown>> = {};
  const tiene = (k: string) => Object.prototype.hasOwnProperty.call(cuerpo, k);

  for (const k of ['nombre', 'apellidos', 'empresa', 'pais', 'ciudad'] as const) {
    if (tiene(k)) out[k] = texto(cuerpo[k]);
  }
  if (tiene('email')) {
    const crudo = texto(cuerpo.email, 200);
    const email = normalizarEmail(crudo);
    if (crudo && !email) throw new ErrorCrm('datos', 'El correo no parece válido. Revisalo.');
    out.email = email;
  }
  if (tiene('telefono')) {
    const crudo = texto(cuerpo.telefono, 40);
    const tel = normalizarTelefono(crudo);
    if (crudo && !tel) throw new ErrorCrm('datos', 'El teléfono no parece válido. Usá 8 dígitos o el código de país (+1 305…).');
    out.telefono = tel;
  }
  if (tiene('tipo')) {
    if (typeof cuerpo.tipo !== 'string' || !TIPOS.has(cuerpo.tipo)) throw new ErrorCrm('datos', 'Elegí un tipo de contacto de la lista.');
    out.tipo = cuerpo.tipo as TipoContacto;
  }
  if (tiene('idioma')) {
    const i = texto(cuerpo.idioma, 10);
    if (i && !/^[a-z]{2}(-[A-Za-z]{2})?$/.test(i)) throw new ErrorCrm('datos', 'El idioma no es válido.');
    out.idioma = i;
  }
  if (tiene('responsable_id')) {
    const r = cuerpo.responsable_id;
    if (r === null || r === '') out.responsable_id = null;
    else if (typeof r === 'string' && UUID.test(r) && equipoIds.has(r)) out.responsable_id = r;
    else throw new ErrorCrm('datos', 'Esa persona no está en el equipo.');
  }
  if (tiene('dnd')) {
    if (typeof cuerpo.dnd !== 'boolean') throw new ErrorCrm('datos', '"No contactar" tiene que ser sí o no.');
    out.dnd = cuerpo.dnd;
  }
  return out;
}

/** Solo los datos que de verdad cambian respecto de la ficha. */
export function soloDistintos(antes: Pick<Contacto, CampoDatos>, cambios: Partial<Record<CampoDatos, unknown>>): Partial<Record<CampoDatos, unknown>> {
  const out: Partial<Record<CampoDatos, unknown>> = {};
  for (const [k, v] of Object.entries(cambios) as [CampoDatos, unknown][]) {
    if ((antes[k] ?? null) !== (v ?? null)) out[k] = v;
  }
  return out;
}

/** "el teléfono", "el teléfono y el correo", "el nombre, el teléfono y el correo". */
export function listaHumana(partes: string[]): string {
  if (partes.length <= 1) return partes[0] ?? '';
  return `${partes.slice(0, -1).join(', ')} y ${partes[partes.length - 1]}`;
}

/** Texto del historial para un cambio de datos: "Cambió el teléfono y el correo." */
export function resumenCambios(cambios: Partial<Record<CampoDatos, unknown>>, nombreResponsable?: (id: string | null) => string): string {
  const claves = Object.keys(cambios) as CampoDatos[];
  if (claves.length === 1 && claves[0] === 'responsable_id') {
    const id = cambios.responsable_id as string | null;
    return id ? `Asignado a ${nombreResponsable?.(id) ?? 'otra persona'}.` : 'Quedó sin responsable.';
  }
  if (claves.length === 1 && claves[0] === 'dnd') {
    return cambios.dnd ? 'Marcado como "no contactar".' : 'Ya se le puede contactar ("no contactar" apagado).';
  }
  return `Cambió ${listaHumana(claves.map((k) => LABEL_DATO[k]))}.`;
}

/** Normaliza una etiqueta escrita a mano. */
export function limpiarEtiqueta(t: unknown): string {
  if (typeof t !== 'string') throw new ErrorCrm('datos', 'La etiqueta tiene que ser un texto.');
  const e = t.trim().replace(/\s+/g, ' ').slice(0, 60);
  if (!e) throw new ErrorCrm('datos', 'Escribí la etiqueta.');
  return e;
}

/**
 * Valor de un campo personalizado según su tipo. Vacío = null (se borra el valor).
 * Número y moneda se guardan como número; fecha como AAAA-MM-DD; lista, una de sus opciones.
 */
export function validarCampo(def: Pick<CampoPersonalizado, 'nombre' | 'tipo' | 'opciones'>, v: unknown): string | number | null {
  if (v === null || v === undefined || (typeof v === 'string' && !v.trim())) return null;
  const s = typeof v === 'number' ? String(v) : typeof v === 'string' ? v.trim() : null;
  if (s === null) throw new ErrorCrm('datos', `«${def.nombre}» no tiene el formato esperado.`);
  switch (def.tipo) {
    case 'numero':
    case 'moneda': {
      const n = Number(s.replace(/[\s,]/g, ''));
      if (!Number.isFinite(n)) throw new ErrorCrm('datos', `«${def.nombre}» tiene que ser un número.`);
      return n;
    }
    case 'fecha': {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || Number.isNaN(Date.parse(`${s}T00:00:00Z`))) {
        throw new ErrorCrm('datos', `«${def.nombre}» tiene que ser una fecha.`);
      }
      return s;
    }
    case 'lista': {
      if (def.opciones?.length && !def.opciones.includes(s)) throw new ErrorCrm('datos', `Elegí una opción de «${def.nombre}».`);
      return s;
    }
    case 'url': {
      if (!/^https?:\/\/\S+$/i.test(s)) throw new ErrorCrm('datos', `«${def.nombre}» tiene que ser un enlace (https://…).`);
      return s.slice(0, 500);
    }
    case 'texto_largo':
      return s.slice(0, 4000);
    default:
      return s.slice(0, 500);
  }
}
