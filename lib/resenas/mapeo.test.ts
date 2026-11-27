import { describe, expect, it } from 'vitest';
import { calcularIndicadores, estrellasEfectivas, filaParaGuardar, normalizarResena } from './mapeo';

describe('normalizarResena', () => {
  it('lee una reseña de Facebook de la lista (recomendación, sin estrellas)', () => {
    const n = normalizarResena({
      id: '2693230894064065',
      platform: 'facebook',
      accountId: 'fb1',
      rating: null,
      recommendationType: 'positive',
      text: 'We were pleasantly surprised',
      created: '2020-01-31T00:34:50+0000',
      hasReply: false,
      reviewer: { id: '53', name: 'Karon Little', profileImage: 'https://foto' },
    });
    expect(n).toMatchObject({
      zernioId: '2693230894064065',
      plataforma: 'facebook',
      cuentaId: 'fb1',
      autor: 'Karon Little',
      calificacion: null,
      recomendacion: 'positive',
      publicadaAt: '2020-01-31T00:34:50.000Z',
      tieneRespuesta: false,
      datos: { recomendacion: 'positive', autor_id: '53' },
    });
  });

  it('lee un review.new de Google con respuesta', () => {
    const n = normalizarResena(
      { id: 'accounts/1/locations/2/reviews/3', platform: 'googlebusiness', rating: 5, text: '', reviewer: { name: 'Ana' }, createdAt: '2026-11-10T12:00:00Z', hasReply: true, reply: { text: '¡Gracias!', createdAt: '2026-11-10T15:00:00Z' } },
      { accountId: 'g1', platform: 'googlebusiness' },
    );
    expect(n).toMatchObject({ cuentaId: 'g1', calificacion: 5, texto: null, tieneRespuesta: true, respuesta: '¡Gracias!', respondidaAt: '2026-11-10T15:00:00.000Z' });
  });

  it('sin id no sirve', () => {
    expect(normalizarResena({ rating: 5 })).toBeNull();
  });
});

describe('estrellasEfectivas', () => {
  it('estrellas de Google o recomendación de Facebook', () => {
    expect(estrellasEfectivas({ calificacion: 3, datos: {} })).toBe(3);
    expect(estrellasEfectivas({ calificacion: null, datos: { recomendacion: 'positive' } })).toBe(5);
    expect(estrellasEfectivas({ calificacion: null, datos: { recomendacion: 'negative' } })).toBe(1);
    expect(estrellasEfectivas({ calificacion: null, datos: {} })).toBeNull();
  });
});

