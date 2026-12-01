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

/** Una persona activa del equipo, para elegir a quién avisar y desde qué número probar. */
export interface MiembroAviso {
  id: string;
  nombre: string;
  telefono: string | null;
  email: string | null;
}

/** Avisos al equipo en /bot → Ajustes. */
export interface DatosAvisosEquipo {
  equipo: MiembroAviso[];
  avisos: { correos: string[]; whatsapp: string[] };
  /** Estado en Meta de la plantilla aviso_equipo_asistente (APPROVED, PENDING…); null si no existe o no se pudo leer. */
  plantilla: string | null;
}
