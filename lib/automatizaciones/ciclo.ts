// Ciclo de vida de una reserva de Orbe: en qué etapa está cada día (faltan 3 días, mañana,
// hoy, ya salió). Lógica pura, sin base de datos: la usan la revisión diaria
// (lib/automatizaciones/reservas.ts) y sus pruebas.
//
// Antes esto disparaba los webhooks entrantes de GHL; ahora dispara las automatizaciones
// propias (checkin_3_dias, checkin_manana, checkin_hoy, checkout).

const TZ = 'America/Costa_Rica';

export const ETIQUETA_ACTIVA = '🏨 reserva activa';
export const ETIQUETA_3DIAS = '⏳ check-in: 3 días';
export const ETIQUETA_MANANA = '🔔 check-in: mañana';
export const ETIQUETA_HOY = '✅ check-in: hoy';
export const ETIQUETA_CHECKOUT = '⭐ check-out: realizado';
export const ETIQUETA_CONFIRMADA = 'Confirmada ✅';
export const ETIQUETA_CANCELADA = 'Cancelado ❌';

/** Etiquetas del ciclo: un contacto lleva solo una a la vez (la de su reserva más próxima). */
export const ETIQUETAS_CICLO = [ETIQUETA_3DIAS, ETIQUETA_MANANA, ETIQUETA_HOY, ETIQUETA_CHECKOUT] as const;

export type EtapaReserva = (typeof ETIQUETAS_CICLO)[number];

/** Automatización que corresponde a cada etapa. */
export const CLAVE_POR_ETAPA: Record<EtapaReserva, string> = {
  [ETIQUETA_3DIAS]: 'checkin_3_dias',
  [ETIQUETA_MANANA]: 'checkin_manana',
  [ETIQUETA_HOY]: 'checkin_hoy',
  [ETIQUETA_CHECKOUT]: 'checkout',
};

/**
 * Estados de Orbe (OTA HotelResNotif): Book (nueva), Commit (confirmada), Modify (cambiada) y
 * Cancel. Las tres primeras son reservas vivas. El cron de n8n solo miraba Commit y se perdía
 * las Book y Modify, que hoy son la mayoría.
 */
export function reservaActiva(estado: string | null | undefined): boolean {
  const e = String(estado ?? '').trim().toLowerCase();
  return e === 'book' || e === 'commit' || e === 'modify';
}

export function reservaCancelada(estado: string | null | undefined): boolean {
  return String(estado ?? '').trim().toLowerCase() === 'cancel';
}

export type AccionReserva = 'crear' | 'actualizar' | 'cancelar' | 'sin_accion';

/**
 * Qué significa una notificación de Orbe comparada con lo que ya teníamos de la reserva
 * (`estadoPrevio` null = no existía): nueva, cambio, cancelación o nada.
 */
export function decidirAccion(estadoPrevio: string | null, estadoNuevo: string): AccionReserva {
  if (reservaCancelada(estadoNuevo)) return estadoPrevio !== null && reservaCancelada(estadoPrevio) ? 'sin_accion' : 'cancelar';
  if (reservaActiva(estadoNuevo)) return estadoPrevio === null || !reservaActiva(estadoPrevio) ? 'crear' : 'actualizar';
  return 'sin_accion';
}

/** YYYY-MM-DD + n días. */
export function sumarDias(ymd: string, n: number): string {
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + n);
  return dt.toISOString().slice(0, 10);
}

/** Fecha (YYYY-MM-DD) en Costa Rica de un timestamptz o de un instante. */
export function fechaCR(valor: string | Date): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(
    typeof valor === 'string' ? new Date(valor) : valor,
  );
}

/** Hoy (YYYY-MM-DD) en Costa Rica. */
export function hoyCR(ahora = new Date()): string {
  return fechaCR(ahora);
}

/**
 * La etapa de la reserva hoy, o null si hoy no le toca nada. Igual que el Flujo 2 de n8n:
 * check-in en 3 días, mañana u hoy; check-out ayer.
 */
export function calcularEtapa(checkIn: string | null, checkOut: string | null, hoy: string): EtapaReserva | null {
  const ci = checkIn ? fechaCR(checkIn) : '';
  const co = checkOut ? fechaCR(checkOut) : '';
  if (ci && ci === sumarDias(hoy, 3)) return ETIQUETA_3DIAS;
  if (ci && ci === sumarDias(hoy, 1)) return ETIQUETA_MANANA;
  if (ci && ci === hoy) return ETIQUETA_HOY;
  if (co && co === sumarDias(hoy, -1)) return ETIQUETA_CHECKOUT;
  return null;
}

/** Noches entre check-in y check-out (0 si falta alguna fecha). */
export function noches(checkIn: string | null, checkOut: string | null): number {
  if (!checkIn || !checkOut) return 0;
  const a = Date.parse(`${fechaCR(checkIn)}T00:00:00Z`);
  const b = Date.parse(`${fechaCR(checkOut)}T00:00:00Z`);
  return Math.max(0, Math.round((b - a) / 86_400_000));
}
