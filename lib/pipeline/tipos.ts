// Tipos del tablero de oportunidades: los comparten la página (servidor), las rutas
// de /api/pipeline y los componentes cliente. Sin dependencias de servidor.

import type { EstadoOportunidad, PipelineEtapa } from '@/lib/crm/tipos';

export type TipoEtapa = PipelineEtapa['tipo'];

export interface EtapaTablero {
  id: string;
  nombre: string;
  orden: number;
  color: string | null;
  tipo: TipoEtapa;
}

export interface PipelineTablero {
  id: string;
  nombre: string;
  descripcion: string | null;
  etapas: EtapaTablero[];
}

/** Contacto resumido de una tarjeta (lo justo para el nombre y el enlace). */
export interface ContactoTarjeta {
  id: string;
  nombre: string | null;
  apellidos: string | null;
  empresa: string | null;
  email: string | null;
  telefono: string | null;
  tipo: string;
}

/** Una oportunidad tal como la pinta el tablero. */
export interface TarjetaOportunidad {
  id: string;
  pipeline_id: string;
  etapa_id: string;
  nombre: string;
  valor: number | null;
  moneda: string;
  estado: EstadoOportunidad;
  responsable_id: string | null;
  cierre_estimado: string | null;
  motivo_perdida: string | null;
  notas: string | null;
  orden: number;
  etapa_cambiada_at: string;
  created_at: string;
  contacto: ContactoTarjeta | null;
  /** Las primeras etiquetas del contacto (para la tarjeta) y cuántas tiene en total. */
  etiquetas: string[];
  totalEtiquetas: number;
}

export interface PersonaEquipo {
  id: string;
  nombre: string;
  email: string | null;
  color: string | null;
}

export type FiltroEstado = 'abiertas' | 'ganadas' | 'perdidas' | 'todas';

export interface FiltrosTablero {
  texto: string;
  /** '' = todo el equipo; 'sin' = sin responsable; si no, el id de la persona. */
  responsable: string;
  estado: FiltroEstado;
}

export const MONEDAS = ['USD', 'CRC', 'CAD', 'EUR'] as const;
export type Moneda = (typeof MONEDAS)[number];

export const TIPOS_ETAPA: { id: TipoEtapa; label: string; ayuda: string }[] = [
  { id: 'abierta', label: 'En proceso', ayuda: 'La oportunidad sigue abierta.' },
  { id: 'ganada', label: 'Ganada', ayuda: 'Mover acá la marca como ganada.' },
  { id: 'perdida', label: 'Perdida', ayuda: 'Mover acá la marca como perdida.' },
];

/** Datos que manda la hoja de la oportunidad (crear o editar). */
export interface DatosOportunidad {
  contacto_id: string | null;
  nombre: string;
  valor: number | null;
  moneda: string;
  etapa_id: string;
  responsable_id: string | null;
  cierre_estimado: string | null;
  notas: string | null;
  /** Solo cuenta si la etapa es de tipo perdida. */
  motivo_perdida?: string | null;
}

/** Etapa tal como la manda la hoja de ajustes del pipeline (sin id = nueva). */
export interface EtapaAjuste {
  id?: string;
  nombre: string;
  color: string;
  tipo: TipoEtapa;
}

export interface AjustesPipeline {
  nombre: string;
  etapas: EtapaAjuste[];
  borrar: string[];
}
