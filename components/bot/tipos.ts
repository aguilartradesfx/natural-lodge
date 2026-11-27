// Tipos que comparten las pantallas del asistente (/bot, /bot/probar, /revision).

export type PromptAgente = {
  agent_key: string;
  display_name: string;
  description: string | null;
  system_prompt: string;
  updated_at: string;
  updated_by: string | null;
  /** Solo el agente de evento se puede apagar desde el panel. */
  is_enabled?: boolean;
  /** Palabras del mensaje que activan a este agente. Vacío en soporte y ventas. */
  keywords?: string[];
  /** Marca al agente de evento: el único con nombre y palabras editables. */
  is_event?: boolean;
};

/** Quién atiende a quién, en palabras del equipo. */
export const ROL_AGENTE: Record<string, string> = {
  soporte: 'Huéspedes con reserva',
  ventas: 'Prospectos y consultas',
  bigday: 'Evento',
};
