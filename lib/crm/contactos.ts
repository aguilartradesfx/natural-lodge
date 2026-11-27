// La puerta de entrada de personas al CRM. Zernio (WhatsApp, Instagram, Messenger,
// comentarios), las reservas de Orbe, el importador y el panel pasan todos por acá:
// así un huésped que escribió por Instagram, después reservó y después mandó un
// WhatsApp queda como UNA persona con todo su historial.
//
// Deduplicación: correo → teléfono. Ninguno de los dos es único en la base (los
// asesores de una agencia comparten el teléfono), así que con varias coincidencias
// gana la más reciente.

import type { SupabaseClient } from '@supabase/supabase-js';
import type { Actividad, Contacto, TipoActividad } from './tipos';

/** Error con un código que la ruta traduce a su estado HTTP. */
export class ErrorCrm extends Error {
  constructor(
    public codigo: 'datos' | 'no_encontrado' | 'ocupado' | 'duplicado' | 'conexion',
    mensaje: string,
  ) {
    super(mensaje);
    this.name = 'ErrorCrm';
  }
}

export function estadoHttp(e: unknown): number {
  if (e instanceof ErrorCrm) {
    return { datos: 400, no_encontrado: 404, ocupado: 409, duplicado: 409, conexion: 503 }[e.codigo];
  }
  return 500;
}

// ── Normalización ────────────────────────────────────────────────

/**
 * Teléfono en E.164 (+50685470437) o null si no parece un teléfono.
 * 8 dígitos sin código = Costa Rica; 10 dígitos sin código = EE. UU./Canadá
 * (la mayoría de los prospectos B2B).
 */
export function normalizarTelefono(texto: string | null | undefined, paisPorDefecto = '506'): string | null {
  if (!texto) return null;
  const crudo = String(texto).trim();
  if (!crudo) return null;
  const internacional = crudo.startsWith('+') || crudo.startsWith('00');
  let digitos = crudo.replace(/\D/g, '');
  if (crudo.startsWith('00')) digitos = digitos.slice(2);
  if (!digitos) return null;

  if (!internacional) {
    if (digitos.length === 8) return `+${paisPorDefecto}${digitos}`;
    if (digitos.length === 10 && /^[2-9]/.test(digitos)) return `+1${digitos}`;
    if (digitos.length < 8) return null;
  }
  const doble = /^506506(\d{8})$/.exec(digitos);
  if (doble) digitos = `506${doble[1]}`;
  if (digitos.length < 8 || digitos.length > 15) return null;
  return `+${digitos}`;
}

const RE_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function normalizarEmail(texto: string | null | undefined): string | null {
  if (!texto) return null;
  const e = String(texto).trim().toLowerCase();
  return RE_EMAIL.test(e) ? e : null;
}

export function nombreCompleto(c: Pick<Contacto, 'nombre' | 'apellidos'> & Partial<Pick<Contacto, 'empresa' | 'email' | 'telefono'>>): string {
  const n = [c.nombre, c.apellidos].filter(Boolean).join(' ').trim();
  return n || c.empresa || c.email || c.telefono || 'Sin nombre';
}

/** "Ana María Mora" → { nombre: "Ana", apellidos: "María Mora" }. */
export function partirNombre(completo: string | null | undefined): { nombre: string | null; apellidos: string | null } {
  const palabras = String(completo ?? '').trim().split(/\s+/).filter(Boolean);
  if (!palabras.length) return { nombre: null, apellidos: null };
  return { nombre: palabras[0], apellidos: palabras.length > 1 ? palabras.slice(1).join(' ') : null };
}

// ── Lectura ──────────────────────────────────────────────────────

export async function obtenerContacto(db: SupabaseClient, id: string): Promise<Contacto | null> {
  const { data, error } = await db.from('contactos').select('*').eq('id', id).maybeSingle();
  if (error) throw new Error(`No se pudo leer el contacto (${error.message})`);
  return (data as Contacto | null) ?? null;
}

/** El contacto con ese correo o, si no, ese teléfono. El más reciente si hay varios. */
export async function buscarExistente(
  db: SupabaseClient,
  o: { email?: string | null; telefono?: string | null },
): Promise<Contacto | null> {
  const email = normalizarEmail(o.email);
  const telefono = normalizarTelefono(o.telefono);
  if (email) {
    const { data, error } = await db
      .from('contactos')
      .select('*')
      .eq('email', email)
      .order('ultimo_contacto_at', { ascending: false, nullsFirst: false })
      .limit(1);
    if (error) throw new Error(`No se pudo buscar por correo (${error.message})`);
    if (data?.[0]) return data[0] as Contacto;
  }
  if (telefono) {
    const { data, error } = await db
      .from('contactos')
      .select('*')
      .eq('telefono', telefono)
      .order('ultimo_contacto_at', { ascending: false, nullsFirst: false })
      .limit(1);
    if (error) throw new Error(`No se pudo buscar por teléfono (${error.message})`);
    if (data?.[0]) return data[0] as Contacto;
  }
  return null;
}

// ── Escritura ────────────────────────────────────────────────────

export interface DatosLead {
  nombre?: string | null;
  apellidos?: string | null;
  email?: string | null;
  telefono?: string | null;
  empresa?: string | null;
  tipo?: Contacto['tipo'];
  idioma?: string | null;
  pais?: string | null;
  ciudad?: string | null;
  origen: string;
  etiquetas?: string[];
  campos?: Record<string, unknown>;
  atribucion?: Record<string, unknown>;
}

/**
 * Crea el contacto o completa el existente (mismo correo o teléfono). Nunca pisa un
 * dato que ya estaba: solo llena los vacíos y suma etiquetas.
 */
