// Contexto del CRM para el agente: quién es la persona, por dónde escribe, qué hora es en
// Costa Rica, si tiene una reserva o una consulta abierta, qué le dijo el equipo.
//
// Antes el bot solo recibía el teléfono y, si la encontraba, la reserva. No sabía si le
// escribía una agencia (el prompt de Ventas tiene una regla para agencias que el bot no
// podía aplicar: 520 contactos son agencias), ni qué hora era (consultas "para hoy" a las
// 10 p. m.), ni qué le había prometido el equipo.
//
// Este bloque va DESPUÉS del prompt del agente (que se cachea) porque cambia en cada turno.
// Lógica pura: recibe los datos ya leídos y devuelve el texto.

import type { Idioma } from './idioma';
import type { MensajeEquipo } from './historial';

const TZ = 'America/Costa_Rica';

export type CanalBot = 'whatsapp' | 'instagram' | 'messenger';

export const NOMBRE_CANAL_BOT: Record<CanalBot, string> = {
  whatsapp: 'WhatsApp',
  instagram: 'Instagram',
  messenger: 'Facebook Messenger',
};

const TIPO: Record<string, string> = {
  huesped: 'huésped',
  prospecto: 'prospecto',
  agencia: 'agencia de viajes u operador turístico (aliado B2B)',
  proveedor: 'proveedor del lodge',
  otro: 'otro',
};

export interface ReservaContexto {
  id: string;
  check_in: string | null;
  check_out: string | null;
  habitacion: string | null;
  adultos: number | null;
  ninos: number | null;
  estado: string | null;
  /** 'en_casa' si hoy está entre check-in y check-out. */
  momento: 'proxima' | 'en_casa';
}

export interface DatosContexto {
  ahora: Date;
  canal: CanalBot;
  nombre: string | null;
  tipo: string | null;
  empresa: string | null;
  pais: string | null;
  etiquetas: string[];
  /** Idioma en que hay que contestar este turno (null = no está claro). */
  idioma: Idioma | null;
  primeraVez: boolean;
  reserva: ReservaContexto | null;
  estadiasAnteriores: number;
  ultimaEstadia: string | null;
  oportunidad: { nombre: string; pipeline: string; etapa: string } | null;
  notas: string[];
  delEquipo: MensajeEquipo[];
  /** Ya hay una tarea abierta del bot para que el equipo le conteste. */
  tareaPendiente: boolean;
}

/** "miércoles 11 de noviembre de 2026, 9:40 p. m." en hora de Costa Rica. */
export function fechaHoraCR(d: Date): string {
  const fecha = new Intl.DateTimeFormat('es-CR', { timeZone: TZ, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(d);
  const hora = new Intl.DateTimeFormat('es-CR', { timeZone: TZ, hour: 'numeric', minute: '2-digit', hour12: true })
    .format(d)
    .replace(/\s?a\.\s?m\./i, ' a. m.')
    .replace(/\s?p\.\s?m\./i, ' p. m.');
  return `${fecha.replace(',', '')}, ${hora}`;
}

/** "12 nov 2026" para fechas sin hora (check-in, check-out). */
export function fechaCortaCR(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat('es-CR', { timeZone: TZ, day: 'numeric', month: 'short', year: 'numeric' }).format(d).replace(/\./g, '');
}

/** Etiquetas que no le dicen nada al agente (internas de GHL, del importador, del bot). */
const ETIQUETA_INTERNA = /^(importad|ghl|bot |stop bot|bot desactivado|secuencia|zernio|lead|nuevo)/i;

export function armarContexto(d: DatosContexto): string {
  const l: string[] = [];
  l.push('CONTEXTO DEL CRM (lo genera el sistema en cada mensaje; usalo para no preguntar lo que ya se sabe, no lo recites ni digas que lo leíste en un sistema):');
  l.push(`- Fecha y hora en Costa Rica: ${fechaHoraCR(d.ahora)}`);
  l.push(`- Escribe por ${NOMBRE_CANAL_BOT[d.canal]}.`);

  const ficha = [
    d.nombre ? `se llama ${d.nombre}` : 'no sabemos su nombre',
    d.tipo ? `es ${TIPO[d.tipo] ?? d.tipo}` : null,
    d.empresa ? `empresa: ${d.empresa}` : null,
    d.pais ? `país: ${d.pais}` : null,
  ].filter(Boolean);
  l.push(`- Ficha: ${ficha.join(', ')}.`);
  if (d.tipo === 'agencia') {
    l.push('- Es una agencia u operador ya identificado en el CRM: aplicá lo que tu prompt dice para agencias.');
  }

  if (d.idioma === 'en') {
    l.push('- IDIOMA: el huésped escribe en INGLÉS. Respondé en inglés, aunque el historial o tus instrucciones estén en español.');
  } else if (d.idioma === 'es') {
    l.push('- Idioma: el huésped escribe en español. Respondé en español.');
  } else {
    l.push('- Idioma: respondé en el idioma del último mensaje del huésped.');
  }

  l.push(d.primeraVez ? '- Es la primera vez que le escribe al lodge.' : '- Ya conversó antes con el lodge (el historial está en los mensajes).');

  if (d.reserva) {
    const r = d.reserva;
    const personas = [r.adultos ? `${r.adultos} adulto${r.adultos === 1 ? '' : 's'}` : null, r.ninos ? `${r.ninos} niño${r.ninos === 1 ? '' : 's'}` : null]
      .filter(Boolean)
      .join(' y ');
    l.push(
      `- HUÉSPED CON RESERVA ACTIVA${r.momento === 'en_casa' ? ' (está hospedado ahora)' : ''}: reserva ${r.id}, check-in ${fechaCortaCR(r.check_in)}, check-out ${fechaCortaCR(r.check_out)}` +
        `${r.habitacion ? `, ${r.habitacion}` : ''}${personas ? `, ${personas}` : ''}.`,
    );
  } else {
    l.push('- Sin reserva activa en el sistema.');
  }
  if (d.estadiasAnteriores > 0) {
    l.push(`- Ya se hospedó ${d.estadiasAnteriores === 1 ? 'una vez' : `${d.estadiasAnteriores} veces`} (última salida: ${fechaCortaCR(d.ultimaEstadia)}).`);
  }
  if (d.oportunidad) {
    l.push(`- Consulta abierta en el pipeline "${d.oportunidad.pipeline}": "${d.oportunidad.nombre}" (etapa: ${d.oportunidad.etapa}).`);
  }
  if (d.tareaPendiente) {
    l.push('- El equipo ya tiene pendiente contestarle a esta persona. No prometas plazos; si pregunta, decile que ya está avisado.');
  }

  const etiquetas = d.etiquetas.filter((e) => !ETIQUETA_INTERNA.test(e)).slice(0, 8);
  if (etiquetas.length) l.push(`- Etiquetas: ${etiquetas.join(', ')}.`);

  if (d.notas.length) {
    l.push('- Notas internas del equipo (no las cites): ' + d.notas.map((n) => `«${n}»`).join(' '));
  }
  if (d.delEquipo.length) {
    l.push(
      '- Algunos mensajes del lodge en el historial los escribió una persona del equipo, no vos. Respetá lo que el equipo dijo o prometió: ' +
        d.delEquipo.map((m) => `«${m.texto}» (${m.canal}, ${fechaCortaCR(m.cuando)})`).join(' '),
    );
  }
  return l.join('\n');
}
