import { describe, expect, it } from 'vitest';
import { armarEstadoCorreo, type DominioResend } from './estado-reglas';

const ENVIO: DominioResend = { id: 'd1', name: 'canonegrocostarica.com', status: 'verified', capabilities: { sending: 'enabled', receiving: 'disabled' } };
const RECEPCION: DominioResend = {
  id: 'd2',
  name: 'mail.canonegrocostarica.com',
  status: 'not_started',
  capabilities: { sending: 'disabled', receiving: 'enabled' },
  records: [
    { record: 'DKIM', name: 'resend._domainkey.mail', type: 'TXT', value: 'p=MIG', status: 'not_started' },
    { record: 'Receiving', name: 'mail', type: 'MX', value: 'receive.forge.rmta.net', priority: 10, status: 'verified' },
  ],
};
const URL = 'https://panel/api/webhooks/resend';
const WEBHOOK = { id: 'w1', endpoint: URL, events: ['email.received', 'email.bounced', 'email.complained'], status: 'enabled' };

const base = {
  clave: true,
  desde: 'reservaciones@canonegrocostarica.com',
  responderA: 'reservaciones@canonegrolodge.com',
  copiaA: null,
  secreto: true,
  dominios: [ENVIO, RECEPCION],
  webhooks: [WEBHOOK],
  urlWebhook: URL,
  error: null,
};

describe('armarEstadoCorreo', () => {
  it('envío listo, recepción esperando DNS: muestra solo los registros que faltan', () => {
    const e = armarEstadoCorreo(base);
    expect(e.envio).toEqual({ dominio: 'canonegrocostarica.com', verificado: true });
    expect(e.recepcion).toMatchObject({ dominio: 'mail.canonegrocostarica.com', verificada: false });
    expect(e.recepcion?.faltan).toEqual([{ tipo: 'TXT', nombre: 'resend._domainkey.mail', valor: 'p=MIG', prioridad: null }]);
    expect(e.respuestasEntran).toBe(false);
    expect(e.webhook).toEqual({ registrado: true, activo: true, faltan: [] });
  });

  it('las respuestas entran por Resend cuando "responder a" es del dominio de recepción verificado', () => {
    const e = armarEstadoCorreo({
      ...base,
      responderA: 'reservaciones@mail.canonegrocostarica.com',
      dominios: [ENVIO, { ...RECEPCION, status: 'verified', records: RECEPCION.records!.map((r) => ({ ...r, status: 'verified' })) }],
    });
    expect(e.recepcion?.verificada).toBe(true);
    expect(e.recepcion?.faltan).toEqual([]);
    expect(e.respuestasEntran).toBe(true);
  });

  it('sin webhook o con eventos de menos, lo dice', () => {
    expect(armarEstadoCorreo({ ...base, webhooks: [] }).webhook).toEqual({ registrado: false, activo: false, faltan: ['email.received', 'email.bounced', 'email.complained'] });
    expect(armarEstadoCorreo({ ...base, webhooks: [{ ...WEBHOOK, events: ['email.bounced'], status: 'disabled' }] }).webhook).toEqual({ registrado: true, activo: false, faltan: ['email.received', 'email.complained'] });
  });

  it('configurado solo con llave y remitente', () => {
    expect(armarEstadoCorreo(base).configurado).toBe(true);
    expect(armarEstadoCorreo({ ...base, desde: null }).configurado).toBe(false);
    expect(armarEstadoCorreo({ ...base, clave: false }).configurado).toBe(false);
  });
});