export async function registrarLead(
  db: SupabaseClient,
  d: DatosLead,
): Promise<{ contacto: Contacto; nuevo: boolean }> {
  const email = normalizarEmail(d.email);
  const telefono = normalizarTelefono(d.telefono);
  const existente = await buscarExistente(db, { email, telefono });

  if (existente) {
    const cambios: Record<string, unknown> = {};
    const llenar = (campo: keyof Contacto, valor: unknown) => {
      if (valor !== null && valor !== undefined && valor !== '' && !existente[campo]) cambios[campo] = valor;
    };
    llenar('nombre', d.nombre);
    llenar('apellidos', d.apellidos);
    llenar('email', email);
    llenar('telefono', telefono);
    llenar('empresa', d.empresa);
    llenar('idioma', d.idioma);
    llenar('pais', d.pais);
    llenar('ciudad', d.ciudad);
    const etiquetas = [...new Set([...(existente.etiquetas ?? []), ...(d.etiquetas ?? [])])];
    if (etiquetas.length !== (existente.etiquetas ?? []).length) cambios.etiquetas = etiquetas;
    if (d.campos && Object.keys(d.campos).length) cambios.campos = { ...d.campos, ...existente.campos };
    if (d.tipo && existente.tipo === 'prospecto' && d.tipo === 'huesped') cambios.tipo = 'huesped';
    if (!Object.keys(cambios).length) return { contacto: existente, nuevo: false };
    const { data, error } = await db.from('contactos').update(cambios).eq('id', existente.id).select('*').single();
    if (error) throw new Error(`No se pudo actualizar el contacto (${error.message})`);
    return { contacto: data as Contacto, nuevo: false };
  }

  const { data, error } = await db
    .from('contactos')
    .insert({
      nombre: d.nombre ?? null,
      apellidos: d.apellidos ?? null,
      email,
      telefono,
      empresa: d.empresa ?? null,
      tipo: d.tipo ?? 'prospecto',
      idioma: d.idioma ?? null,
      pais: d.pais ?? null,
      ciudad: d.ciudad ?? null,
      origen: d.origen,
      etiquetas: d.etiquetas ?? [],
      campos: d.campos ?? {},
      atribucion: d.atribucion ?? {},
    })
    .select('*')
    .single();
  if (error) throw new Error(`No se pudo crear el contacto (${error.message})`);
  return { contacto: data as Contacto, nuevo: true };
}

export interface NuevaActividad {
  contacto_id: string;
  tipo: TipoActividad;
  direccion?: 'entrante' | 'saliente' | null;
  contenido?: string | null;
  datos?: Record<string, unknown>;
  autor?: string | null;
  externo_id?: string | null;
  ocurrio_at?: string;
}

/** Deja algo en el historial del contacto. Lanza si no se pudo (incluye duplicados de externo_id). */
export async function registrarActividad(db: SupabaseClient, a: NuevaActividad): Promise<Actividad> {
  const { data, error } = await db
    .from('actividades')
    .insert({
      contacto_id: a.contacto_id,
      tipo: a.tipo,
      direccion: a.direccion ?? null,
      contenido: a.contenido ?? null,
      datos: a.datos ?? {},
      autor: a.autor ?? null,
      externo_id: a.externo_id ?? null,
      ...(a.ocurrio_at ? { ocurrio_at: a.ocurrio_at } : {}),
    })
    .select('*')
    .single();
  if (error) throw new Error(`No se pudo guardar la actividad (${error.message}${error.code === '23505' ? ', duplicate' : ''})`);
  return data as Actividad;
}

/** Suma etiquetas sin repetir. Devuelve las etiquetas finales. */
export async function agregarEtiquetas(db: SupabaseClient, contactoId: string, nuevas: string[]): Promise<string[]> {
  const c = await obtenerContacto(db, contactoId);
  if (!c) throw new ErrorCrm('no_encontrado', 'El contacto no existe.');
  const etiquetas = [...new Set([...(c.etiquetas ?? []), ...nuevas.map((t) => t.trim()).filter(Boolean)])];
  if (etiquetas.length === (c.etiquetas ?? []).length) return etiquetas;
  const { error } = await db.from('contactos').update({ etiquetas }).eq('id', contactoId);
  if (error) throw new Error(`No se pudieron guardar las etiquetas (${error.message})`);
  return etiquetas;
}

export async function quitarEtiquetas(db: SupabaseClient, contactoId: string, quitar: string[]): Promise<string[]> {
  const c = await obtenerContacto(db, contactoId);
  if (!c) throw new ErrorCrm('no_encontrado', 'El contacto no existe.');
  const fuera = new Set(quitar.map((t) => t.toLowerCase()));
  const etiquetas = (c.etiquetas ?? []).filter((t) => !fuera.has(t.toLowerCase()));
  const { error } = await db.from('contactos').update({ etiquetas }).eq('id', contactoId);
  if (error) throw new Error(`No se pudieron guardar las etiquetas (${error.message})`);
  return etiquetas;
}

/** Aviso en la campana del panel. Nunca lanza: un aviso que falla no tumba lo demás. */
export async function notificar(
  db: SupabaseClient,
  n: { tipo: string; titulo: string; cuerpo?: string | null; enlace?: string | null; contacto_id?: string | null },
): Promise<void> {
  const { error } = await db.from('notificaciones').insert({
    tipo: n.tipo,
    titulo: n.titulo,
    cuerpo: n.cuerpo ?? null,
    enlace: n.enlace ?? null,
    contacto_id: n.contacto_id ?? null,
  });
  if (error) console.error('crm: no se pudo crear la notificación', error);
}
