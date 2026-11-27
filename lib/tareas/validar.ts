// Validación de lo que llega a /api/tareas/**. Lanza ErrorCrm('datos') con un mensaje
// para mostrar en el panel.

import { ErrorCrm } from '@/lib/crm/contactos';
import { esUuid } from '@/lib/pipeline/validar';
import type { DatosTarea, Prioridad } from './tipos';

const PRIORIDADES: Prioridad[] = ['alta', 'normal', 'baja'];

export interface CambiosTarea extends Partial<DatosTarea> {
  hecha?: boolean;
}

export function validarTarea(body: unknown, parcial: boolean): CambiosTarea {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new ErrorCrm('datos', 'Faltan los datos.');
  const b = body as Record<string, unknown>;
  const d: CambiosTarea = {};

  if ('titulo' in b || !parcial) {
    const t = typeof b.titulo === 'string' ? b.titulo.trim() : '';
    if (!t) throw new ErrorCrm('datos', 'Escribí qué hay que hacer.');
    if (t.length > 200) throw new ErrorCrm('datos', 'El título es demasiado largo (máximo 200 caracteres).');
    d.titulo = t;
  }
  if ('notas' in b) {
    if (b.notas !== null && typeof b.notas !== 'string') throw new ErrorCrm('datos', 'Las notas no son válidas.');
    const n = typeof b.notas === 'string' ? b.notas.trim() : '';
    if (n.length > 4000) throw new ErrorCrm('datos', 'Las notas son demasiado largas.');
    d.notas = n || null;
  }
  if ('vence_at' in b) {
    const v = b.vence_at;
    if (v === null || v === '' || v === undefined) d.vence_at = null;
    else if (typeof v !== 'string' || Number.isNaN(Date.parse(v))) throw new ErrorCrm('datos', 'La fecha no es válida.');
    else d.vence_at = new Date(v).toISOString();
  }
  if ('prioridad' in b || !parcial) {
    const p = (b.prioridad ?? 'normal') as Prioridad;
    if (!PRIORIDADES.includes(p)) throw new ErrorCrm('datos', 'Prioridad no válida.');
    d.prioridad = p;
  }
  for (const campo of ['responsable_id', 'contacto_id'] as const) {
    if (campo in b) {
      const v = b[campo];
      if (v === null || v === '' || v === undefined) d[campo] = null;
      else if (!esUuid(v)) throw new ErrorCrm('datos', campo === 'responsable_id' ? 'El responsable no es válido.' : 'El contacto no es válido.');
      else d[campo] = v;
    }
  }
  if ('hecha' in b) {
    if (typeof b.hecha !== 'boolean') throw new ErrorCrm('datos', 'Estado de la tarea no válido.');
    d.hecha = b.hecha;
  }
  return d;
}
