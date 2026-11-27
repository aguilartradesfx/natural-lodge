// Lógica pura de las reservas de Orbe (tabla reservas_orbe): fechas en hora de Costa Rica,
// en qué momento de la estadía está cada una, canal de venta, textos y agrupaciones.
// Sin dependencias del servidor: la usan las consultas (lib/reservas/consultas.ts) y las
// pantallas (components/reservas, components/inicio). Las reglas de "prueba" y de canal
// son las mismas de la función SQL reservas_resumen (migración 20261111100000).

export const TZ = 'America/Costa_Rica';

/** Lo mínimo de una fila de reservas_orbe que usa esta lógica. */
export interface ReservaBase {
  id: string;
  id_reserva_principal: string;
  id_reserva_secundario?: string | null;
  estado: string | null;
  nombre: string | null;
  apellido: string | null;
  email: string | null;
  telefono?: string | null;
  check_in: string | null;
  check_out: string | null;
  adultos: number | null;
  ninos: number | null;
  tipo_habitacion: string | null;
  cantidad_habitaciones: number | null;
  monto_total: number | string | null;
  moneda: string | null;
  tipo_canal_venta: string | null;
  agente_origen: string | null;
}

// ── Fechas (claves "AAAA-MM-DD" en hora de Costa Rica) ─────────────────────────

const fmtClave = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' });

/** "2026-11-11" para un instante, en hora de Costa Rica. */
export function claveDiaCR(fecha: string | Date): string {
  return fmtClave.format(typeof fecha === 'string' ? new Date(fecha) : fecha);
}

/** Suma (o resta) días a una clave "AAAA-MM-DD". */
export function sumarDias(clave: string, n: number): string {
  const [y, m, d] = clave.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return t.toISOString().slice(0, 10);
}

/** Días de `a` a `b` (claves "AAAA-MM-DD"); negativo si `b` es antes. */
export function diasEntre(a: string, b: string): number {
  const [y1, m1, d1] = a.split('-').map(Number);
  const [y2, m2, d2] = b.split('-').map(Number);
  return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86_400_000);
}

/** Medianoche de un día de Costa Rica como ISO (Costa Rica es UTC−6 todo el año). */
export function inicioDiaCR(clave: string): string {
  return `${clave}T00:00:00-06:00`;
}

// ── Prueba, canal, estado de Orbe ─────────────────────────────────────────────

/** Reservas de prueba de Bralto u Orbe: no cuentan en los indicadores. */
export function esPrueba(r: Pick<ReservaBase, 'agente_origen' | 'id_reserva_principal'>): boolean {
  return /(test|mock|demo)/i.test(r.agente_origen ?? '') || /^(test|mock|demo)-/i.test(r.id_reserva_principal ?? '');
}

export function esCancelada(r: Pick<ReservaBase, 'estado'>): boolean {
  return (r.estado ?? '') === 'Cancel';
}

export type CanalReserva = 'booking' | 'expedia' | 'web' | 'gds' | 'ota' | 'otro';

export const CANAL_RESERVA: Record<CanalReserva, { label: string; color: string }> = {
  web: { label: 'Directa (web)', color: '#123A2A' },
  booking: { label: 'Booking.com', color: '#3A8A2E' },
  expedia: { label: 'Expedia', color: '#8BC852' },
  gds: { label: 'GDS', color: '#C6F36B' },
  ota: { label: 'Otra OTA', color: '#D5D7CE' },
  otro: { label: 'Otro', color: '#E6E7E0' },
};

/**
 * De dónde vino la reserva. Booking.com y Expedia se reconocen por el correo de relevo que
 * ponen en el huésped; el resto, por el tipo de canal de Orbe (código OpenTravel: 7 = Internet,
 * el motor de reservas del sitio; 1 = GDS; 2 = otro sistema de distribución).
 */
export function canalReserva(r: Pick<ReservaBase, 'email' | 'tipo_canal_venta'>): CanalReserva {
  const email = (r.email ?? '').toLowerCase();
  if (email.endsWith('@guest.booking.com')) return 'booking';
  if (email.endsWith('expediapartnercentral.com')) return 'expedia';
  if (r.tipo_canal_venta === '7') return 'web';
  if (r.tipo_canal_venta === '1') return 'gds';
  if (r.tipo_canal_venta === '2') return 'ota';
  return 'otro';
}

