// Reglas de la pantalla de tareas, sin base de datos ni React. Todo "hoy" y "vencida"
// se calcula en hora de Costa Rica, igual que el conteo del menú (rpc crm_conteos):
// una tarea vence al terminar su día, así una tarea con fecha y sin hora (como las que
// vinieron de GHL, a la medianoche) no aparece vencida desde la madrugada.

import type { Prioridad, TareaLista } from './tipos';

const TZ = 'America/Costa_Rica';
const DIA = 86_400_000;

export type Grupo = 'vencidas' | 'hoy' | 'proximas' | 'sin_fecha';

export const GRUPOS: { id: Grupo; label: string }[] = [
  { id: 'vencidas', label: 'Vencidas' },
  { id: 'hoy', label: 'Hoy' },
  { id: 'proximas', label: 'Próximas' },
  { id: 'sin_fecha', label: 'Sin fecha' },
];

/** "2026-11-11": el día de esa fecha en Costa Rica. */
export function claveDiaCR(fecha: string | Date): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(
    typeof fecha === 'string' ? new Date(fecha) : fecha,
  );
}

const PESO_PRIORIDAD: Record<Prioridad, number> = { alta: 0, normal: 1, baja: 2 };
const ms = (iso: string | null | undefined) => (iso ? new Date(iso).getTime() : 0);

/** Agrupa las tareas pendientes según cuándo vencen. Las hechas no entran. */
export function agruparTareas(tareas: TareaLista[], ahora: Date): Record<Grupo, TareaLista[]> {
  const hoy = claveDiaCR(ahora);
  const g: Record<Grupo, TareaLista[]> = { vencidas: [], hoy: [], proximas: [], sin_fecha: [] };
  for (const t of tareas) {
    if (t.hecha) continue;
    if (!t.vence_at) g.sin_fecha.push(t);
    else {
      const dia = claveDiaCR(t.vence_at);
      if (dia < hoy) g.vencidas.push(t);
      else if (dia === hoy) g.hoy.push(t);
      else g.proximas.push(t);
    }
  }
  const porVencimiento = (a: TareaLista, b: TareaLista) => ms(a.vence_at) - ms(b.vence_at) || PESO_PRIORIDAD[a.prioridad] - PESO_PRIORIDAD[b.prioridad];
  g.vencidas.sort(porVencimiento);
  g.hoy.sort(porVencimiento);
  g.proximas.sort(porVencimiento);
  g.sin_fecha.sort((a, b) => PESO_PRIORIDAD[a.prioridad] - PESO_PRIORIDAD[b.prioridad] || ms(b.created_at) - ms(a.created_at));
  return g;
}

/** Las hechas, la más reciente arriba. */
export function ordenarHechas(tareas: TareaLista[]): TareaLista[] {
  return tareas.filter((t) => t.hecha).sort((a, b) => ms(b.hecha_at) - ms(a.hecha_at));
}

/** '' = todo el equipo; 'sin' = sin responsable; si no, el id de la persona. */
export function filtrarPorResponsable(tareas: TareaLista[], responsable: string): TareaLista[] {
  if (!responsable) return tareas;
  if (responsable === 'sin') return tareas.filter((t) => !t.responsable_id);
  return tareas.filter((t) => t.responsable_id === responsable);
}

/** Valor de un <input type="datetime-local"> ("2026-11-08T10:00") leído en hora de Costa Rica → ISO. */
export function isoDesdeLocalCR(valor: string): string | null {
  const m = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(valor.trim());
  if (!m) return null;
  // Costa Rica no tiene horario de verano: siempre UTC−6.
  const d = new Date(`${m[1]}T${m[2]}:${m[3]}:${m[4] ?? '00'}-06:00`);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/** ISO → valor para <input type="datetime-local"> en hora de Costa Rica. */
export function localCRDesdeIso(iso: string): string {
  const d = new Date(new Date(iso).getTime() - 6 * 3_600_000);
  return d.toISOString().slice(0, 16);
}

/** ¿La hora de la tarea ya pasó (aunque todavía sea su día)? */
export function horaPasada(t: Pick<TareaLista, 'vence_at' | 'hecha'>, ahora: Date): boolean {
  return !t.hecha && !!t.vence_at && ms(t.vence_at) < ahora.getTime();
}

/**
 * ¿La tarea tiene hora o solo fecha? Las de solo fecha (medianoche en Costa Rica, como
 * las de GHL) se muestran sin "12:00 a. m.".
 */
export function soloFecha(iso: string): boolean {
  return localCRDesdeIso(iso).endsWith('T00:00');
}

/** "Hoy", "Mañana", "Ayer" o null (otro día), comparando días en Costa Rica. */
export function diaRelativo(iso: string, ahora: Date): 'Hoy' | 'Mañana' | 'Ayer' | null {
  const k = claveDiaCR(iso);
  if (k === claveDiaCR(ahora)) return 'Hoy';
  if (k === claveDiaCR(new Date(ahora.getTime() + DIA))) return 'Mañana';
  if (k === claveDiaCR(new Date(ahora.getTime() - DIA))) return 'Ayer';
  return null;
}