describe('filaParaGuardar', () => {
  const n = normalizarResena({ id: 'r1', platform: 'googlebusiness', accountId: 'g1', rating: 4, text: 'Lindo', created: '2026-11-01T00:00:00Z', hasReply: false })!;
  const conRespuesta = normalizarResena({ id: 'r1', platform: 'googlebusiness', accountId: 'g1', rating: 4, text: 'Lindo', created: '2026-11-01T00:00:00Z', hasReply: true, reply: { text: 'Gracias', created: '2026-11-02T00:00:00Z' } })!;
  const existente = (extra: Record<string, unknown> = {}) => ({ estado: 'pendiente' as const, respondida_at: null, respondida_por: null, respuesta: null, borrador_ia: null, datos: {}, eliminada_at: null, ...extra });

  it('nueva: pendiente', () => {
    expect(filaParaGuardar(n, null).estado).toBe('pendiente');
  });

  it('no pisa un borrador de la IA ni una ignorada', () => {
    expect(filaParaGuardar(n, existente({ estado: 'borrador_ia', borrador_ia: 'x' })).estado).toBe('borrador_ia');
    expect(filaParaGuardar(n, existente({ estado: 'ignorada' })).estado).toBe('ignorada');
  });

  it('respondida afuera del panel: respondida por "externo"', () => {
    const f = filaParaGuardar(conRespuesta, existente({ estado: 'borrador_ia', borrador_ia: 'x' }));
    expect(f).toMatchObject({ estado: 'respondida', respuesta: 'Gracias', respondida_por: 'externo', respondida_at: '2026-11-02T00:00:00.000Z' });
  });

  it('respondida desde el panel: conserva quién', () => {
    expect(filaParaGuardar(conRespuesta, existente({ estado: 'respondida', respondida_por: 'ia' })).respondida_por).toBe('ia');
  });

  it('si borraron la respuesta vuelve a pendiente, salvo que se acabe de publicar', () => {
    const ahora = Date.parse('2026-11-11T12:00:00Z');
    const vieja = filaParaGuardar(n, existente({ estado: 'respondida', respondida_at: '2026-11-05T00:00:00Z', respondida_por: 'ana@lodge.com', respuesta: 'Gracias' }), ahora);
    expect(vieja).toMatchObject({ estado: 'pendiente', respuesta: null, respondida_por: null });
    const recien = filaParaGuardar(n, existente({ estado: 'respondida', respondida_at: '2026-11-11T11:55:00Z', respondida_por: 'ana@lodge.com' }), ahora);
    expect(recien.estado).toBeUndefined(); // no toca el estado
  });

  it('una reseña eliminada que vuelve queda pendiente', () => {
    expect(filaParaGuardar(n, existente({ estado: 'ignorada', eliminada_at: '2026-11-03T00:00:00Z' }))).toMatchObject({ estado: 'pendiente', eliminada_at: null });
  });
});

describe('calcularIndicadores', () => {
  it('promedio, distribución, % respondidas, tiempo de respuesta y tendencia', () => {
    const ahora = new Date('2026-11-11T12:00:00Z');
    const i = calcularIndicadores(
      [
        { calificacion: 5, estado: 'respondida', publicada_at: '2026-11-01T00:00:00Z', respondida_at: '2026-11-01T10:00:00Z', datos: {}, eliminada_at: null },
        { calificacion: 4, estado: 'respondida', publicada_at: '2026-10-01T00:00:00Z', respondida_at: '2026-10-02T06:00:00Z', datos: {}, eliminada_at: null },
        { calificacion: 2, estado: 'borrador_ia', publicada_at: '2026-10-15T00:00:00Z', respondida_at: null, datos: {}, eliminada_at: null },
        { calificacion: null, estado: 'pendiente', publicada_at: '2020-01-31T00:00:00Z', respondida_at: null, datos: { recomendacion: 'positive' }, eliminada_at: null },
        { calificacion: 1, estado: 'ignorada', publicada_at: '2026-11-02T00:00:00Z', respondida_at: null, datos: {}, eliminada_at: '2026-11-03T00:00:00Z' },
      ],
      ahora,
    );
    expect(i.total).toBe(4);
    expect(i.promedio).toBeCloseTo(11 / 3);
    expect(i.distribucion).toEqual({ 1: 0, 2: 1, 3: 0, 4: 1, 5: 1 });
    expect(i.recomiendan).toBe(1);
    expect(i.porcentajeRespondidas).toBe(50);
    expect(i.horasRespuesta).toBe(20); // mediana de 10 h y 30 h
    expect(i.pendientes).toBe(1);
    expect(i.borradores).toBe(1);
    expect(i.tendencia.map((t) => t.mes)).toEqual(['2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11']);
    // Por la hora de Costa Rica, 2026-11-01T00:00Z cae el 31 de octubre: octubre = 2★ y 5★.
    expect(i.tendencia[4]).toEqual({ mes: '2026-10', cantidad: 2, promedio: 3.5 });
  });

  it('sin reseñas no inventa números', () => {
    const i = calcularIndicadores([]);
    expect(i.promedio).toBeNull();
    expect(i.porcentajeRespondidas).toBeNull();
    expect(i.horasRespuesta).toBeNull();
  });
});