export type TonoReserva = 'lima' | 'ambar' | 'rojo' | 'tinta' | 'gris' | 'cielo';

/** Estado que manda Orbe (resStatus de OpenTravel), en palabras del lodge. */
export function estadoOrbe(estado: string | null): { label: string; tono: TonoReserva } {
  switch (estado) {
    case 'Book':
      return { label: 'Reservada', tono: 'cielo' };
    case 'Commit':
      return { label: 'Confirmada', tono: 'lima' };
    case 'Modify':
      return { label: 'Modificada', tono: 'ambar' };
    case 'Cancel':
      return { label: 'Cancelada', tono: 'rojo' };
    default:
      return { label: estado || 'Sin estado', tono: 'gris' };
  }
}

// ── Momento de la estadía ─────────────────────────────────────────────────────

export type EstadoEstadia = 'cancelada' | 'sin_fechas' | 'proxima' | 'llega_hoy' | 'en_casa' | 'se_va_hoy' | 'pasada';

/**
 * Dónde está la reserva respecto de `hoy` (clave de Costa Rica):
 * llega hoy → en casa (duerme acá y no se va hoy) → se va hoy → pasada. Un día de uso
 * (entra y sale el mismo día) cuenta como "llega hoy".
 */
export function estadoEstadia(r: Pick<ReservaBase, 'estado' | 'check_in' | 'check_out'>, hoy: string): EstadoEstadia {
  if (esCancelada(r)) return 'cancelada';
  if (!r.check_in || !r.check_out) return 'sin_fechas';
  const entra = claveDiaCR(r.check_in);
  const sale = claveDiaCR(r.check_out);
  if (entra > hoy) return 'proxima';
  if (entra === hoy) return 'llega_hoy';
  if (sale === hoy) return 'se_va_hoy';
  if (sale > hoy) return 'en_casa';
  return 'pasada';
}

/** Duerme en el lodge la noche de `hoy` (llegó antes o llega hoy, y se va después). */
export function duermeHoy(r: Pick<ReservaBase, 'estado' | 'check_in' | 'check_out'>, hoy: string): boolean {
  const e = estadoEstadia(r, hoy);
  if (e === 'en_casa') return true;
  if (e === 'llega_hoy') return !!r.check_out && claveDiaCR(r.check_out) > hoy;
  return false;
}

export const TONO_ESTADIA: Record<EstadoEstadia, TonoReserva> = {
  llega_hoy: 'lima',
  en_casa: 'tinta',
  se_va_hoy: 'ambar',
  proxima: 'cielo',
  pasada: 'gris',
  cancelada: 'rojo',
  sin_fechas: 'gris',
};

/** Noches de la estadía (por fecha de Costa Rica); 0 si faltan fechas. */
export function noches(r: Pick<ReservaBase, 'check_in' | 'check_out'>): number {
  if (!r.check_in || !r.check_out) return 0;
  return Math.max(0, diasEntre(claveDiaCR(r.check_in), claveDiaCR(r.check_out)));
}

function lapso(dias: number): string {
  if (dias <= 13) return `${dias} días`;
  if (dias <= 60) {
    const s = Math.floor(dias / 7);
    return `${s} semanas`;
  }
  const m = Math.round(dias / 30);
  return m === 1 ? '1 mes' : `${m} meses`;
}

/** "Llega mañana", "Llega en 5 días", "En casa · se va mañana", "Se fue hace 3 días"… */
export function textoEstadia(r: Pick<ReservaBase, 'estado' | 'check_in' | 'check_out'>, hoy: string): string {
  const e = estadoEstadia(r, hoy);
  switch (e) {
    case 'cancelada':
      return 'Cancelada';
    case 'sin_fechas':
      return 'Sin fechas';
    case 'llega_hoy':
      return 'Llega hoy';
    case 'se_va_hoy':
      return 'Se va hoy';
    case 'proxima': {
      const d = diasEntre(hoy, claveDiaCR(r.check_in!));
      return d === 1 ? 'Llega mañana' : `Llega en ${lapso(d)}`;
    }
    case 'en_casa': {
      const d = diasEntre(hoy, claveDiaCR(r.check_out!));
      return d === 1 ? 'En casa · se va mañana' : `En casa · se va en ${lapso(d)}`;
    }
    case 'pasada': {
      const d = diasEntre(claveDiaCR(r.check_out!), hoy);
      return d === 1 ? 'Se fue ayer' : `Se fue hace ${lapso(d)}`;
    }
  }
}

