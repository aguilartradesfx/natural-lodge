import { describe, it, expect } from 'vitest';
import { esTextoDeAusencia, respuestaAutomaticaDeLaApp, esAutomaticaDeLaApp, ENVIADO_POR_APP_AUTOMATICA } from './respuestas-automaticas';

// El mensaje de ausencia real de la línea +506 8547 0437 (salió 42 veces en el historial,
// de 1 a 4 segundos después de que la persona escribió).
const AUSENCIA =
  'Gracias por escribir al Hotel Natural Lodge Caño Negro. En este momento nuestro personal de reservaciones no se encuentra disponible. Tan pronto nos sea posible le estaremos contactando.';

describe('mensajes automáticos de la app de WhatsApp Business', () => {
  it('reconoce el mensaje de ausencia real y los de ese estilo', () => {
    expect(esTextoDeAusencia(AUSENCIA)).toBe(true);
    expect(esTextoDeAusencia('Estamos fuera de horario, le respondemos mañana a partir de las 7 a. m.')).toBe(true);
    expect(esTextoDeAusencia("Thanks for your message. We're currently away and will get back to you soon.")).toBe(true);
  });

  it('no confunde lo que escribe una persona del equipo', () => {
    expect(esTextoDeAusencia('Hola buenos días!\nEn qué le podemos ayudar?')).toBe(false);
    expect(esTextoDeAusencia('Gracias por escribirnos, sí tenemos espacio del 22 al 24 de abril.')).toBe(false);
    expect(esTextoDeAusencia('Con gusto')).toBe(false);
    expect(esTextoDeAusencia(null)).toBe(false);
  });

  it('lo que sale de la app a los pocos segundos de que la persona escribió es automático', () => {
    expect(respuestaAutomaticaDeLaApp('¡Hola! Bienvenido al Natural Lodge.', 3_000)).toBe(true);
    expect(respuestaAutomaticaDeLaApp('Hola, ¿en qué le ayudamos?', 45_000)).toBe(false);
    expect(respuestaAutomaticaDeLaApp('Hola, ¿en qué le ayudamos?', null)).toBe(false);
    // El de ausencia se reconoce aunque llegue tarde o sin el entrante guardado todavía.
    expect(respuestaAutomaticaDeLaApp(AUSENCIA, null)).toBe(true);
    expect(respuestaAutomaticaDeLaApp(AUSENCIA, 600_000)).toBe(true);
  });

  it('una actividad guardada: por la marca o por el texto (historial viejo sin marca)', () => {
    expect(esAutomaticaDeLaApp({ direccion: 'saliente', contenido: 'Bienvenido', datos: { enviado_por: ENVIADO_POR_APP_AUTOMATICA } })).toBe(true);
    expect(esAutomaticaDeLaApp({ direccion: 'saliente', contenido: AUSENCIA, datos: {} })).toBe(true);
    expect(esAutomaticaDeLaApp({ direccion: 'saliente', contenido: 'Claro, le llamo a las 4:40', datos: { enviado_por: 'app' } })).toBe(false);
    expect(esAutomaticaDeLaApp({ direccion: 'entrante', contenido: AUSENCIA, datos: null })).toBe(false);
  });
});
