// Fechas y horas de Costa Rica para publicaciones y calendario. Funciones puras (sin
// servidor ni Date.now() escondido) para poder probarlas: la persona elige "jueves 20,
// 9:30 a. m." en hora de Costa Rica y a Zernio le llega el instante en UTC.
//
// Costa Rica no tiene horario de verano (UTC−6 todo el año), pero el desfase se calcula
// con Intl para no depender de eso.

export const TZ_CR = 'America/Costa_Rica';

const RE_FECHA = /^(\d{4})-(\d{2})-(\d{2})$/;
const RE_HORA = /^([01]\d|2[0-3]):([0-5]\d)$/;

const partesCr = new Intl.DateTimeFormat('en-US', {
  timeZone: TZ_CR,
  hourCycle: 'h23',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
});

function partes(d: Date): Record<string, number> {
  const r: Record<string, number> = {};
  for (const p of partesCr.formatToParts(d)) if (p.type !== 'literal') r[p.type] = Number(p.value);
  return r;
}

/** Minutos que Costa Rica está corrida respecto de UTC en ese instante (−360). */
export function desfaseCrMin(d: Date): number {
  const p = partes(d);
  const comoUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return Math.round((comoUtc - Math.floor(d.getTime() / 1000) * 1000) / 60_000);
}

export function fechaValida(fecha: string): boolean {
  const m = RE_FECHA.exec(fecha);
  if (!m) return false;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return d.getUTCFullYear() === Number(m[1]) && d.getUTCMonth() === Number(m[2]) - 1 && d.getUTCDate() === Number(m[3]);
}

export function horaValida(hora: string): boolean {
  return RE_HORA.test(hora);
}

/** "2026-11-20" + "09:30" (hora de Costa Rica) → "2026-11-20T15:30:00.000Z". */
export function crAUtc(fecha: string, hora: string): string {
  if (!fechaValida(fecha)) throw new Error(`Fecha inválida: ${fecha}`);
  if (!horaValida(hora)) throw new Error(`Hora inválida: ${hora}`);
  const [y, m, d] = fecha.split('-').map(Number);
  const [h, mi] = hora.split(':').map(Number);
  const supuesto = Date.UTC(y, m - 1, d, h, mi);
  const desfase = desfaseCrMin(new Date(supuesto));
  return new Date(supuesto - desfase * 60_000).toISOString();
}

/** Instante → fecha y hora de pared en Costa Rica ({ fecha: "2026-11-20", hora: "09:30" }). */
export function utcACr(iso: string | Date): { fecha: string; hora: string } {
  const p = partes(typeof iso === 'string' ? new Date(iso) : iso);
  const dos = (n: number) => String(n).padStart(2, '0');
  return { fecha: `${p.year}-${dos(p.month)}-${dos(p.day)}`, hora: `${dos(p.hour)}:${dos(p.minute)}` };
}

/** Día de Costa Rica de un instante ("2026-11-20"). */
export function diaCr(iso: string | Date): string {
  return utcACr(iso).fecha;
}

export function hoyCr(ahora: Date = new Date()): string {
  return diaCr(ahora);
}

/** Suma días a una fecha "AAAA-MM-DD" (sin zona: aritmética de calendario). */
export function sumarDias(fecha: string, n: number): string {
  const [y, m, d] = fecha.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

/** 0 = lunes … 6 = domingo. */
export function diaSemana(fecha: string): number {
  const [y, m, d] = fecha.split('-').map(Number);
  return (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7;
}

/** Lunes de la semana de esa fecha. */
export function inicioSemana(fecha: string): string {
  return sumarDias(fecha, -diaSemana(fecha));
}

/** Los 7 días (lunes a domingo) de la semana de esa fecha. */
export function diasDeSemana(fecha: string): string[] {
  const lunes = inicioSemana(fecha);
  return Array.from({ length: 7 }, (_, i) => sumarDias(lunes, i));
}

/** Primer día del mes ("2026-11-01"). */
export function inicioMes(fecha: string): string {
  return `${fecha.slice(0, 7)}-01`;
}

/** Suma meses al primer día del mes de esa fecha. */
export function sumarMeses(fecha: string, n: number): string {
  const [y, m] = fecha.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 10);
}

/** Cuadrícula del mes para el calendario: semanas completas de lunes a domingo (35 o 42 días). */
export function cuadriculaMes(fecha: string): string[] {
  const primero = inicioMes(fecha);
  const desde = inicioSemana(primero);
  const siguiente = sumarMeses(primero, 1);
  const dias: string[] = [];
  for (let d = desde; dias.length < 42; d = sumarDias(d, 1)) {
    if (d >= siguiente && dias.length % 7 === 0) break;
    dias.push(d);
  }
  return dias;
}

/**
 * Arrastrar en el calendario: misma hora de Costa Rica, otro día. Con `hora` se cambia
 * también la hora (vista de semana por franja).
 */
export function moverADia(isoOriginal: string, nuevaFecha: string, hora?: string): string {
  const actual = utcACr(isoOriginal);
  return crAUtc(nuevaFecha, hora ?? actual.hora);
}

/** Margen mínimo para programar: Zernio publica al instante lo que llega con hora pasada. */
export const MARGEN_PROGRAMAR_MIN = 5;

/**
 * Por qué no se puede programar a esa hora (o null si está bien): no en el pasado ni en
 * los próximos minutos, y no a más de un año.
 */
export function problemaProgramacion(iso: string, ahora: Date = new Date()): string | null {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return 'La fecha de publicación no es válida.';
  if (t < ahora.getTime() + MARGEN_PROGRAMAR_MIN * 60_000) {
    return `Elegí una hora al menos ${MARGEN_PROGRAMAR_MIN} minutos en el futuro (hora de Costa Rica). Para que salga ya, usá "Publicar ahora".`;
  }
  if (t > ahora.getTime() + 366 * 86_400_000) return 'Se puede programar hasta con un año de anticipación.';
  return null;
}
