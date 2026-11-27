// Tipos de la pantalla de tareas (servidor y cliente).

import type { Tarea } from '@/lib/crm/tipos';
import type { ContactoTarjeta } from '@/lib/pipeline/tipos';

export type Prioridad = Tarea['prioridad'];

export interface TareaLista {
  id: string;
  titulo: string;
  notas: string | null;
  vence_at: string | null;
  prioridad: Prioridad;
  hecha: boolean;
  hecha_at: string | null;
  responsable_id: string | null;
  creada_por: string;
  contacto: ContactoTarjeta | null;
  oportunidad_id: string | null;
  created_at: string;
}

export interface DatosTarea {
  titulo: string;
  notas: string | null;
  vence_at: string | null;
  prioridad: Prioridad;
  responsable_id: string | null;
  contacto_id: string | null;
}

export const PRIORIDADES: { id: Prioridad; label: string }[] = [
  { id: 'alta', label: 'Alta' },
  { id: 'normal', label: 'Normal' },
  { id: 'baja', label: 'Baja' },
];
