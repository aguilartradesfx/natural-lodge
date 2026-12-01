import { describe, it, expect } from 'vitest';
import { detectarIdioma, idiomaDeRespuesta } from './idioma';
import { decidirRafaga, esSoloEmoji, esReaccion, textoDeActividad, adjuntosDe, unirPendientes, esAvisoDeWhatsApp, equipoAtiende, type FilaMensaje } from './rafaga';
import { armarMensajes } from './historial';
import { armarContexto, type DatosContexto } from './contexto';
import { motivoSilencio, tieneEtiquetaSilencio, type EntradaPuertas } from './puertas';
import { prometeTraspaso, leerTraspaso, leerSilencio, HERRAMIENTAS, HERRAMIENTA_SILENCIO, REGLAS_SISTEMA } from './herramientas';

const T0 = Date.parse('2026-11-11T20:00:00Z');
const min = (n: number) => new Date(T0 + n * 60_000).toISOString();

let n = 0;
function fila(over: Partial<FilaMensaje>): FilaMensaje {
  n++;
  return {
    id: over.id ?? `a${n}`,
    tipo: 'whatsapp',
    direccion: 'entrante',
    contenido: 'hola',
    datos: {},
    autor: null,
    ocurrio_at: min(0),
    created_at: null,
    ...over,
  };
}

// ── Idioma ───────────────────────────────────────────────────────────────────────

describe('detectarIdioma', () => {
  it('reconoce inglés en los casos reales que el bot contestó en español', () => {
    expect(detectarIdioma('Also does the standard room have a refrigerator?')).toBe('en');
    expect(detectarIdioma('Hello we never received a quote. Do you have availability for 2 rooms')).toBe('en');
    expect(detectarIdioma('Thank you!')).toBe('en');
  });
  it('reconoce español', () => {
    expect(detectarIdioma('¿Tienen disponibilidad para el 12?')).toBe('es');
    expect(detectarIdioma('Muchas gracias')).toBe('es');
  });
  it('no decide con emojis, números o enlaces', () => {
    expect(detectarIdioma('👍')).toBeNull();
    expect(detectarIdioma('12/04')).toBeNull();
    expect(detectarIdioma('https://maps.app.goo.gl/x')).toBeNull();
  });
  it('sin señal clara usa el idioma de la ficha', () => {
    expect(idiomaDeRespuesta('👍', 'en')).toBe('en');
    expect(idiomaDeRespuesta('👍', 'Inglés')).toBe('en');
    expect(idiomaDeRespuesta('👍', null)).toBeNull();
    expect(idiomaDeRespuesta('Thanks a lot', 'es')).toBe('en');
  });
});

// ── Ráfagas ──────────────────────────────────────────────────────────────────────

