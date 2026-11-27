import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { claveDiaCR, filtroBusqueda, historialOrbe, inicioDiaCR, sumarDias, type CanalReserva, type PasoOrbe, type ReservaBase } from './estadia';

// Lecturas de reservas de Orbe para el panel (Inicio, /reservas, /reservas/[id]).
// Los agregados salen de la función SQL reservas_resumen (una sola llamada); las listas,
// de reservas_orbe con filtros por fecha de Costa Rica.

/** Columnas de una fila de lista (lo que muestran las tablas y las tarjetas). */
export const COLUMNAS_LISTA =
  'id, id_reserva_principal, id_reserva_secundario, estado, nombre, apellido, email, telefono, check_in, check_out, fecha_creacion_reserva, adultos, ninos, tipo_habitacion, cantidad_habitaciones, monto_total, moneda, tipo_canal_venta, agente_origen, etiqueta_actual, contacto_id';

export interface ReservaFila extends ReservaBase {
  id_reserva_secundario: string | null;
  telefono: string | null;
  fecha_creacion_reserva: string | null;
  etiqueta_actual: string | null;
  contacto_id: string | null;
}

/** La reserva completa (ficha). */
export interface ReservaCompleta extends ReservaFila {
  id_evento: string | null;
  monto_tarifa_base: number | string | null;
  nombre_hotel: string | null;
  id_hotel: string | null;
  timestamp_webhook: string | null;
  ghl_appointment_id: string | null;
  etiqueta_actualizada_en: string | null;
  created_at: string;
  updated_at: string | null;
}

interface PuntoDia {
  dia: string;
  n: number;
}

export interface MesReservas {
  inicio: string;
  reservas: number;
  noches: number;
  personas: number;
  valor: number;
}

export interface ResumenReservas {
  hoy: string;
  llegan_hoy: number;
  personas_llegan: number;
  se_van_hoy: number;
  personas_se_van: number;
  se_quedan: number;
  en_casa: number;
  personas_en_casa: number;
  habitaciones_en_casa: number;
  llegadas_7d: number;
  personas_7d: number;
  llegadas_prev_7d: number;
  serie_llegadas: PuntoDia[];
  mes: MesReservas;
  mes_anterior: MesReservas;
  /** Por mes de llegada: el anterior, el actual y los cuatro siguientes ("2026-11"). */
  meses: { mes: string; reservas: number; noches: number; valor: number }[];
  canales: { canal: CanalReserva; reservas: number; valor: number }[];
  vistas: Record<VistaReservas, number>;
}

export type VistaReservas = 'hoy' | 'proximas' | 'pasadas' | 'canceladas' | 'todas';

export const VISTAS: VistaReservas[] = ['hoy', 'proximas', 'pasadas', 'canceladas', 'todas'];

export function esVista(v: unknown): v is VistaReservas {
  return typeof v === 'string' && (VISTAS as string[]).includes(v);
}

/** Agregados de reservas (rpc reservas_resumen). Lanza si la base no responde. */
export async function leerResumenReservas(db: SupabaseClient): Promise<ResumenReservas> {
  const { data, error } = await db.rpc('reservas_resumen');
  if (error || !data) throw new Error(`No se pudo leer el resumen de reservas${error ? ` (${error.message})` : ''}.`);
  return data as ResumenReservas;
}

/** Filtro de "no cancelada" que también deja pasar estado vacío. */
const NO_CANCELADA = 'estado.is.null,estado.neq.Cancel';

export interface ListaReservas {
  filas: ReservaFila[];
  /** Hay más filas que las que se trajeron (límite). */
  hayMas: boolean;
}

/**
 * Reservas de una vista. Con búsqueda (`q`), busca en todas las reservas sin importar la
 * vista. Orden: próximas y de hoy por llegada; pasadas por salida (la más reciente arriba);
 * canceladas y todas por llegada, la más lejana arriba.
 */
export async function listarReservas(
  db: SupabaseClient,
  { vista, q, limite, hoy }: { vista: VistaReservas; q?: string; limite: number; hoy: string },
): Promise<ListaReservas> {
  const hoyIni = inicioDiaCR(hoy);
  const mananaIni = inicioDiaCR(sumarDias(hoy, 1));
  let consulta = db.from('reservas_orbe').select(COLUMNAS_LISTA);

  const filtro = q ? filtroBusqueda(q) : null;
  if (filtro) {
    consulta = consulta.or(filtro).order('check_in', { ascending: false, nullsFirst: false });
  } else if (vista === 'hoy') {
    consulta = consulta.or(NO_CANCELADA).lt('check_in', mananaIni).gte('check_out', hoyIni).order('check_in', { ascending: true });
  } else if (vista === 'proximas') {
    consulta = consulta.or(NO_CANCELADA).gte('check_in', mananaIni).order('check_in', { ascending: true });
  } else if (vista === 'pasadas') {
    consulta = consulta.or(NO_CANCELADA).lt('check_out', hoyIni).order('check_out', { ascending: false });
  } else if (vista === 'canceladas') {
    consulta = consulta.eq('estado', 'Cancel').order('check_in', { ascending: false, nullsFirst: false });
  } else {
    consulta = consulta.order('check_in', { ascending: false, nullsFirst: false });
  }

  const { data, error } = await consulta.order('id', { ascending: true }).limit(limite + 1);
  if (error) throw new Error(`No se pudieron leer las reservas (${error.message}).`);
  const filas = (data ?? []) as ReservaFila[];
  return { filas: filas.slice(0, limite), hayMas: filas.length > limite };
}

