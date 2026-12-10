import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { firmaResendValida } from './firma';

const SECRETO_CRUDO = Buffer.from('clave-de-prueba-de-32-bytes-1234');
const SECRETO = `whsec_${SECRETO_CRUDO.toString('base64')}`;
const CUERPO = '{"type":"email.received","data":{"email_id":"e1"}}';
const AHORA = 1_765_400_000;

function firmar(id: string, ts: number, cuerpo: string, clave = SECRETO_CRUDO) {
  return `v1,${createHmac('sha256', clave).update(`${id}.${ts}.${cuerpo}`).digest('base64')}`;
}

const cabeceras = (h: Record<string, string>) => new Headers(h);

describe('firmaResendValida (esquema Svix)', () => {
  it('acepta una firma correcta y reciente', () => {
    const h = cabeceras({ 'svix-id': 'msg_1', 'svix-timestamp': String(AHORA), 'svix-signature': firmar('msg_1', AHORA, CUERPO) });
    expect(firmaResendValida(CUERPO, h, SECRETO, AHORA)).toBe(true);
  });

  it('acepta si alguna de varias firmas coincide (rotación del secreto)', () => {
    const buena = firmar('msg_1', AHORA, CUERPO);
    const otra = firmar('msg_1', AHORA, CUERPO, Buffer.from('otra-clave'));
    const h = cabeceras({ 'svix-id': 'msg_1', 'svix-timestamp': String(AHORA), 'svix-signature': `${otra} ${buena}` });
    expect(firmaResendValida(CUERPO, h, SECRETO, AHORA)).toBe(true);
  });

  it('rechaza un cuerpo cambiado, un secreto distinto o cabeceras faltantes', () => {
    const h = cabeceras({ 'svix-id': 'msg_1', 'svix-timestamp': String(AHORA), 'svix-signature': firmar('msg_1', AHORA, CUERPO) });
    expect(firmaResendValida(CUERPO.replace('e1', 'e2'), h, SECRETO, AHORA)).toBe(false);
    expect(firmaResendValida(CUERPO, h, `whsec_${Buffer.from('otra').toString('base64')}`, AHORA)).toBe(false);
    expect(firmaResendValida(CUERPO, cabeceras({ 'svix-id': 'msg_1' }), SECRETO, AHORA)).toBe(false);
    expect(firmaResendValida(CUERPO, h, '', AHORA)).toBe(false);
  });

  it('rechaza un evento viejo o del futuro (más de 5 minutos)', () => {
    const viejo = AHORA - 6 * 60;
    const h = cabeceras({ 'svix-id': 'msg_1', 'svix-timestamp': String(viejo), 'svix-signature': firmar('msg_1', viejo, CUERPO) });
    expect(firmaResendValida(CUERPO, h, SECRETO, AHORA)).toBe(false);
    const futuro = AHORA + 6 * 60;
    const h2 = cabeceras({ 'svix-id': 'msg_1', 'svix-timestamp': String(futuro), 'svix-signature': firmar('msg_1', futuro, CUERPO) });
    expect(firmaResendValida(CUERPO, h2, SECRETO, AHORA)).toBe(false);
  });
});