// ── Textos ────────────────────────────────────────────────────────────────────

function capitalizar(palabra: string): string {
  return palabra
    .split('-')
    .map((p) => (p ? p.charAt(0).toLocaleUpperCase('es') + p.slice(1).toLocaleLowerCase('es') : p))
    .join('-');
}

/**
 * Nombre del huésped para mostrar. Orbe y las OTAs mandan muchos nombres en MAYÚSCULAS
 * ("FRANKY VERLINDEN"): esas palabras se pasan a "Franky Verlinden"; las que ya traen
 * minúsculas ("McDonald") se respetan.
 */
export function nombreHuesped(r: Pick<ReservaBase, 'nombre' | 'apellido' | 'email' | 'id_reserva_principal'>): string {
  const crudo = [r.nombre, r.apellido]
    .map((x) => (x ?? '').trim())
    .filter(Boolean)
    .join(' ')
    .replace(/\s+/g, ' ');
  if (!crudo) return r.email || r.id_reserva_principal || 'Sin nombre';
  return crudo
    .split(' ')
    .map((w) => {
      const mayus = (w.match(/\p{Lu}/gu) ?? []).length;
      const minusAscii = /[a-z]/.test(w);
      return mayus >= 2 && !minusAscii ? capitalizar(w) : w;
    })
    .join(' ');
}

/** Iniciales del huésped (dos letras). */
export function inicialesHuesped(r: Pick<ReservaBase, 'nombre' | 'apellido' | 'email' | 'id_reserva_principal'>): string {
  const a = (r.nombre ?? '').trim().charAt(0);
  const b = (r.apellido ?? '').trim().charAt(0);
  const s = (a + b).toUpperCase();
  return s || (r.email ?? r.id_reserva_principal ?? '?').charAt(0).toUpperCase();
}

const HABITACIONES: Record<string, string> = {
  STAN: 'Estándar',
  SUP: 'Superior',
  SUP_DOUBLE: 'Superior doble',
};

/** Tipo de habitación en palabras cuando se conoce el código de Orbe; si no, el código. */
export function etiquetaHabitacion(codigo: string | null | undefined): string {
  const c = (codigo ?? '').trim();
  if (!c) return 'Sin habitación';
  return HABITACIONES[c.toUpperCase()] ?? c;
}

/** "Estándar", "Superior × 2". */
export function habitacionTexto(r: Pick<ReservaBase, 'tipo_habitacion' | 'cantidad_habitaciones'>): string {
  const n = r.cantidad_habitaciones ?? 1;
  return `${etiquetaHabitacion(r.tipo_habitacion)}${n > 1 ? ` × ${n}` : ''}`;
}

/** "2 adultos", "2 adultos · 1 niño". */
export function personasTexto(adultos: number | null | undefined, ninos: number | null | undefined): string {
  const a = adultos ?? 0;
  const n = ninos ?? 0;
  const partes: string[] = [];
  if (a) partes.push(`${a} ${a === 1 ? 'adulto' : 'adultos'}`);
  if (n) partes.push(`${n} ${n === 1 ? 'niño' : 'niños'}`);
  return partes.join(' · ') || 'Sin datos de huéspedes';
}

export function personas(r: Pick<ReservaBase, 'adultos' | 'ninos'>): number {
  return (r.adultos ?? 0) + (r.ninos ?? 0);
}

/** Monto como número (numeric puede llegar como texto). */
export function monto(r: Pick<ReservaBase, 'monto_total'>): number | null {
  if (r.monto_total === null || r.monto_total === undefined || r.monto_total === '') return null;
  const n = Number(r.monto_total);
  return Number.isFinite(n) ? n : null;
}

// ── Agrupaciones ──────────────────────────────────────────────────────────────

const fmtMes = new Intl.DateTimeFormat('es-CR', { timeZone: TZ, month: 'long', year: 'numeric' });