describe('decidirRafaga', () => {
  it('si llegó otro mensaje después, este turno no contesta', () => {
    const a = fila({ id: 'a', ocurrio_at: min(0) });
    const b = fila({ id: 'b', ocurrio_at: min(1) });
    expect(decidirRafaga([a, b], 'a', T0 + 120_000)).toEqual({ responder: false, motivo: 'llego_otro' });
  });

  it('el último contesta todo lo que llegó desde el último mensaje del lodge', () => {
    const viejo = fila({ id: 'v', contenido: 'pregunta vieja', ocurrio_at: min(-30) });
    const bot = fila({ id: 's', direccion: 'saliente', autor: 'bot', contenido: 'respuesta', ocurrio_at: min(-29) });
    const a = fila({ id: 'a', contenido: 'Hola', ocurrio_at: min(0) });
    const b = fila({ id: 'b', contenido: 'quería saber', ocurrio_at: min(0.2) });
    const c = fila({ id: 'c', contenido: '¿tienen campo el 12?', ocurrio_at: min(0.4) });
    const r = decidirRafaga([c, viejo, a, bot, b], 'c', T0 + 60_000);
    expect(r.responder).toBe(true);
    if (r.responder) expect(r.pendientes.map((f) => f.id)).toEqual(['a', 'b', 'c']);
  });

  it('un mensaje del equipo también corta la ráfaga', () => {
    const a = fila({ id: 'a', ocurrio_at: min(0) });
    const equipo = fila({ id: 'e', direccion: 'saliente', autor: 'reservaciones@canonegrolodge.com', ocurrio_at: min(1) });
    const b = fila({ id: 'b', ocurrio_at: min(2) });
    const r = decidirRafaga([a, equipo, b], 'b', T0 + 180_000);
    expect(r.responder && r.pendientes.map((f) => f.id)).toEqual(['b']);
  });

  it('desempata por fecha de guardado y por id', () => {
    const a = fila({ id: 'a', ocurrio_at: min(0), created_at: min(0.1) });
    const b = fila({ id: 'b', ocurrio_at: min(0), created_at: min(0.2) });
    expect(decidirRafaga([b, a], 'b', T0).responder).toBe(true);
    expect(decidirRafaga([b, a], 'a', T0)).toEqual({ responder: false, motivo: 'llego_otro' });
  });

  it('no contesta un 👍 o un sticker que cierra la conversación', () => {
    const bot = fila({ id: 's', direccion: 'saliente', autor: 'bot', contenido: 'Con gusto, que tenga buen día.', ocurrio_at: min(0) });
    const like = fila({ id: 'l', contenido: '👍🏻👍🏻', ocurrio_at: min(1) });
    expect(decidirRafaga([bot, like], 'l', T0 + 120_000)).toEqual({ responder: false, motivo: 'solo_reaccion' });
    const sticker = fila({ id: 'k', contenido: null, datos: { sticker: 'otro' }, ocurrio_at: min(1) });
    expect(decidirRafaga([bot, sticker], 'k', T0 + 120_000)).toEqual({ responder: false, motivo: 'solo_reaccion' });
  });

  it('sí contesta el emoji si lo último fue una pregunta', () => {
    const bot = fila({ id: 's', direccion: 'saliente', autor: 'bot', contenido: '¿Le reservo la Superior?', ocurrio_at: min(0) });
    const like = fila({ id: 'l', contenido: '👍', ocurrio_at: min(1) });
    expect(decidirRafaga([bot, like], 'l', T0 + 120_000).responder).toBe(true);
  });

  it('ignora mensajes de más de 24 h y otros tipos de actividad', () => {
    const viejo = fila({ id: 'v', ocurrio_at: min(-60 * 30) });
    const nota = fila({ id: 'nota', tipo: 'nota', direccion: null, ocurrio_at: min(1) });
    const a = fila({ id: 'a', ocurrio_at: min(0) });
    const r = decidirRafaga([viejo, a, nota], 'a', T0);
    expect(r.responder && r.pendientes.map((f) => f.id)).toEqual(['a']);
  });
});

describe('reacciones y texto de una actividad', () => {
  it('esSoloEmoji', () => {
    expect(esSoloEmoji('😍')).toBe(true);
    expect(esSoloEmoji('🙌🏻🙏🏻')).toBe(true);
    expect(esSoloEmoji('?')).toBe(false);
    expect(esSoloEmoji('ok')).toBe(false);
    expect(esSoloEmoji('gracias 🙏')).toBe(false);
  });
  it('esReaccion con sticker o reacción de Zernio', () => {
    expect(esReaccion({ contenido: null, datos: { sticker: 'like' } })).toBe(true);
    expect(esReaccion({ contenido: '❤️', datos: { reaccion: '❤️' } })).toBe(true);
    expect(esReaccion({ contenido: 'Hola', datos: {} })).toBe(false);
  });
  it('textoDeActividad prefiere lo ya convertido y describe adjuntos', () => {
    expect(textoDeActividad({ contenido: null, datos: { bot_texto: 'foto de un tucán' } })).toBe('foto de un tucán');
    expect(textoDeActividad({ contenido: null, datos: { transcripcion: 'quiero reservar' } })).toContain('quiero reservar');
    expect(textoDeActividad({ contenido: null, datos: { adjuntos_privados: [{ bucket: 'crm-adjuntos', path: 'x.jpg', tipo: 'image/jpeg' }] } })).toBe('[imagen]');
    expect(textoDeActividad({ contenido: null, datos: { adjuntos: ['https://x/y'] } })).toBe('[archivo adjunto]');
    expect(textoDeActividad({ contenido: '  ', datos: {} })).toBeNull();
  });
  it('adjuntosDe entiende las formas conocidas', () => {
    expect(adjuntosDe({ adjuntos_privados: [{ bucket: 'b', path: 'p', tipo: 'audio/ogg', nombre: 'nota.ogg' }] })[0]).toEqual({
      url: null,
      bucket: 'b',
      path: 'p',
      mime: 'audio/ogg',
      nombre: 'nota.ogg',
    });
    expect(adjuntosDe({ attachments: [{ url: 'https://x', mimeType: 'image/png' }] })[0].mime).toBe('image/png');
    expect(adjuntosDe(null)).toEqual([]);
  });
  it('unirPendientes', () => {
    expect(unirPendientes([' Hola ', '', 'quería saber'])).toBe('Hola\nquería saber');
  });
});

