// Tintes de las columnas del tablero a partir del color pastel de cada etapa
// (pipeline_etapas.color). Como en el Pipeline de EcoViva (estilo Bond): la columna
// lleva el pastel muy suave, el borde un poco más marcado y el título el mismo tono
// llevado casi a tinta, para que se lea bien sobre el fondo.

const TINTA = '#141613';
const POR_DEFECTO = '#F0F1EC';

/** Colores pastel para elegir en los ajustes del pipeline. */
export const PALETA_ETAPAS: { color: string; nombre: string }[] = [
  { color: '#E7F0F6', nombre: 'Cielo' },
  { color: '#E8EEFC', nombre: 'Azul' },
  { color: '#EEF8D6', nombre: 'Lima' },
  { color: '#E3F4EF', nombre: 'Menta' },
  { color: '#FDF1DC', nombre: 'Ámbar' },
  { color: '#FFF6CC', nombre: 'Amarillo' },
  { color: '#FCEAE2', nombre: 'Coral' },
  { color: '#FDE8EF', nombre: 'Rosa' },
  { color: '#F3E8FD', nombre: 'Lila' },
  { color: '#F0F1EC', nombre: 'Gris' },
];

export function colorValido(c: string | null | undefined): c is string {
  return typeof c === 'string' && /^#[0-9a-fA-F]{6}$/.test(c);
}

function rgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function hex([r, g, b]: [number, number, number]): string {
  return `#${[r, g, b].map((x) => Math.round(Math.min(255, Math.max(0, x))).toString(16).padStart(2, '0')).join('')}`.toUpperCase();
}

/** Mezcla `a` con `b`: peso 0 = `a`, peso 1 = `b`. */
export function mezclar(a: string, b: string, peso: number): string {
  const x = rgb(a);
  const y = rgb(b);
  return hex([x[0] + (y[0] - x[0]) * peso, x[1] + (y[1] - x[1]) * peso, x[2] + (y[2] - x[2]) * peso]);
}

/** Satura un pastel: lo aleja del gris para que el título tenga color y no se vea sucio. */
function saturar(hexColor: string, factor: number): string {
  const [r, g, b] = rgb(hexColor);
  const media = (r + g + b) / 3;
  return hex([media + (r - media) * factor, media + (g - media) * factor, media + (b - media) * factor]);
}

export interface TinteEtapa {
  /** Fondo de la columna. */
  fondo: string;
  /** Borde punteado de la columna. */
  borde: string;
  /** Título de la columna y texto sobre `chip`. */
  texto: string;
  /** Chips de la columna (iniciales, conteo en el teléfono). */
  chip: string;
}

export function tinteEtapa(color: string | null | undefined): TinteEtapa {
  const base = colorValido(color) ? color : POR_DEFECTO;
  return {
    fondo: mezclar(base, '#FFFFFF', 0.25),
    borde: mezclar(saturar(base, 2.2), TINTA, 0.08),
    texto: mezclar(saturar(base, 6), TINTA, 0.62),
    chip: base,
  };
}