/** "Noviembre 2026" para una clave "2026-11". */
export function etiquetaMes(claveMes: string): string {
  const [y, m] = claveMes.split('-').map(Number);
  // Mediodía UTC del día 15: cae en el mismo mes en cualquier zona.
  const t = fmtMes.format(new Date(Date.UTC(y, m - 1, 15, 12)));
  const limpio = t.replace(/ de (\d{4})$/, ' $1');
  return limpio.charAt(0).toUpperCase() + limpio.slice(1);
}

export interface GrupoMes<T> {
  clave: string;
  etiqueta: string;
  filas: T[];
}

/**
 * Agrupa por mes (de Costa Rica) de la fecha que devuelve `fecha`, respetando el orden en que
 * vienen las filas. Las que no tienen fecha van al final, en "Sin fecha".
 */
export function agruparPorMes<T>(filas: T[], fecha: (f: T) => string | null | undefined): GrupoMes<T>[] {
  const grupos: GrupoMes<T>[] = [];
  const porClave = new Map<string, GrupoMes<T>>();
  const sinFecha: T[] = [];
  for (const f of filas) {
    const iso = fecha(f);
    if (!iso) {
      sinFecha.push(f);
      continue;
    }
    const clave = claveDiaCR(iso).slice(0, 7);
    let g = porClave.get(clave);
    if (!g) {
      g = { clave, etiqueta: etiquetaMes(clave), filas: [] };
      porClave.set(clave, g);
      grupos.push(g);
    }
    g.filas.push(f);
  }
  if (sinFecha.length) grupos.push({ clave: 'sin-fecha', etiqueta: 'Sin fecha', filas: sinFecha });
  return grupos;
}

// ── Búsqueda ──────────────────────────────────────────────────────────────────

const COLUMNAS_BUSQUEDA = ['nombre', 'apellido', 'email', 'telefono', 'id_reserva_principal', 'id_reserva_secundario'];

/**
 * Filtro `or` de PostgREST para buscar por nombre, correo, teléfono o código. Quita los
 * caracteres que rompen la sintaxis del filtro; con dos palabras o más también prueba
 * nombre + apellido ("franky verlinden"). null si no queda nada que buscar.
 */
export function filtroBusqueda(q: string): string | null {
  const limpio = q
    .replace(/[,()*%\\"':]/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
  if (limpio.length < 2) return null;
  const v = (s: string) => `"*${s}*"`;
  const partes = COLUMNAS_BUSQUEDA.map((c) => `${c}.ilike.${v(limpio)}`);
  const palabras = limpio.split(' ');
  if (palabras.length >= 2) {
    partes.push(`and(nombre.ilike.${v(palabras[0])},apellido.ilike.${v(palabras.slice(1).join(' '))})`);
  }
  return partes.join(',');
}

// ── Historial de avisos de Orbe ───────────────────────────────────────────────

export interface AvisoOrbe {
  created_at: string;
  estado: string | null;
  check_in: string | null;
  check_out: string | null;
  monto_total: number | string | null;
}

export interface PasoOrbe extends AvisoOrbe {
  /** Cuántos avisos idénticos seguidos representa (Orbe a veces reenvía el mismo). */
  repeticiones: number;
}

/**
 * Los avisos (webhooks) que mandó Orbe para una reserva, en orden, juntando los repetidos
 * seguidos (mismo estado, fechas y monto). Así la línea de tiempo muestra los cambios reales.
 */
export function historialOrbe(avisos: AvisoOrbe[]): PasoOrbe[] {
  const orden = [...avisos].sort((a, b) => a.created_at.localeCompare(b.created_at));
  const pasos: PasoOrbe[] = [];
  const firma = (a: AvisoOrbe) =>
    [a.estado ?? '', a.check_in ? claveDiaCR(a.check_in) : '', a.check_out ? claveDiaCR(a.check_out) : '', a.monto_total === null ? '' : Number(a.monto_total)].join('|');
  for (const a of orden) {
    const ultimo = pasos[pasos.length - 1];
    if (ultimo && firma(ultimo) === firma(a)) {
      ultimo.repeticiones += 1;
      continue;
    }
    pasos.push({ ...a, repeticiones: 1 });
  }
  return pasos;
}
