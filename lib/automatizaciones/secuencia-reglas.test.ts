import { describe, expect, it } from 'vitest';
import {
  SECUENCIA_POR_DEFECTO,
  configSecuencia,
  decidirPaso,
  normalizarAsunto,
  pasoInicialPorHistorial,
  primerEnvio,
  primeraRespuesta,
  puedeInscribirse,
  siguienteProgramacion,
  type MensajeHistorial,
} from './secuencia-reglas';

const DIA = 86_400_000;
const cfg = configSecuencia({});
const ahora = new Date('2026-11-11T15:00:00Z');

describe('configSecuencia', () => {
  it('sin config usa la de GHL: 4 correos a 0/7/7/7 y 3 días al final', () => {
    expect(cfg.pasos.map((p) => p.esperar_dias)).toEqual([0, 7, 7, 7]);
    expect(cfg.etiqueta).toBe('secuencia-prospeccion');
    expect(cfg.excluir_etiqueta).toBe('duplicado-revisar');
    expect(cfg.dias_espera_final).toBe(3);
  });

  it('sanea números y descarta pasos vacíos', () => {
    const c = configSecuencia({ pasos: [{ plantilla: 'A', esperar_dias: '5' }, { plantilla: '' }, { plantilla: 'B', esperar_dias: 500 }], max_por_dia: 0 });
    expect(c.pasos).toEqual([
      { plantilla: 'A', esperar_dias: 5 },
      { plantilla: 'B', esperar_dias: 90 },
    ]);
    expect(c.max_por_dia).toBe(1);
  });
});

describe('puedeInscribirse', () => {
  const ok = { email: 'a@x.com', dnd: false, etiquetas: ['b2b-agent', 'Secuencia-Prospeccion'] };
  it('con la etiqueta, correo y sin no contactar', () => {
    expect(puedeInscribirse(ok, cfg)).toEqual({ ok: true });
  });
  it('no entra sin la etiqueta, con duplicado-revisar, en no contactar o sin correo', () => {
    expect(puedeInscribirse({ ...ok, etiquetas: ['b2b-agent'] }, cfg).ok).toBe(false);
    expect(puedeInscribirse({ ...ok, etiquetas: [...ok.etiquetas, 'duplicado-revisar'] }, cfg)).toEqual({ ok: false, motivo: 'Tiene la etiqueta «duplicado-revisar»' });
    expect(puedeInscribirse({ ...ok, dnd: true }, cfg).ok).toBe(false);
    expect(puedeInscribirse({ ...ok, email: null }, cfg).ok).toBe(false);
  });
});

describe('pasoInicialPorHistorial (no repetir lo que ya mandó GHL)', () => {
  const asuntos = ['A different side of Costa Rica for your clients', 'Following up — Caño Negro Lodge', null, null];

  it('sin historial empieza en el Correo 1', () => {
    expect(pasoInicialPorHistorial(asuntos, [])).toEqual({ paso: 0, ultimoEnvio: null });
  });

  it('si ya recibió el 1 y el 2, empieza en el 3 y recuerda cuándo salió el 2', () => {
    const r = pasoInicialPorHistorial(asuntos, [
      { asunto: 'A different side of Costa Rica for your clients', at: '2026-10-01T14:00:00Z' },
      { asunto: 'Following up — Caño Negro Lodge ', at: '2026-10-08T14:00:00Z' },
      { asunto: 'Otra cosa', at: '2026-10-09T14:00:00Z' },
    ]);
    expect(r).toEqual({ paso: 2, ultimoEnvio: '2026-10-08T14:00:00Z' });
  });

  it('cuenta solo los pasos seguidos desde el primero', () => {
    expect(pasoInicialPorHistorial(asuntos, [{ asunto: 'Following up — Caño Negro Lodge', at: '2026-10-08T14:00:00Z' }]).paso).toBe(0);
  });

  it('normaliza Re:/Fwd:, mayúsculas y espacios', () => {
    expect(normalizarAsunto('RE: Fwd:  Following   up')).toBe('following up');
  });
});

