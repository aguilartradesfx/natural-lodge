import { describe, expect, it } from 'vitest';
import { quitarNotasInternas } from './notas';

describe('quitarNotasInternas: lo que el modelo se dice a sí mismo no sale', () => {
  it('los tres casos reales', () => {
    // 2-dic, Instagram: todo el mensaje era la nota.
    expect(quitarNotasInternas('El nombre "Wild by Nature" sugiere que podría tratarse de una agencia u operador. Voy a derivar la consulta sin hacer más preguntas, según el protocolo.')).toEqual({
      texto: '',
      quitadas: ['El nombre "Wild by Nature" sugiere que podría tratarse de una agencia u operador. Voy a derivar la consulta sin hacer más preguntas, según el protocolo.'],
    });
    // 13-dic, WhatsApp.
    expect(quitarNotasInternas('Voy a llamar a la herramienta para registrar la consulta y pasarla al equipo, ya que no tengo datos de pesca deportiva cargados.').texto).toBe('');
    // 16-dic, WhatsApp: la nota arriba y la respuesta abajo.
    expect(quitarNotasInternas("I'll reply in English since that's how she wrote.\n\nHi Sarah! Thanks for reaching out — yes, our restaurant is open to non-guests.").texto).toBe(
      'Hi Sarah! Thanks for reaching out — yes, our restaurant is open to non-guests.',
    );
  });

  it('otras formas de la misma nota', () => {
    for (const nota of [
      'The guest is asking about prices, so I will call registrar_consulta.',
      'Respondo en español porque el huésped escribió en español.',
      'Llamo a pasar_al_equipo con el resumen.',
      'Según las instrucciones del sistema, no debo inventar precios.',
      'Let me use the tool to hand this over.',
    ]) {
      expect(quitarNotasInternas(nota).texto, nota).toBe('');
    }
  });

  it('las respuestas normales quedan intactas', () => {
    for (const ok of [
      'Voy a pasar su consulta al Departamento de Ventas y Reservaciones para que le confirmen la disponibilidad.',
      "I'll check on that for you since it's not something I can confirm myself.",
      'Thank you for all these details, Norman and Yang Yue! Since there is quite a bit to confirm, I passed it to our team.',
      '¡Hola! Qué lindo plan en familia. Como es este fin de semana, estoy confirmando con el Departamento de Ventas y Reservaciones.',
      'Hi! Breakfast is served from 7:00 to 9:00 AM.\n\nLunch:\n12:00 – 2:00 PM',
      'El tour en bote sale a las 6:00 a. m. y dura unas dos horas.',
    ]) {
      expect(quitarNotasInternas(ok), ok).toEqual({ texto: ok, quitadas: [] });
    }
  });
});

describe('esSaludo', () => {
  it('saludos solos, en español e inglés', async () => {
    const { esSaludo } = await import('./notas');
    for (const s of ['Buenos dias', 'Buenos días!', 'hola', 'Hola buenas tardes', 'Buenas', 'Hi', 'Hello there', 'Good morning', 'Buenas noches 🙂']) expect(esSaludo(s), s).toBe(true);
    for (const s of ['Perfecto, muchas gracias', 'Hola, ¿tienen disponibilidad para el 14 de enero para dos personas?', 'ok', '', 'Que tenga buen día']) expect(esSaludo(s), s).toBe(false);
  });
});