// ── Historial → mensajes ───────────────────────────────────────────────────────

describe('armarMensajes', () => {
  it('alterna huésped y lodge, une seguidos y termina con el turno actual', () => {
    const filas = [
      fila({ contenido: 'Hola', ocurrio_at: min(0) }),
      fila({ contenido: '¿precio?', ocurrio_at: min(1) }),
      fila({ direccion: 'saliente', autor: 'bot', contenido: '¿Para qué fechas?', ocurrio_at: min(2) }),
    ];
    const h = armarMensajes(filas, 'el 12 de diciembre', 'whatsapp');
    expect(h.mensajes).toEqual([
      { role: 'user', content: 'Hola\n¿precio?' },
      { role: 'assistant', content: '¿Para qué fechas?' },
      { role: 'user', content: 'el 12 de diciembre' },
    ]);
    expect(h.delEquipo).toEqual([]);
  });

  it('incluye lo que escribió el equipo y lo reporta aparte', () => {
    const filas = [
      fila({ contenido: '¿Me mandan la cotización?', ocurrio_at: min(0) }),
      fila({ direccion: 'saliente', autor: 'reservaciones@canonegrolodge.com', contenido: 'Se la envío hoy a su correo.', ocurrio_at: min(5) }),
    ];
    const h = armarMensajes(filas, '¿ya la tienen?', 'whatsapp');
    expect(h.mensajes[1]).toEqual({ role: 'assistant', content: 'Se la envío hoy a su correo.' });
    expect(h.delEquipo).toHaveLength(1);
    expect(h.delEquipo[0].autor).toBe('reservaciones@canonegrolodge.com');
  });

  it('si el lodge escribió primero, arranca con una nota del huésped', () => {
    const filas = [fila({ direccion: 'saliente', autor: 'automatizacion', contenido: 'Gracias por reservar', ocurrio_at: min(0) })];
    const h = armarMensajes(filas, 'Hola, una consulta', 'whatsapp');
    expect(h.mensajes[0].role).toBe('user');
    expect(h.mensajes[1]).toEqual({ role: 'assistant', content: 'Gracias por reservar' });
  });

  it('marca los mensajes que llegaron por otro canal', () => {
    const filas = [fila({ tipo: 'instagram', contenido: 'Vi su post', ocurrio_at: min(0) })];
    const h = armarMensajes(filas, 'Hola', 'whatsapp');
    expect(h.mensajes[0].content).toBe('(por Instagram) Vi su post\nHola');
  });

  it('recorta lo más viejo cuando el historial es largo', () => {
    const filas = Array.from({ length: 80 }, (_, i) =>
      fila({ direccion: i % 2 ? 'saliente' : 'entrante', autor: i % 2 ? 'bot' : null, contenido: `m${i} ` + 'x'.repeat(400), ocurrio_at: min(i) }),
    );
    const h = armarMensajes(filas, 'último', 'whatsapp');
    const total = h.mensajes.reduce((s, m) => s + String(m.content).length, 0);
    expect(total).toBeLessThan(16_000);
    expect(h.mensajes[0].role).toBe('user');
    expect(String(h.mensajes[h.mensajes.length - 1].content)).toContain('último');
  });
});

// ── Contexto ────────────────────────────────────────────────────────────────────

