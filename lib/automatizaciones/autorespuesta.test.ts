import { describe, expect, it } from 'vitest';
import { esRespuestaAutomatica, pideBaja } from './autorespuesta';

describe('esRespuestaAutomatica', () => {
  it.each([
    ['Automatic reply: Following up — Caño Negro Lodge', ''],
    ['Auto-Reply: A different side of Costa Rica', ''],
    ['Out of Office: Re: Following up', ''],
    ['OOO until Nov 20', ''],
    ['Respuesta automática: Following up', ''],
    ['Fuera de la oficina', ''],
    ['Undeliverable: Following up', ''],
    ['Re: Following up', 'Thank you for your email. I am currently out of the office and will return on November 18.'],
    ['Re: Following up', "I'm away on vacation with limited access to email."],
    ['Re: Following up', 'This is an automated response. Please do not reply to this email.'],
    ['RE: Seguimiento', 'Estoy fuera de la oficina hasta el lunes.'],
  ])('detecta «%s» %s', (asunto, texto) => {
    expect(esRespuestaAutomatica({ asunto, texto })).toBe(true);
  });

  it('por las cabeceras', () => {
    expect(esRespuestaAutomatica({ asunto: 'Re: hi', texto: 'ok', cabeceras: { 'Auto-Submitted': 'auto-replied' } })).toBe(true);
    expect(esRespuestaAutomatica({ asunto: 'Re: hi', texto: 'ok', cabeceras: { 'Auto-Submitted': 'no' } })).toBe(false);
    expect(esRespuestaAutomatica({ asunto: 'Re: hi', cabeceras: { Precedence: 'auto_reply' } })).toBe(true);
  });

  it('por el remitente', () => {
    expect(esRespuestaAutomatica({ de: 'MAILER-DAEMON@mail.example.com' })).toBe(true);
    expect(esRespuestaAutomatica({ de: 'noreply@agency.com', asunto: 'Re: hi' })).toBe(true);
  });

  it.each([
    ['Re: Following up — Caño Negro Lodge', 'Hi! Yes, please send me your agent rate sheet. We have a group in March.'],
    ['Re: A different side of Costa Rica', 'Thanks for reaching out. I will be in Costa Rica in January, can we meet?'],
    ['Re: Following up', 'send it'],
    ['RE: Seguimiento', 'Hola, sí nos interesa. ¿Tienen tarifas para agencias?'],
  ])('una respuesta real no es automática: «%s»', (asunto, texto) => {
    expect(esRespuestaAutomatica({ asunto, texto })).toBe(false);
  });

  it('sin nada que revisar cuenta como respuesta real (mejor detenerse)', () => {
    expect(esRespuestaAutomatica({})).toBe(false);
  });

  it('una respuesta real que cita un fuera de oficina viejo más abajo sigue siendo real', () => {
    const texto = `Yes, send it please.\n${'x'.repeat(1300)}\n> I am currently out of the office`;
    expect(esRespuestaAutomatica({ asunto: 'Re: hi', texto })).toBe(false);
  });
});

describe('pideBaja', () => {
  it('detecta pedidos de no recibir más', () => {
    expect(pideBaja({ texto: 'Please remove me from your list' })).toBe(true);
    expect(pideBaja({ asunto: 'Unsubscribe' })).toBe(true);
    expect(pideBaja({ texto: 'Stop emailing me' })).toBe(true);
    expect(pideBaja({ texto: 'Quiero darme de baja' })).toBe(true);
  });
  it('no confunde una respuesta normal', () => {
    expect(pideBaja({ texto: 'Send it, thanks!' })).toBe(false);
  });
});
