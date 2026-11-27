// Cálculos puros del resumen del día (Inicio): sumas por ventana, variaciones y la línea
// en gris debajo del saludo. Sin dependencias del servidor.

const numero = new Intl.NumberFormat('es-CR');

export interface PuntoDia {
  dia: string;
  n: number;
}

export function suma(valores: number[]): number {
  return valores.reduce((a, n) => a + n, 0);
}

/** "1 llega", "2 llegan" con el número formateado. */
export function plural(n: number, uno: string, varios: string): string {
  return `${numero.format(n)} ${n === 1 ? uno : varios}`;
}

/**
 * Variación porcentual redondeada de `previo` a `actual`. null si no hay con qué comparar
 * (el periodo anterior fue 0): un "+∞ %" no le dice nada a nadie.
 */
export function deltaPorcentual(actual: number, previo: number | null | undefined): number | null {
  if (previo === null || previo === undefined || !Number.isFinite(previo) || previo <= 0) return null;
  return Math.round(((actual - previo) / previo) * 100);
}

/**
 * Últimos `dias` de una serie diaria (el último punto es hoy) y los `dias` anteriores.
 * `previos` es null si la serie no alcanza para comparar.
 */
export function ventanas(serie: PuntoDia[], dias = 7): { actuales: number; previos: number | null } {
  const v = serie.map((p) => p.n);
  const actuales = suma(v.slice(-dias));
  const previos = v.length >= dias * 2 ? suma(v.slice(-dias * 2, -dias)) : null;
  return { actuales, previos };
}

export interface DatosDelDia {
  llegan: number;
  seVan: number;
  personasEnCasa: number;
  esperan: number;
  vencidas: number;
}

/**
 * La línea en gris debajo del saludo: lo que importa hoy, solo con datos reales y como
 * mucho tres cosas ("2 llegan hoy · 1 se va · 5 esperan respuesta"). Corta: va en letra de 40 px.
 */
export function bajadaDelDia(d: DatosDelDia): string {
  const partes: string[] = [];
  if (d.llegan) partes.push(`${plural(d.llegan, 'llega', 'llegan')} hoy`);
  if (d.seVan) partes.push(plural(d.seVan, 'se va', 'se van'));
  if (!d.llegan && !d.seVan && d.personasEnCasa) partes.push(`${plural(d.personasEnCasa, 'huésped', 'huéspedes')} en casa`);
  if (d.esperan) partes.push(plural(d.esperan, 'espera respuesta', 'esperan respuesta'));
  if (d.vencidas) partes.push(plural(d.vencidas, 'tarea vencida', 'tareas vencidas'));
  const tres = partes.slice(0, 3);
  return tres.length ? `${tres.join(' · ')}.` : 'Todo tranquilo en el lodge.';
}
