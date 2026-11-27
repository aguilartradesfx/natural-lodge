// Línea de tiempo de una reserva: cuándo se hizo, cada aviso de Orbe (nueva, confirmada,
// modificada, cancelada), las etiquetas de seguimiento que puso el cron (antes y después de
// la estadía), lo que corrieron las automatizaciones y el check-in / check-out. Pura: arma y
// ordena los eventos; la pantalla solo los dibuja.

import { claveDiaCR, estadoOrbe, monto, type AvisoOrbe, type PasoOrbe, type ReservaBase, type TonoReserva } from './estadia';

export type TipoEvento = 'creada' | 'orbe' | 'etiqueta' | 'automatizacion' | 'checkin' | 'checkout';

export interface EventoReserva {
  id: string;
  at: string;
  tipo: TipoEvento;
  titulo: string;
  detalle: string | null;
  tono: TonoReserva;
  /** Todavía no pasó (check-in o check-out por delante). */
  futuro: boolean;
  /** La fecha no trae hora real (Orbe manda solo el día): se muestra sin hora. */
  soloFecha: boolean;
}

/**
 * Orbe y la importación guardan la fecha de creación como "día a las 00:00 UTC" (o 12:00 UTC):
 * en hora de Costa Rica caería el día anterior. Esas fechas se muestran como día, sin hora.
 */
export function esSoloFecha(iso: string | null | undefined): boolean {
  if (!iso) return false;
  const t = new Date(iso);
  if (Number.isNaN(t.getTime())) return false;
  const h = t.getUTCHours();
  return (h === 0 || h === 12) && t.getUTCMinutes() === 0 && t.getUTCSeconds() === 0 && t.getUTCMilliseconds() === 0;
}

/** Clave "AAAA-MM-DD" del día que quiso decir la fecha (UTC si es solo fecha, Costa Rica si no). */
export function diaDeFecha(iso: string): string {
  return esSoloFecha(iso) ? new Date(iso).toISOString().slice(0, 10) : claveDiaCR(iso);
}

export interface EntradaLinea {
  reserva: Pick<ReservaBase, 'check_in' | 'check_out' | 'estado'> & { fecha_creacion_reserva: string | null };
  avisosOrbe: PasoOrbe[];
  etiquetas: { id: number | string; etiqueta_anterior: string | null; etiqueta_nueva: string | null; fecha_envio: string }[];
  ejecuciones: { id: string; estado: 'ok' | 'error' | 'omitida'; detalle: string | null; created_at: string; automatizacion: { nombre: string } | null }[];
}

function cambiosAviso(previo: AvisoOrbe | null, a: AvisoOrbe): string | null {
  if (!previo) return null;
  const partes: string[] = [];
  const ci = (x: AvisoOrbe) => (x.check_in ? claveDiaCR(x.check_in) : '');
  const co = (x: AvisoOrbe) => (x.check_out ? claveDiaCR(x.check_out) : '');
  if (ci(previo) !== ci(a) || co(previo) !== co(a)) partes.push('cambiaron las fechas');
  if (monto(previo) !== monto(a)) partes.push('cambió el monto');
  return partes.length ? partes.join(' y ') : null;
}

/** Eventos de la reserva en orden cronológico. `ahora` decide qué está por delante. */
export function lineaDeTiempo(e: EntradaLinea, ahora: Date): EventoReserva[] {
  const eventos: EventoReserva[] = [];
  const t = ahora.getTime();
  const r = e.reserva;

  if (r.fecha_creacion_reserva) {
    eventos.push({
      id: 'creada',
      at: r.fecha_creacion_reserva,
      tipo: 'creada',
      titulo: 'Se hizo la reserva',
      detalle: null,
      tono: 'gris',
      futuro: false,
      soloFecha: esSoloFecha(r.fecha_creacion_reserva),
    });
  }

  let previo: AvisoOrbe | null = null;
  e.avisosOrbe.forEach((a, i) => {
    const est = estadoOrbe(a.estado);
    const cambios = cambiosAviso(previo, a);
    const repetido = a.repeticiones > 1 ? `Orbe lo mandó ${a.repeticiones} veces` : null;
    eventos.push({
      id: `orbe-${i}`,
      at: a.created_at,
      tipo: 'orbe',
      titulo: i === 0 ? `Orbe avisó la reserva · ${est.label.toLowerCase()}` : `Orbe la marcó ${est.label.toLowerCase()}`,
      detalle: [cambios ? cambios.charAt(0).toUpperCase() + cambios.slice(1) : null, repetido].filter(Boolean).join(' · ') || null,
      tono: est.tono,
      futuro: false,
      soloFecha: false,
    });
    previo = a;
  });

  for (const x of e.etiquetas) {
    eventos.push({
      id: `etiqueta-${x.id}`,
      at: x.fecha_envio,
      tipo: 'etiqueta',
      titulo: `Etiqueta: ${x.etiqueta_nueva ?? '—'}`,
      detalle: x.etiqueta_anterior ? `Antes: ${x.etiqueta_anterior}` : null,
      tono: 'lima',
      futuro: false,
      soloFecha: false,
    });
  }

  for (const x of e.ejecuciones) {
    const nombre = x.automatizacion?.nombre ?? 'Automatización';
    eventos.push({
      id: `auto-${x.id}`,
      at: x.created_at,
      tipo: 'automatizacion',
      titulo: x.estado === 'ok' ? nombre : x.estado === 'error' ? `${nombre} · falló` : `${nombre} · no se envió`,
      detalle: x.detalle,
      tono: x.estado === 'ok' ? 'tinta' : x.estado === 'error' ? 'rojo' : 'gris',
      futuro: false,
      soloFecha: false,
    });
  }

  const cancelada = r.estado === 'Cancel';
  if (r.check_in && !cancelada) {
    const futuro = new Date(r.check_in).getTime() > t;
    eventos.push({ id: 'checkin', at: r.check_in, tipo: 'checkin', titulo: futuro ? 'Llega (check-in)' : 'Llegó (check-in)', detalle: null, tono: 'lima', futuro, soloFecha: false });
  }
  if (r.check_out && !cancelada) {
    const futuro = new Date(r.check_out).getTime() > t;
    eventos.push({ id: 'checkout', at: r.check_out, tipo: 'checkout', titulo: futuro ? 'Se va (check-out)' : 'Se fue (check-out)', detalle: null, tono: 'gris', futuro, soloFecha: false });
  }

  // Orden: por día y, dentro del mismo instante, como se agregaron.
  return eventos
    .map((ev, i) => ({ ev, i, k: new Date(ev.soloFecha ? `${diaDeFecha(ev.at)}T00:00:00-06:00` : ev.at).getTime() }))
    .sort((a, b) => a.k - b.k || a.i - b.i)
    .map((x) => x.ev);
}
