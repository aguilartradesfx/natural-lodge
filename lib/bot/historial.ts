// Memoria del bot a partir del historial del CRM.
//
// Antes la memoria vivía en nlcn_chat_memory con la clave "<teléfono>_<agente>": cada
// agente tenía su propia memoria (si un prospecto reservaba y pasaba de Ventas a Soporte,
// Soporte empezaba de cero), los contactos de Instagram sin teléfono compartían identidad,
// y el bot no veía nada de lo que el equipo le escribía al huésped desde GHL, así que
// podía contradecir o repetir lo que una persona ya había dicho.
//
// Ahora la conversación sale de `actividades`: los mensajes del contacto por WhatsApp,
// Instagram, Messenger y SMS (el historial importado de GHL incluido), en orden, con lo
// que escribió el bot Y lo que escribió el equipo. Para el modelo, todo lo que salió del
// lodge es "assistant" (el huésped habla con el lodge, no con personas distintas); cuáles
// de esos mensajes escribió una persona se le cuenta aparte en el contexto, para que
// respete lo que el equipo prometió sin imitar ningún formato raro.
//
// Lógica pura: recibe filas, devuelve los mensajes para la API.

import type Anthropic from '@anthropic-ai/sdk';
import { ordenCronologico, textoDeActividad, type FilaMensaje } from './rafaga';
import { esAutomaticaDeLaApp } from '@/lib/zernio/respuestas-automaticas';

const NOMBRE_CANAL: Record<string, string> = {
  whatsapp: 'WhatsApp',
  instagram: 'Instagram',
  messenger: 'Messenger',
  sms: 'SMS',
  correo: 'correo',
};

/** Turnos de conversación que se mandan como historial (además del turno actual). */
export const MAX_TURNOS_HISTORIAL = 30;
/** Tope de caracteres del historial: lo más viejo se cae primero. */
export const MAX_CARACTERES_HISTORIAL = 14_000;
/** Un mensaje larguísimo (un correo pegado) no se manda entero. */
const MAX_CARACTERES_MENSAJE = 1_500;

/** ¿Lo escribió el bot? (autor 'bot', o el bot viejo de n8n/GHL que quedó así importado). */
export function esDelBot(f: Pick<FilaMensaje, 'autor'>): boolean {
  return (f.autor ?? '').toLowerCase() === 'bot';
}

export interface MensajeEquipo {
  texto: string;
  autor: string;
  canal: string;
  cuando: string;
}

export interface Historial {
  mensajes: Anthropic.MessageParam[];
  /** Mensajes del lodge que escribió una persona (o una automatización), los más recientes. */
  delEquipo: MensajeEquipo[];
}

function recortar(t: string, n = MAX_CARACTERES_MENSAJE): string {
  return t.length > n ? `${t.slice(0, n)}…` : t;
}

/**
 * Arma los mensajes para Claude.
 *
 * @param filas Actividades de mensajes del contacto ANTERIORES al turno actual (cualquier orden).
 * @param turnoActual Lo que el huésped escribió en esta ráfaga, ya convertido a texto.
 * @param canalActual Canal por el que se contesta: los mensajes de otro canal llevan "(por X)".
 */
export function armarMensajes(filas: FilaMensaje[], turnoActual: string, canalActual: string): Historial {
  const ordenadas = [...filas].sort(ordenCronologico);
  const turnos: { role: 'user' | 'assistant'; content: string }[] = [];
  const delEquipo: MensajeEquipo[] = [];

  for (const f of ordenadas) {
    if (f.direccion !== 'entrante' && f.direccion !== 'saliente') continue;
    const texto = textoDeActividad(f);
    if (!texto) continue;
    if (f.direccion === 'entrante') {
      const otroCanal = f.tipo !== canalActual && NOMBRE_CANAL[f.tipo];
      turnos.push({ role: 'user', content: recortar(otroCanal ? `(por ${NOMBRE_CANAL[f.tipo]}) ${texto}` : texto) });
    } else {
      turnos.push({ role: 'assistant', content: recortar(texto) });
      if (!esDelBot(f) && !esAutomaticaDeLaApp(f)) {
        delEquipo.push({ texto: recortar(texto, 280), autor: f.autor ?? 'equipo', canal: NOMBRE_CANAL[f.tipo] ?? f.tipo, cuando: f.ocurrio_at });
      }
    }
  }

  // Lo más reciente manda: se recorta desde el principio por turnos y por caracteres.
  let recientes = turnos.slice(-MAX_TURNOS_HISTORIAL);
  let total = recientes.reduce((n, t) => n + t.content.length, 0);
  while (recientes.length > 0 && total > MAX_CARACTERES_HISTORIAL) {
    total -= recientes[0].content.length;
    recientes = recientes.slice(1);
  }

  const mensajes = unirTurnos([...recientes, { role: 'user', content: turnoActual.trim() || '(mensaje sin texto)' }]);
  // La API exige empezar con el huésped. Si el lodge escribió primero (una automatización,
  // el equipo), se deja constancia en vez de borrar ese mensaje.
  if (mensajes[0]?.role === 'assistant') mensajes.unshift({ role: 'user', content: '(El lodge escribió primero.)' });

  return { mensajes, delEquipo: delEquipo.slice(-3) };
}

/**
 * Recordatorio de idioma pegado al último mensaje del huésped. El contexto del sistema ya
 * lo dice, pero con el historial en español el modelo mezclaba ("No, el refrigerador solo
 * viene en la Superior… Is there a particular month…?"); junto al mensaje no falla.
 */
export function conNotaDeIdioma(mensajes: Anthropic.MessageParam[], idioma: 'es' | 'en' | null): Anthropic.MessageParam[] {
  if (idioma !== 'en' || mensajes.length === 0) return mensajes;
  const copia = [...mensajes];
  const ultimo = copia[copia.length - 1];
  if (ultimo.role !== 'user' || typeof ultimo.content !== 'string') return mensajes;
  copia[copia.length - 1] = { role: 'user', content: `${ultimo.content}\n\n[System note: the guest writes in English. Reply only in English.]` };
  return copia;
}

/** Une turnos seguidos del mismo rol en uno solo (varios mensajes del huésped = un turno). */
function unirTurnos(turnos: { role: 'user' | 'assistant'; content: string }[]): { role: 'user' | 'assistant'; content: string }[] {
  const salida: { role: 'user' | 'assistant'; content: string }[] = [];
  for (const t of turnos) {
    const ultimo = salida[salida.length - 1];
    if (ultimo && ultimo.role === t.role) ultimo.content = `${ultimo.content}\n${t.content}`;
    else salida.push({ ...t });
  }
  return salida;
}