const BASE_CTX: DatosContexto = {
  ahora: new Date('2026-11-12T03:40:00Z'),
  canal: 'whatsapp',
  nombre: 'Ana Pérez',
  tipo: 'huesped',
  empresa: null,
  pais: 'Canadá',
  etiquetas: ['importado ghl', 'birdwatcher'],
  idioma: 'en',
  primeraVez: false,
  reserva: null,
  estadiasAnteriores: 0,
  ultimaEstadia: null,
  oportunidad: null,
  notas: [],
  delEquipo: [],
  tareaPendiente: false,
};

describe('armarContexto', () => {
  it('trae hora de Costa Rica, canal, ficha e idioma', () => {
    const t = armarContexto(BASE_CTX);
    expect(t).toContain('miércoles 11 de noviembre de 2026');
    expect(t).toContain('9:40 p. m.');
    expect(t).toContain('WhatsApp');
    expect(t).toContain('se llama Ana Pérez');
    expect(t).toContain('Respondé en inglés');
    expect(t).toContain('birdwatcher');
    expect(t).not.toContain('importado ghl');
  });

  it('avisa que es una agencia', () => {
    expect(armarContexto({ ...BASE_CTX, tipo: 'agencia', empresa: 'Swiss Travel' })).toContain('aplicá lo que tu prompt dice para agencias');
  });

  it('describe la reserva activa y si está hospedado', () => {
    const t = armarContexto({
      ...BASE_CTX,
      reserva: { id: 'R-1', check_in: '2026-11-11T17:00:00Z', check_out: '2026-11-13T17:00:00Z', habitacion: 'Superior', adultos: 2, ninos: 1, estado: 'Book', momento: 'en_casa' },
    });
    expect(t).toContain('HUÉSPED CON RESERVA ACTIVA (está hospedado ahora)');
    expect(t).toContain('2 adultos y 1 niño');
  });

  it('cuenta lo que dijo el equipo, las notas y la tarea pendiente', () => {
    const t = armarContexto({
      ...BASE_CTX,
      notas: ['Cliente VIP'],
      delEquipo: [{ texto: 'Le envío la cotización hoy', autor: 'x@y', canal: 'WhatsApp', cuando: '2026-11-10T15:00:00Z' }],
      tareaPendiente: true,
      oportunidad: { nombre: 'Ana · 12-14 dic', pipeline: 'Ventas directas (huéspedes)', etapa: 'Cotización enviada' },
    });
    expect(t).toContain('«Cliente VIP»');
    expect(t).toContain('«Le envío la cotización hoy»');
    expect(t).toContain('ya tiene pendiente contestarle');
    expect(t).toContain('Cotización enviada');
  });
});

// ── Puertas ─────────────────────────────────────────────────────────────────────

const PUERTA: EntradaPuertas = {
  botEncendido: true,
  canales: { whatsapp: true, instagram: false, messenger: false },
  canal: 'whatsapp',
  etiquetas: [],
  pausadoHasta: null,
  respuestasRecientes: 0,
  ahora: T0,
};

describe('motivoSilencio', () => {
  it('deja pasar cuando todo está encendido', () => {
    expect(motivoSilencio(PUERTA)).toBeNull();
  });
  it('el interruptor general manda sobre todo', () => {
    expect(motivoSilencio({ ...PUERTA, botEncendido: false })).toBe('apagado');
  });
  it('los canales vienen apagados de fábrica', () => {
    expect(motivoSilencio({ ...PUERTA, canales: { whatsapp: false, instagram: false, messenger: false } })).toBe('canal_apagado');
    expect(motivoSilencio({ ...PUERTA, canal: 'instagram' })).toBe('canal_apagado');
  });
  it('etiquetas que silencian', () => {
    expect(tieneEtiquetaSilencio(['Bot Desactivado'])).toBe(true);
    expect(tieneEtiquetaSilencio(['stop_bot'])).toBe(true);
    expect(tieneEtiquetaSilencio(['STOP-BOT'])).toBe(true);
    expect(tieneEtiquetaSilencio(['huesped'])).toBe(false);
    expect(motivoSilencio({ ...PUERTA, etiquetas: ['stop bot'] })).toBe('etiqueta');
  });
  it('pausa del equipo vigente o vencida', () => {
    expect(motivoSilencio({ ...PUERTA, pausadoHasta: new Date(T0 + 3600_000).toISOString() })).toBe('pausado');
    expect(motivoSilencio({ ...PUERTA, pausadoHasta: new Date(T0 - 1).toISOString() })).toBeNull();
  });
  it('anti-bucle', () => {
    expect(motivoSilencio({ ...PUERTA, respuestasRecientes: 6 })).toBe('anti_bucle');
  });
});

