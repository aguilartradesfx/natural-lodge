// Horas hábiles en Costa Rica (UTC-6 todo el año, sin horario de verano). Lógica pura: la usa
// "Lead sin respuesta" para no contar la noche como tiempo de espera.

const DESFASE_CR_MS = -6 * 3_600_000;

export interface Horario {
  /** Hora en que empieza el horario (0–23), en Costa Rica. */
  inicio: number;
  /** Hora en que termina (1–24), en Costa Rica. */
  fin: number;
}

/** Horas hábiles (con decimales) entre dos instantes. */
export function horasHabilesEntre(desde: Date, hasta: Date, h: Horario): number {
  const inicio = Math.max(0, Math.min(23, Math.floor(h.inicio)));
  const fin = Math.max(inicio + 1, Math.min(24, Math.floor(h.fin)));
  if (hasta <= desde) return 0;
  // Trabajamos en "hora local CR expresada como UTC" para cortar por días sin zonas.
  const a = desde.getTime() + DESFASE_CR_MS;
  const b = hasta.getTime() + DESFASE_CR_MS;
  let total = 0;
  const DIA = 86_400_000;
  let dia = Math.floor(a / DIA) * DIA;
  while (dia < b) {
    const abre = dia + inicio * 3_600_000;
    const cierra = dia + fin * 3_600_000;
    const ini = Math.max(abre, a);
    const fi = Math.min(cierra, b);
    if (fi > ini) total += fi - ini;
    dia += DIA;
  }
  return total / 3_600_000;
}
