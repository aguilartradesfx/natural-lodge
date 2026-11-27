import { describe, expect, it } from 'vitest';
import { agregarFirma, construirPromptResena, datosDelLodge, decidirRespuestaIa } from './ia';

const AJUSTES = { activa: true, modo: 'auto' as const, minimo_estrellas_auto: 4 };

describe('decidirRespuestaIa (auto vs borrador por estrellas)', () => {
  it('apagada: no hace nada', () => {
    expect(decidirRespuestaIa({ ...AJUSTES, activa: false }, 5)).toBe('nada');
  });

  it('modo borrador: siempre borrador', () => {
    expect(decidirRespuestaIa({ ...AJUSTES, modo: 'borrador' }, 5)).toBe('borrador');
  });

  it('modo auto: publica sola desde el mínimo de estrellas', () => {
    expect(decidirRespuestaIa(AJUSTES, 5)).toBe('auto');
    expect(decidirRespuestaIa(AJUSTES, 4)).toBe('auto');
    expect(decidirRespuestaIa(AJUSTES, 3)).toBe('borrador');
    expect(decidirRespuestaIa({ ...AJUSTES, minimo_estrellas_auto: 5 }, 4)).toBe('borrador');
  });

  it('las bajas siempre van a borrador, aunque el mínimo esté mal puesto', () => {
    expect(decidirRespuestaIa({ ...AJUSTES, minimo_estrellas_auto: 1 }, 3)).toBe('borrador');
    expect(decidirRespuestaIa({ ...AJUSTES, minimo_estrellas_auto: 1 }, 1)).toBe('borrador');
    expect(decidirRespuestaIa({ ...AJUSTES, minimo_estrellas_auto: 1 }, 4)).toBe('auto');
  });

  it('sin estrellas conocidas: borrador', () => {
    expect(decidirRespuestaIa(AJUSTES, null)).toBe('borrador');
  });
});

const PROMPT_SOPORTE = `Eres María.
═══════════════════════════════════════
INFO DEL LODGE (úsala cuando la pregunten, no la recites)
═══════════════════════════════════════

UBICACIÓN: Refugio de Vida Silvestre Caño Negro.

TOURS (operados por BirdLens):
- Birding Expedition (3h) y Wetlands Explorer (2h).

WIFI (compartir SOLO si lo piden explícitamente):
- Greenhouse / Hummingbird34
- Forest / Natural99

PAGOS: tarjeta vía web.

═══════════════════════════════════════
RESERVAS NUEVAS Y EXTENSIONES
═══════════════════════════════════════
Si el huésped quiere RESERVAR…`;

describe('datosDelLodge', () => {
  it('toma la sección INFO DEL LODGE y saca las contraseñas del WiFi', () => {
    const d = datosDelLodge(PROMPT_SOPORTE);
    expect(d).toContain('UBICACIÓN: Refugio de Vida Silvestre Caño Negro.');
    expect(d).toContain('Birding Expedition');
    expect(d).toContain('PAGOS: tarjeta vía web.');
    expect(d).not.toMatch(/Hummingbird34|Natural99|WIFI/);
    expect(d).not.toContain('RESERVAR');
  });

  it('sin la sección, usa los datos básicos', () => {
    expect(datosDelLodge('otro prompt')).toContain('Caño Negro');
    expect(datosDelLodge(null)).toContain('Caño Negro');
  });
});

describe('construirPromptResena', () => {
  const base = { plataforma: 'googlebusiness', autor: 'Nicole Jordi', publicada_at: '2026-11-01T10:00:00.000Z', datos: {} };

  it('pide el idioma de la reseña, usa los datos del lodge y las indicaciones del equipo', () => {
    const p = construirPromptResena({
      resena: { ...base, calificacion: 5, texto: 'Natur pur. Eine super Bootstour mit Jimmy.' },
      datosLodge: 'UBICACIÓN: Caño Negro',
      instrucciones: 'Mencioná la temporada de aves migratorias.',
    });
    expect(p.system).toContain('MISMO idioma de la reseña');
    expect(p.system).toContain('UBICACIÓN: Caño Negro');
    expect(p.system).toContain('Mencioná la temporada de aves migratorias.');
    expect(p.system).toContain('invitá a volver');
    expect(p.system).not.toContain('pedí disculpas');
    const u = JSON.parse(p.usuario);
    expect(u).toMatchObject({ red: 'Google', estrellas: 5, autor: 'Nicole Jordi', fecha: '2026-11-01', resena: 'Natur pur. Eine super Bootstour mit Jimmy.' });
  });

  it('una reseña baja pide disculpas y ofrece conversarlo en privado', () => {
    const p = construirPromptResena({ resena: { ...base, calificacion: 2, texto: 'Mucho calor y el aire no servía.' }, datosLodge: 'x' });
    expect(p.system).toContain('pedí disculpas');
    expect(p.system).toContain('mensaje privado');
  });

  it('Facebook sin estrellas: "no recomienda" cuenta como baja', () => {
    const p = construirPromptResena({ resena: { ...base, plataforma: 'facebook', calificacion: null, texto: 'No lo recomiendo', datos: { recomendacion: 'negative' } }, datosLodge: 'x' });
    expect(p.system).toContain('pedí disculpas');
    expect(JSON.parse(p.usuario)).toMatchObject({ red: 'Facebook', recomienda: false, estrellas: null });
  });

  it('sin texto, lo dice', () => {
    const p = construirPromptResena({ resena: { ...base, calificacion: 5, texto: null }, datosLodge: 'x' });
    expect(JSON.parse(p.usuario).resena).toBe('(sin texto, solo la calificación)');
  });
});

describe('agregarFirma', () => {
  it('la agrega una sola vez', () => {
    expect(agregarFirma('¡Gracias, Nicole!', '— El equipo de Natural Lodge Caño Negro')).toBe('¡Gracias, Nicole!\n\n— El equipo de Natural Lodge Caño Negro');
    expect(agregarFirma('¡Gracias!\n\n— El equipo', '— El equipo')).toBe('¡Gracias!\n\n— El equipo');
    expect(agregarFirma('  ¡Gracias!  ', '')).toBe('¡Gracias!');
  });
});