// ── Red de seguridad del traspaso ────────────────────────────────────────────────

describe('prometeTraspaso', () => {
  it('detecta las promesas reales que nunca avisaron a nadie', () => {
    for (const t of [
      'Gracias por contactarnos. Traslado su consulta al Departamento de Reservaciones y Ventas, que le atenderá apenas sea posible.',
      'Voy a dar seguimiento de inmediato con el Departamento de Ventas y Reservaciones para confirmar disponibilidad.',
      'Ya quedó notificado el equipo de Ventas y Reservaciones para que le den respuesta hoy mismo.',
      'Con gusto, el equipo de reservaciones se pondrá en contacto directamente desde el correo oficial del lodge.',
      "I'll pass this along to our Sales and Reservations Department so they can confirm availability.",
      'You are very welcome! Our team will be in touch soon with the details.',
    ]) {
      expect(prometeTraspaso(t), t).toBe(true);
    }
  });
  it('no confunde respuestas normales', () => {
    for (const t of [
      'El check-in es a las 2 p.m. Si llega más temprano podemos guardarle el equipaje.',
      'Perfecto, puede reservar directo acá: https://reservations.orbebooking.com/Search/Init/O9KXc',
      'Desde La Fortuna son 1.5 a 2 horas. Para trasladarse no necesita 4x4.',
      'Tenemos habitación Estándar y Superior, ambas con desayuno incluido. ¿Cuántas personas serían?',
      'Con gusto.',
    ]) {
      expect(prometeTraspaso(t), t).toBe(false);
    }
  });
  it('leerTraspaso no confía en la entrada', () => {
    expect(leerTraspaso(null)).toEqual({ motivo: 'otro', resumen: '', urgente: false });
    expect(leerTraspaso({ motivo: 'agencia', resumen: ' X ', urgente: true })).toEqual({ motivo: 'agencia', resumen: 'X', urgente: true });
  });
});

describe('debePausar y nota de idioma', () => {
  it('pausa si cerró con "el equipo le contacta"; si siguió preguntando, sigue conversando', async () => {
    const { debePausar } = await import('./herramientas');
    expect(debePausar({ via: 'escalamiento' }, 'En breve le contactan.')).toBe(true);
    expect(debePausar({ via: 'escalamiento' }, '¿Me deja su nombre?')).toBe(true);
    expect(debePausar({ via: 'herramienta' }, 'Traslado su consulta al Departamento de Reservaciones y Ventas.')).toBe(true);
    expect(debePausar({ via: 'promesa' }, 'Traslado su consulta al Departamento.')).toBe(true);
    expect(debePausar({ via: 'promesa' }, 'Lo reviso con el Departamento. ¿Buscan solo hospedaje?')).toBe(false);
    // Thomas (30 nov): el bot pasó la consulta, le preguntó fechas y se pausó. Contestó y nadie le respondió.
    expect(
      debePausar(
        { via: 'herramienta' },
        'Esa información prefiero confirmársela con nuestro Departamento de Ventas. Mientras tanto, ¿me cuenta para qué fechas y cuántas personas estaría viendo su estadía?',
      ),
    ).toBe(false);
  });
  it('la nota de idioma va pegada al último mensaje solo en inglés', async () => {
    const { conNotaDeIdioma } = await import('./historial');
    const m = [{ role: 'user' as const, content: 'Does it have a fridge?' }];
    expect(String(conNotaDeIdioma(m, 'en')[0].content)).toContain('Reply only in English');
    expect(conNotaDeIdioma(m, 'es')).toBe(m);
    expect(m[0].content).toBe('Does it have a fridge?');
  });
});