/** Próximas llegadas (incluye las de hoy), sin canceladas. Para el Inicio. */
export async function proximasLlegadas(db: SupabaseClient, hoy: string, limite = 8): Promise<ReservaFila[]> {
  const { data, error } = await db
    .from('reservas_orbe')
    .select(COLUMNAS_LISTA)
    .or(NO_CANCELADA)
    .gte('check_in', inicioDiaCR(hoy))
    .order('check_in', { ascending: true })
    .limit(limite + 4);
  if (error) throw new Error(`No se pudieron leer las próximas llegadas (${error.message}).`);
  return (data ?? []) as ReservaFila[];
}

// ── Ficha ─────────────────────────────────────────────────────────────────────

export interface ContactoReserva {
  id: string;
  nombre: string | null;
  apellidos: string | null;
  telefono: string | null;
  email: string | null;
  empresa: string | null;
  tipo: 'huesped' | 'prospecto' | 'agencia' | 'proveedor' | 'otro';
  pais: string | null;
  idioma: string | null;
  foto_url: string | null;
  etiquetas: string[];
  ultimo_contacto_at: string | null;
}

export interface EjecucionReserva {
  id: string;
  estado: 'ok' | 'error' | 'omitida';
  detalle: string | null;
  created_at: string;
  automatizacion: { nombre: string; clave: string } | null;
}

export interface CambioEtiqueta {
  id: number;
  etiqueta_anterior: string | null;
  etiqueta_nueva: string | null;
  fecha_envio: string;
}

export interface FichaReserva {
  reserva: ReservaCompleta;
  contacto: ContactoReserva | null;
  otras: ReservaFila[];
  ejecuciones: EjecucionReserva[];
  etiquetas: CambioEtiqueta[];
  avisosOrbe: PasoOrbe[];
  /** Partes que no se pudieron leer (la ficha se muestra igual). */
  avisos: string[];
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function esIdReserva(id: string): boolean {
  return UUID.test(id);
}

/** Todo lo de una reserva para su ficha. null si no existe. */
export async function leerFichaReserva(db: SupabaseClient, id: string): Promise<FichaReserva | null> {
  if (!esIdReserva(id)) return null;
  const { data, error } = await db.from('reservas_orbe').select('*').eq('id', id).maybeSingle();
  if (error) throw new Error(`No se pudo leer la reserva (${error.message}).`);
  if (!data) return null;
  const reserva = data as ReservaCompleta;
  const codigo = reserva.id_reserva_principal;
  const comillas = (s: string) => `"${s.replace(/["\\]/g, '')}"`;

  const otrasFiltro = reserva.contacto_id
    ? db.from('reservas_orbe').select(COLUMNAS_LISTA).eq('contacto_id', reserva.contacto_id)
    : reserva.email
      ? db.from('reservas_orbe').select(COLUMNAS_LISTA).eq('email', reserva.email)
      : null;

  const [contacto, otras, ejecuciones, etiquetas, avisosOrbe] = await Promise.all([
    reserva.contacto_id
      ? db
          .from('contactos')
          .select('id, nombre, apellidos, telefono, email, empresa, tipo, pais, idioma, foto_url, etiquetas, ultimo_contacto_at')
          .eq('id', reserva.contacto_id)
          .maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    otrasFiltro ? otrasFiltro.neq('id', reserva.id).order('check_in', { ascending: false }).limit(12) : Promise.resolve({ data: [], error: null }),
    db
      .from('automatizacion_ejecuciones')
      .select('id, estado, detalle, created_at, automatizacion:automatizaciones(nombre, clave)')
      .or(`datos->>reserva_id.eq.${comillas(reserva.id)},datos->>reserva_id.eq.${comillas(codigo)}`)
      .order('created_at', { ascending: true })
      .limit(50),
    db
      .from('logs_etiquetas_proactivas')
      .select('id, etiqueta_anterior, etiqueta_nueva, fecha_envio')
      .eq('id_reserva_principal', codigo)
      .order('fecha_envio', { ascending: true })
      .limit(50),
    db
      .from('logs_webhook_orbe')
      .select('created_at, estado, check_in, check_out, monto_total')
      .eq('id_reserva_principal', codigo)
      .order('created_at', { ascending: true })
      .limit(200),
  ]);

  const avisos: string[] = [];
  const revisar = (r: { error: { message: string } | null }, que: string) => {
    if (r.error) {
      console.error(`reservas: no se pudo leer ${que}`, r.error);
      avisos.push(que);
    }
  };
  revisar(contacto, 'el contacto');
  revisar(otras, 'las otras reservas');
  revisar(ejecuciones, 'las automatizaciones');
  revisar(etiquetas, 'las etiquetas de seguimiento');
  revisar(avisosOrbe, 'los avisos de Orbe');

  return {
    reserva,
    contacto: (contacto.data as ContactoReserva | null) ?? null,
    otras: (otras.data ?? []) as ReservaFila[],
    ejecuciones: ((ejecuciones.data ?? []) as unknown as (Omit<EjecucionReserva, 'automatizacion'> & { automatizacion: EjecucionReserva['automatizacion'] | EjecucionReserva['automatizacion'][] })[]).map(
      (e) => ({ ...e, automatizacion: Array.isArray(e.automatizacion) ? (e.automatizacion[0] ?? null) : e.automatizacion }),
    ),
    etiquetas: (etiquetas.data ?? []) as CambioEtiqueta[],
    avisosOrbe: historialOrbe((avisosOrbe.data ?? []) as Parameters<typeof historialOrbe>[0]),
    avisos,
  };
}

/** Hoy en Costa Rica ("AAAA-MM-DD"). */
export function hoyCR(): string {
  return claveDiaCR(new Date());
}
