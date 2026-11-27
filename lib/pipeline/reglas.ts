// Reglas del tablero de oportunidades, sin base de datos ni React: las usan la ruta
// que mueve tarjetas (servidor) y el tablero (cliente, para el cambio optimista), así
// los dos calculan lo mismo. Probadas en reglas.test.ts.

import type { EstadoOportunidad } from '@/lib/crm/tipos';
import type { EtapaTablero, FiltrosTablero, TarjetaOportunidad, TipoEtapa } from './tipos';

const DIA = 86_400_000;

/** El estado que toma una oportunidad al entrar a una etapa de ese tipo. */
export function estadoDeEtapa(tipo: TipoEtapa): EstadoOportunidad {
  return tipo === 'ganada' ? 'ganada' : tipo === 'perdida' ? 'perdida' : 'abierta';
}

/**
 * Posición (`orden`, número con decimales) para una tarjeta que queda entre otras dos
 * de la misma columna. Sin vecinas, va arriba de todo (`minimoColumna - 1`) para que
 * se vea aunque la columna tenga cientos de tarjetas.
 */
export function ordenEntre(anterior: number | null, siguiente: number | null, minimoColumna: number | null = null): number {
  if (anterior !== null && siguiente !== null) {
    if (anterior === siguiente) return anterior;
    return (anterior + siguiente) / 2;
  }
  if (anterior !== null) return anterior + 1;
  if (siguiente !== null) return siguiente - 1;
  return minimoColumna !== null ? minimoColumna - 1 : 0;
}

export interface EstadoActual {
  etapa_id: string;
  estado: EstadoOportunidad;
  motivo_perdida: string | null;
}

export interface CambiosMovimiento {
  etapa_id: string;
  orden: number;
  etapa_cambiada_at?: string;
  estado?: EstadoOportunidad;
  motivo_perdida?: string | null;
}

/**
 * Qué cambia en la oportunidad al soltarla en `destino`. Si solo se reordena dentro de
 * la misma etapa, cambia la posición y nada más (ni la fecha de la etapa ni el estado).
 * Al cambiar de etapa: la fecha de la etapa, el estado según el tipo de la etapa y el
 * motivo de pérdida (solo en etapas perdidas; al salir de una se borra).
 */
export function planMovimiento(
  actual: EstadoActual,
  destino: Pick<EtapaTablero, 'id' | 'tipo'>,
  orden: number,
  opciones: { motivoPerdida?: string | null; ahora?: Date } = {},
): { cambios: CambiosMovimiento; cambioEtapa: boolean } {
  if (actual.etapa_id === destino.id) {
    return { cambios: { etapa_id: destino.id, orden }, cambioEtapa: false };
  }
  const motivo = destino.tipo === 'perdida' ? (opciones.motivoPerdida ?? '').trim().slice(0, 500) || null : null;
  return {
    cambios: {
      etapa_id: destino.id,
      orden,
      etapa_cambiada_at: (opciones.ahora ?? new Date()).toISOString(),
      estado: estadoDeEtapa(destino.tipo),
      motivo_perdida: motivo,
    },
    cambioEtapa: true,
  };
}

/** Texto del historial del contacto: "Prospecto nuevo → Contactado". */
export function textoCambioEtapa(pipeline: string, de: string | null, a: string, motivo?: string | null): string {
  const base = de ? `${de} → ${a}` : `Entró a ${a}`;
  return `${base} (${pipeline})${motivo ? `. Motivo: ${motivo}` : ''}`;
}

/**
 * Avance de la etapa en el embudo, de 0 a 1, para la barrita de la tarjeta. Las
 * etapas abiertas se reparten antes del 100 %; las ganadas son el 100 %; las perdidas
 * no tienen barra (null).
 */
export function avanceEtapa(etapaId: string, etapas: EtapaTablero[]): number | null {
  const etapa = etapas.find((e) => e.id === etapaId);
  if (!etapa || etapa.tipo === 'perdida') return null;
  if (etapa.tipo === 'ganada') return 1;
  const abiertas = [...etapas].filter((e) => e.tipo === 'abierta').sort((a, b) => a.orden - b.orden);
  const i = abiertas.findIndex((e) => e.id === etapaId);
  return (i + 1) / (abiertas.length + 1);
}