describe('calcularEstadisticas', () => {
  it('cuenta respuestas, pases al equipo y personas por día de Costa Rica', async () => {
    const { calcularEstadisticas } = await import('./estadisticas');
    const ahora = new Date('2026-11-12T03:00:00Z'); // 11 nov, 9 p. m. en CR
    const r = calcularEstadisticas(
      [
        { created_at: '2026-11-12T02:00:00Z', enviado: true, agente_usado: 'ventas', transferir_a_ventas: false, contact_id: 'a', phone: null },
        { created_at: '2026-11-11T15:00:00Z', enviado: null, agente_usado: 'escalamiento', transferir_a_ventas: false, contact_id: 'b', phone: null },
        { created_at: '2026-11-10T15:00:00Z', enviado: true, agente_usado: 'ventas', transferir_a_ventas: true, contact_id: 'a', phone: null },
        { created_at: '2026-11-10T16:00:00Z', enviado: false, agente_usado: 'ventas', transferir_a_ventas: false, contact_id: 'c', phone: null },
        { created_at: '2026-10-01T16:00:00Z', enviado: true, agente_usado: 'ventas', transferir_a_ventas: false, contact_id: 'z', phone: null },
      ],
      ahora,
    );
    expect(r).toEqual({ respuestas: 3, alEquipo: 2, personas: 2, porDia: [0, 0, 0, 0, 0, 1, 2], sinEnviar: 1 });
  });
});


// ── Lo que pasó el 11 de noviembre (Dixie, el currículum y "Buenas noches esta bien") ──
//
// Lorena (equipo) le escribió a una candidata por su currículum para coordinar una llamada.
// WhatsApp mandó dos avisos "This message is currently unavailable.", la persona contestó
// y el bot viejo se metió dos veces ("No logro identificar a qué consulta se refiere",
// "¡Buenas noches! Sí, todo bien por acá. ¿En qué le puedo ayudar?").

describe('avisos de WhatsApp que no escribió la persona', () => {
  it('reconoce los avisos del sistema en inglés y español', () => {
    expect(esAvisoDeWhatsApp('This message is currently unavailable.')).toBe(true);
    expect(esAvisoDeWhatsApp('Waiting for this message. This may take a while.')).toBe(true);
    expect(esAvisoDeWhatsApp('This message was deleted')).toBe(true);
    expect(esAvisoDeWhatsApp('Este mensaje no está disponible.')).toBe(true);
    expect(esAvisoDeWhatsApp('Se eliminó este mensaje.')).toBe(true);
    expect(esAvisoDeWhatsApp('Esperando el mensaje. Esto puede tomar un tiempo.')).toBe(true);
    expect(esAvisoDeWhatsApp('Este mensaje no está disponible? me lo reenvía')).toBe(false);
    expect(esAvisoDeWhatsApp('Buenos días')).toBe(false);
  });
  it('no cuentan como mensaje ni para el turno ni para el historial', () => {
    expect(textoDeActividad({ contenido: 'This message is currently unavailable.', datos: {} })).toBeNull();
    const r = decidirRafaga([fila({ id: 'x', contenido: 'This message is currently unavailable.', ocurrio_at: min(0) })], 'x', T0 + 60_000);
    expect(r.responder).toBe(false);
  });
});