describe('programación', () => {
  it('el primer correo sale apenas entra', () => {
    expect(primerEnvio(0, null, cfg, ahora).getTime()).toBe(ahora.getTime());
  });

  it('quien ya recibió correos sigue con la espera desde el último', () => {
    const t = primerEnvio(2, '2026-11-08T15:00:00Z', cfg, ahora);
    expect(t.toISOString()).toBe(new Date(Date.parse('2026-11-08T15:00:00Z') + 7 * DIA).toISOString());
    // Si esa espera ya pasó, sale hoy.
    expect(primerEnvio(2, '2026-10-01T15:00:00Z', cfg, ahora).getTime()).toBe(ahora.getTime());
  });

  it('después de cada correo, 7 días; después del último, 3 días abierta', () => {
    expect(siguienteProgramacion(0, ahora, cfg)).toEqual({ paso: 1, proximoAt: new Date(ahora.getTime() + 7 * DIA) });
    expect(siguienteProgramacion(2, ahora, cfg)).toEqual({ paso: 3, proximoAt: new Date(ahora.getTime() + 7 * DIA) });
    expect(siguienteProgramacion(3, ahora, cfg)).toEqual({ paso: 4, proximoAt: new Date(ahora.getTime() + 3 * DIA) });
  });

  it('decidirPaso', () => {
    const antes = new Date(ahora.getTime() - 1000).toISOString();
    const despues = new Date(ahora.getTime() + 1000).toISOString();
    expect(decidirPaso({ paso: 0, proximo_at: antes }, cfg, ahora)).toBe('enviar');
    expect(decidirPaso({ paso: 1, proximo_at: despues }, cfg, ahora)).toBe('esperar');
    expect(decidirPaso({ paso: 4, proximo_at: despues }, cfg, ahora)).toBe('esperar');
    expect(decidirPaso({ paso: 4, proximo_at: antes }, cfg, ahora)).toBe('completar');
    expect(decidirPaso({ paso: 0, proximo_at: null }, cfg, ahora)).toBe('enviar');
  });

  it('los defectos exportados son los de GHL', () => {
    expect(SECUENCIA_POR_DEFECTO.pasos).toHaveLength(4);
  });
});

describe('primeraRespuesta (lo que detiene la secuencia)', () => {
  const inscrito = '2026-11-01T12:00:00Z';
  const m = (o: Partial<MensajeHistorial>): MensajeHistorial => ({ id: 'x', tipo: 'correo', direccion: 'entrante', ocurrio_at: '2026-11-03T12:00:00Z', asunto: 'Re: Following up', texto: 'Sounds interesting, send rates', ...o });

  it('una respuesta real después de entrar la detiene', () => {
    expect(primeraRespuesta(inscrito, [m({ id: 'r1' })])?.id).toBe('r1');
  });

  it('ignora lo anterior a la inscripción y lo saliente', () => {
    expect(primeraRespuesta(inscrito, [m({ ocurrio_at: '2026-10-30T12:00:00Z' }), m({ direccion: 'saliente' })])).toBeNull();
  });

  it('ignora las respuestas automáticas (fuera de oficina)', () => {
    const ooo = m({ id: 'ooo', asunto: 'Automatic reply: Following up', texto: 'I am currently out of the office until Monday.' });
    const real = m({ id: 'real', ocurrio_at: '2026-11-05T12:00:00Z' });
    expect(primeraRespuesta(inscrito, [ooo])).toBeNull();
    expect(primeraRespuesta(inscrito, [ooo, real])?.id).toBe('real');
  });

  it('un WhatsApp de la agencia también cuenta como respuesta', () => {
    expect(primeraRespuesta(inscrito, [m({ id: 'wa', tipo: 'whatsapp', asunto: null, texto: 'Hola!' })])?.id).toBe('wa');
  });

  it('una nota o un comentario no cuentan', () => {
    expect(primeraRespuesta(inscrito, [m({ tipo: 'nota' }), m({ tipo: 'comentario' })])).toBeNull();
  });
});
