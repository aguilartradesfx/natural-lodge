// Mensajes que manda SOLA la app de WhatsApp Business del teléfono (ausencia, bienvenida).
//
// La línea +506 8547 0437 está en coexistencia: el equipo sigue usando la app del teléfono y
// todo lo que sale de ahí llega por Zernio como un saliente "desde la app", igual que lo que
// escribe una persona. En el historial de la línea, "Gracias por escribir al Hotel Natural
// Lodge Caño Negro. En este momento nuestro personal de reservaciones no se encuentra
// disponible…" salió 42 veces, de 1 a 4 segundos después de que la persona escribió.
//
// Si no se separa, el bot (1) cree que alguien del equipo contestó y se pausa 12 horas con esa
// persona, y (2) toma ese saliente como el corte de la ráfaga y no ve nada pendiente: no le
// contestaría a nadie fuera de horario, que es justo cuando más falta hace.
//
// Sin base de datos ni red: la usan lib/zernio/mensajes.ts (al guardar) y lib/bot (al leer).

/** datos.enviado_por de un saliente que mandó sola la app del teléfono. */
export const ENVIADO_POR_APP_AUTOMATICA = 'app_automatica';

/** Nadie escribe y manda una respuesta en menos de esto: lo que sale tan rápido es automático. */
export const MS_RESPUESTA_AUTOMATICA = 8_000;

const TEXTOS_DE_AUSENCIA = [
  /no se encuentra(n)? disponible/i,
  /\b(le|les|te|lo|la) (estaremos|estar[eé]|vamos a estar|estamos) (contactando|respondiendo|escribiendo)/i,
  /fuera de(l)? horario/i,
  /en este momento no (podemos|estamos|nos es posible)/i,
  /\b(we are|we're) (currently )?(away|unavailable|closed|out of (the )?office)/i,
  /\b(will|we'll) (get back|respond|reply) to you/i,
];

/** ¿El texto es un mensaje de ausencia (el equipo no está, ya le contestamos)? */
export function esTextoDeAusencia(texto: string | null | undefined): boolean {
  const t = (texto ?? '').trim();
  return !!t && TEXTOS_DE_AUSENCIA.some((re) => re.test(t));
}

/**
 * Un saliente de la app del teléfono, ¿lo mandó la app sola? Sí, si es un mensaje de ausencia
 * o si salió a los pocos segundos de que la persona escribió.
 *
 * @param msDesdeEntrante Tiempo desde el último mensaje de la persona (null si no se sabe).
 */
export function respuestaAutomaticaDeLaApp(texto: string | null | undefined, msDesdeEntrante: number | null): boolean {
  if (esTextoDeAusencia(texto)) return true;
  return msDesdeEntrante !== null && msDesdeEntrante >= 0 && msDesdeEntrante <= MS_RESPUESTA_AUTOMATICA;
}

/** Una actividad ya guardada: por la marca al guardarla o, en historial viejo, por el texto. */
export function esAutomaticaDeLaApp(f: { direccion: string | null; contenido: string | null; datos: Record<string, unknown> | null }): boolean {
  if (f.direccion !== 'saliente') return false;
  return f.datos?.enviado_por === ENVIADO_POR_APP_AUTOMATICA || esTextoDeAusencia(f.contenido);
}