describe('equipoAtiende: una persona del equipo lleva la conversación', () => {
  const HORAS = 12;
  it('Lorena escribió desde la app (GHL) hace 33 minutos: el bot no se mete', () => {
    const filas = [
      fila({ direccion: 'saliente', autor: 'ghl', contenido: 'Me gustaría conversar con usted sobre el currículo', ocurrio_at: min(-33) }),
      fila({ id: 'e1', contenido: 'Buenos días me podia llamar tipo 4 y 40', ocurrio_at: min(0) }),
    ];
    expect(equipoAtiende(filas, T0, HORAS)).toBe(true);
  });
  it('cuenta aunque el bot haya contestado después (el equipo tomó la conversación)', () => {
    const filas = [
      fila({ direccion: 'saliente', autor: 'ghl', contenido: 'claro le regreso la llamada a las 4:40', ocurrio_at: min(-9 * 60) }),
      fila({ direccion: 'saliente', autor: 'bot', contenido: 'No logro identificar…', ocurrio_at: min(-8 * 60) }),
      fila({ id: 'e2', contenido: 'Buenas noches esta bien', ocurrio_at: min(0) }),
    ];
    expect(equipoAtiende(filas, T0, HORAS)).toBe(true);
  });
  it('alguien del panel (correo) o de la bandeja de Zernio también es el equipo', () => {
    expect(equipoAtiende([fila({ direccion: 'saliente', autor: 'reservaciones@canonegrolodge.com', ocurrio_at: min(-60) })], T0, HORAS)).toBe(true);
    expect(equipoAtiende([fila({ direccion: 'saliente', autor: 'zernio', ocurrio_at: min(-60) })], T0, HORAS)).toBe(true);
  });
  it('el bot, las automatizaciones y la IA de Meta no son el equipo', () => {
    for (const autor of ['bot', 'automatizacion', 'sistema', 'meta_ia', null]) {
      expect(equipoAtiende([fila({ direccion: 'saliente', autor, ocurrio_at: min(-10) })], T0, HORAS)).toBe(false);
    }
  });
  it('pasada la ventana, el bot vuelve a atender', () => {
    expect(equipoAtiende([fila({ direccion: 'saliente', autor: 'ghl', ocurrio_at: min(-13 * 60) })], T0, HORAS)).toBe(false);
  });
  it('con 0 horas está apagado', () => {
    expect(equipoAtiende([fila({ direccion: 'saliente', autor: 'ghl', ocurrio_at: min(-1) })], T0, 0)).toBe(false);
  });
});

describe('mensaje de ausencia de la app de WhatsApp Business (línea en coexistencia)', () => {
  const AUSENCIA =
    'Gracias por escribir al Hotel Natural Lodge Caño Negro. En este momento nuestro personal de reservaciones no se encuentra disponible. Tan pronto nos sea posible le estaremos contactando.';
  const entrante = () => fila({ id: 'in', contenido: 'Hola, ¿tienen espacio del 22 al 24 de abril?', ocurrio_at: min(0) });

  it('no corta la ráfaga: el bot igual contesta lo que la persona preguntó', () => {
    for (const ausencia of [
      fila({ id: 'aus', direccion: 'saliente', autor: 'automatizacion', contenido: 'Bienvenido', datos: { enviado_por: 'app_automatica' }, ocurrio_at: min(0.05) }),
      fila({ id: 'aus', direccion: 'saliente', autor: 'zernio', contenido: AUSENCIA, ocurrio_at: min(0.05) }),
    ]) {
      const r = decidirRafaga([entrante(), ausencia], 'in', T0 + 30_000);
      expect(r.responder && r.pendientes.map((f) => f.id)).toEqual(['in']);
    }
  });

  it('no cuenta como que el equipo lleva la conversación', () => {
    const filas = [fila({ direccion: 'saliente', autor: 'zernio', contenido: AUSENCIA, ocurrio_at: min(-60) }), entrante()];
    expect(equipoAtiende(filas, T0, 12)).toBe(false);
  });

  it('no aparece como algo que escribió el equipo', () => {
    const h = armarMensajes([entrante(), fila({ direccion: 'saliente', autor: 'zernio', contenido: AUSENCIA, ocurrio_at: min(0.05) })], 'gracias', 'whatsapp');
    expect(h.delEquipo).toEqual([]);
  });
});

describe('herramienta no_responder', () => {
  it('existe y las reglas le piden callar en despedidas y conversaciones del equipo', () => {
    expect(HERRAMIENTAS.map((h) => h.name)).toContain(HERRAMIENTA_SILENCIO);
    expect(REGLAS_SISTEMA).toContain(HERRAMIENTA_SILENCIO);
    expect(REGLAS_SISTEMA).not.toMatch(/despedida o un agradecimiento, contest/i);
  });
  it('leerSilencio no confía en la entrada', () => {
    expect(leerSilencio({ motivo: 'cierre', nota: '' })).toEqual({ motivo: 'cierre', nota: '' });
    expect(leerSilencio({ motivo: 'inventado' })).toEqual({ motivo: 'otro', nota: '' });
    expect(leerSilencio(null)).toEqual({ motivo: 'otro', nota: '' });
  });
});
