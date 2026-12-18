import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({ crear: vi.fn() }));
vi.mock('@/lib/anthropic', () => ({ anthropic: { messages: { create: m.crear } }, ANTHROPIC_MODEL: 'modelo', NO_THINKING: { type: 'disabled' } }));

import { correrAgente } from './agente';

const USO = { input_tokens: 10, output_tokens: 5, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 };
const vuelta = (content: unknown[], stop_reason: string) => ({ content, stop_reason, usage: USO });
const traspaso = { type: 'tool_use', id: 't1', name: 'pasar_al_equipo', input: { motivo: 'agencia', resumen: 'Foto de un ave', urgente: false } };

beforeEach(() => {
  vi.clearAllMocks();
  m.crear.mockReset();
});

describe('correrAgente: notas internas', () => {
  it('si junto a la herramienta solo escribió una nota, la nota no sale y se pide la respuesta de verdad', async () => {
    m.crear
      .mockResolvedValueOnce(vuelta([{ type: 'text', text: 'El nombre "Wild by Nature" sugiere que podría tratarse de una agencia u operador. Voy a derivar la consulta sin hacer más preguntas, según el protocolo.' }, traspaso], 'tool_use'))
      .mockResolvedValueOnce(vuelta([{ type: 'text', text: 'That is a Montezuma oropendola! Great shot. I passed your message to our team.' }], 'end_turn'));
    const r = await correrAgente({ promptAgente: 'p', contexto: 'c', mensajes: [{ role: 'user', content: 'x' }] });
    expect(m.crear).toHaveBeenCalledTimes(2);
    expect(r.texto).toBe('That is a Montezuma oropendola! Great shot. I passed your message to our team.');
    expect(r.texto).not.toContain('protocolo');
    expect(r.notas).toHaveLength(1);
    expect(r.traspaso).toMatchObject({ motivo: 'agencia', via: 'herramienta' });
  });

  it('una nota arriba de la respuesta se saca y la respuesta queda', async () => {
    m.crear.mockResolvedValueOnce(vuelta([{ type: 'text', text: "I'll reply in English since that's how she wrote.\n\nHi Sarah! Yes, our restaurant is open to non-guests." }], 'end_turn'));
    const r = await correrAgente({ promptAgente: 'p', contexto: 'c', mensajes: [{ role: 'user', content: 'x' }] });
    expect(r.texto).toBe('Hi Sarah! Yes, our restaurant is open to non-guests.');
    expect(r.notas).toEqual(["I'll reply in English since that's how she wrote."]);
  });

  it('una respuesta normal junto a la herramienta sale como siempre, en una sola vuelta', async () => {
    m.crear.mockResolvedValueOnce(vuelta([{ type: 'text', text: 'Le paso su consulta al equipo de reservaciones.' }, traspaso], 'tool_use'));
    const r = await correrAgente({ promptAgente: 'p', contexto: 'c', mensajes: [{ role: 'user', content: 'x' }] });
    expect(m.crear).toHaveBeenCalledTimes(1);
    expect(r.texto).toBe('Le paso su consulta al equipo de reservaciones.');
    expect(r.notas).toEqual([]);
  });
});

describe('correrAgente: un saludo no queda sin respuesta', () => {
  const callar = (motivo: string) => ({ type: 'tool_use', id: 's1', name: 'no_responder', input: { motivo, nota: '' } });

  it('si calla "sin contenido" ante un saludo, se le pide que salude', async () => {
    m.crear
      .mockResolvedValueOnce(vuelta([callar('sin_contenido')], 'tool_use'))
      .mockResolvedValueOnce(vuelta([{ type: 'text', text: 'Buenos días, Diego. Soy María del Natural Lodge Caño Negro. ¿En qué le puedo ayudar?' }], 'end_turn'));
    const r = await correrAgente({ promptAgente: 'p', contexto: 'c', mensajes: [{ role: 'user', content: 'Buenos dias' }] });
    expect(m.crear).toHaveBeenCalledTimes(2);
    expect(r.silencio).toBeNull();
    expect(r.texto).toContain('Buenos días, Diego');
  });

  it('un cierre ("Perfecto, gracias") sigue sin respuesta', async () => {
    m.crear.mockResolvedValueOnce(vuelta([callar('cierre')], 'tool_use'));
    const r = await correrAgente({ promptAgente: 'p', contexto: 'c', mensajes: [{ role: 'user', content: 'Perfecto, muchas gracias' }] });
    expect(m.crear).toHaveBeenCalledTimes(1);
    expect(r.silencio).toMatchObject({ motivo: 'cierre' });
  });

  it('si insiste en callar, se respeta (no se pregunta dos veces)', async () => {
    m.crear.mockResolvedValueOnce(vuelta([callar('sin_contenido')], 'tool_use')).mockResolvedValueOnce(vuelta([callar('sin_contenido')], 'tool_use'));
    const r = await correrAgente({ promptAgente: 'p', contexto: 'c', mensajes: [{ role: 'user', content: 'Hola' }] });
    expect(m.crear).toHaveBeenCalledTimes(2);
    expect(r.silencio).toMatchObject({ motivo: 'sin_contenido' });
  });
});
