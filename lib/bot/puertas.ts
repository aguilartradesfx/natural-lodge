// Las puertas: ¿le toca al bot contestar este mensaje? Lógica pura, en este orden:
//
//   1. Interruptor general apagado (nlcn_bot_state.is_enabled)        → no contesta nadie.
//   2. Canal apagado en el ajuste bot_canales (todos apagados de fábrica).
//   3. El contacto tiene la etiqueta "bot desactivado" o "stop bot".
//   4. El equipo pausó al bot con esta persona (contactos.bot_pausado_hasta > ahora):
//      lo pone la bandeja cuando alguien escribe, y el propio bot al pasarla al equipo.
//   5. Anti-bucle: el bot ya mandó demasiadas respuestas a esta persona en pocos minutos
//      (otro bot del otro lado, un error que se repite).

import type { AjustesBotCanales } from '@/lib/ajustes';
import type { CanalBot } from './contexto';

export type MotivoSilencio = 'apagado' | 'canal_apagado' | 'etiqueta' | 'pausado' | 'anti_bucle';

export const ETIQUETAS_SILENCIO = ['bot desactivado', 'stop bot'];

/** Respuestas del bot a una misma persona en la ventana de anti-bucle. */
export const MAX_RESPUESTAS_SEGUIDAS = 6;
export const VENTANA_ANTI_BUCLE_MS = 10 * 60 * 1000;

const normalizar = (t: string) => t.toLowerCase().replace(/[\s_-]+/g, '');

export function tieneEtiquetaSilencio(etiquetas: string[] | null | undefined): boolean {
  const claves = ETIQUETAS_SILENCIO.map(normalizar);
  return (etiquetas ?? []).some((e) => claves.some((c) => normalizar(e).includes(c)));
}

export function estaPausado(pausadoHasta: string | null | undefined, ahora: number): boolean {
  if (!pausadoHasta) return false;
  const t = Date.parse(pausadoHasta);
  return Number.isFinite(t) && t > ahora;
}

export interface EntradaPuertas {
  botEncendido: boolean;
  canales: AjustesBotCanales;
  canal: CanalBot;
  etiquetas: string[] | null;
  pausadoHasta: string | null;
  /** Respuestas que el bot le mandó a esta persona en los últimos 10 minutos. */
  respuestasRecientes: number;
  ahora: number;
}

/** null si el bot puede contestar; si no, el motivo por el que se calla. */
export function motivoSilencio(e: EntradaPuertas): MotivoSilencio | null {
  if (!e.botEncendido) return 'apagado';
  if (e.canales[e.canal] !== true) return 'canal_apagado';
  if (tieneEtiquetaSilencio(e.etiquetas)) return 'etiqueta';
  if (estaPausado(e.pausadoHasta, e.ahora)) return 'pausado';
  if (e.respuestasRecientes >= MAX_RESPUESTAS_SEGUIDAS) return 'anti_bucle';
  return null;
}

export const TEXTO_SILENCIO: Record<MotivoSilencio, string> = {
  apagado: 'El interruptor general del asistente está apagado',
  canal_apagado: 'El asistente está apagado en este canal',
  etiqueta: 'El contacto tiene la etiqueta «bot desactivado»',
  pausado: 'El equipo pausó al asistente con esta persona',
  anti_bucle: 'Demasiadas respuestas seguidas a la misma persona',
};