/** Días completos desde que la oportunidad entró a su etapa. */
export function diasEnEtapa(desde: string, ahora: Date): number {
  const t = new Date(desde).getTime();
  if (!Number.isFinite(t)) return 0;
  return Math.max(0, Math.floor((ahora.getTime() - t) / DIA));
}

export function textoDias(n: number): string {
  if (n <= 0) return 'Hoy';
  return n === 1 ? '1 día' : `${new Intl.NumberFormat('es-CR').format(n)} días`;
}

/** Minúsculas y sin tildes, para buscar "cano negro" y encontrar "Caño Negro". */
export function normalizarBusqueda(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim();
}

function textoTarjeta(t: TarjetaOportunidad): string {
  const c = t.contacto;
  return normalizarBusqueda(
    [t.nombre, c?.nombre, c?.apellidos, c?.empresa, c?.email, c?.telefono, ...t.etiquetas].filter(Boolean).join(' '),
  );
}

export function coincideFiltros(t: TarjetaOportunidad, f: FiltrosTablero): boolean {
  if (f.responsable === 'sin' ? t.responsable_id !== null : f.responsable && t.responsable_id !== f.responsable) return false;
  if (f.estado === 'abiertas' && t.estado !== 'abierta') return false;
  if (f.estado === 'ganadas' && t.estado !== 'ganada') return false;
  if (f.estado === 'perdidas' && t.estado !== 'perdida') return false;
  const q = normalizarBusqueda(f.texto);
  if (q) {
    const texto = textoTarjeta(t);
    if (!q.split(/\s+/).every((palabra) => texto.includes(palabra))) return false;
  }
  return true;
}

export function hayFiltros(f: FiltrosTablero): boolean {
  return Boolean(f.texto.trim() || f.responsable || f.estado !== 'todas');
}

/** Las tarjetas de cada etapa, en el orden del tablero. Toda etapa tiene su lista (aunque vacía). */
export function agruparPorEtapa(etapas: EtapaTablero[], tarjetas: TarjetaOportunidad[]): Map<string, TarjetaOportunidad[]> {
  const mapa = new Map<string, TarjetaOportunidad[]>(etapas.map((e) => [e.id, []]));
  for (const t of tarjetas) mapa.get(t.etapa_id)?.push(t);
  for (const lista of mapa.values()) lista.sort((a, b) => a.orden - b.orden || a.created_at.localeCompare(b.created_at));
  return mapa;
}

/** Suma de valores por moneda, la de más peso primero. Sin valores, lista vacía. */
export function totalesPorMoneda(tarjetas: Pick<TarjetaOportunidad, 'valor' | 'moneda'>[]): { moneda: string; total: number }[] {
  const suma = new Map<string, number>();
  for (const t of tarjetas) {
    if (t.valor === null || t.valor === undefined || !Number.isFinite(t.valor)) continue;
    suma.set(t.moneda || 'USD', (suma.get(t.moneda || 'USD') ?? 0) + t.valor);
  }
  return [...suma.entries()].map(([moneda, total]) => ({ moneda, total })).filter((x) => x.total !== 0).sort((a, b) => b.total - a.total);
}

/**
 * Dónde cae una tarjeta soltada en una columna: el índice de la primera tarjeta cuyo
 * centro queda por debajo del puntero. `centros` son las coordenadas Y de los centros
 * de las tarjetas visibles, de arriba abajo.
 */
export function indiceInsercion(centros: number[], y: number): number {
  const i = centros.findIndex((c) => y < c);
  return i < 0 ? centros.length : i;
}

/**
 * Vecinas de la posición `indice` en una columna, sin contar la tarjeta que se mueve
 * (si ya estaba en esa columna). Devuelve las ids que espera la ruta de mover.
 */
export function vecinasEn(columna: Pick<TarjetaOportunidad, 'id' | 'orden'>[], indice: number, idMovida: string) {
  const sin = columna.filter((t) => t.id !== idMovida);
  const idxOriginal = columna.findIndex((t) => t.id === idMovida);
  // Si la tarjeta estaba arriba del punto de inserción, al sacarla todo sube una posición.
  const i = idxOriginal >= 0 && idxOriginal < indice ? indice - 1 : indice;
  const anterior = i > 0 ? sin[i - 1] : null;
  const siguiente = i < sin.length ? sin[i] : null;
  return { anterior, siguiente, sinCambio: idxOriginal >= 0 && idxOriginal === i };
}
