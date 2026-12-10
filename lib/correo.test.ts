import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { dbFalsa, type OpFalsa } from './automatizaciones/prueba-db';

const m = vi.hoisted(() => ({
  obtenerContacto: vi.fn(),
  buscarExistente: vi.fn(),
  registrarActividad: vi.fn<(...a: unknown[]) => Promise<{ id: string }>>(async () => ({ id: 'act1' })),
  fetch: vi.fn(),
}));

vi.mock('@/lib/crm/contactos', async (original) => ({
  ...(await original<typeof import('@/lib/crm/contactos')>()),
  obtenerContacto: m.obtenerContacto,
  buscarExistente: m.buscarExistente,
  registrarActividad: m.registrarActividad,
}));

import { correoConectado, enviarCorreo, etiquetasResend } from './correo';

let ajuste: Record<string, unknown> | null = null;
const responder = (op: OpFalsa) => (op.tabla === 'ajustes' ? { data: ajuste ? { valor: ajuste } : null } : undefined);
const respuesta = (status: number, cuerpo: unknown) => ({ ok: status < 400, status, statusText: '', json: async () => cuerpo });

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal('fetch', m.fetch);
  ajuste = null;
  m.obtenerContacto.mockResolvedValue({ id: 'c1', dnd: false });
  m.buscarExistente.mockResolvedValue(null);
  m.fetch.mockResolvedValue(respuesta(200, { id: 'em1' }));
  process.env.RESEND_API_KEY = 're_x';
  process.env.RESEND_FROM = 'reservaciones@lodge.com';
});
afterEach(() => {
  vi.unstubAllGlobals();
  delete process.env.RESEND_API_KEY;
  delete process.env.RESEND_FROM;
});

describe('correoConectado (solo Resend)', () => {
  it('hace falta RESEND_API_KEY y RESEND_FROM', async () => {
    const { db } = dbFalsa(responder);
    expect(await correoConectado(db as never)).toEqual({ tipo: 'resend', desde: 'reservaciones@lodge.com' });
    delete process.env.RESEND_FROM;
    expect(await correoConectado(db as never)).toBeNull();
    process.env.RESEND_FROM = 'reservaciones@lodge.com';
    delete process.env.RESEND_API_KEY;
    expect(await correoConectado(db as never)).toBeNull();
  });
});

describe('etiquetasResend', () => {
  it('solo letras, números, guion y guion bajo (lo que acepta Resend)', () => {
    expect(etiquetasResend({ contactoId: 'c1-uuid', automatizacion: 'checkin_hoy', raro: 'a b@c', vacio: '' })).toEqual([
      { name: 'contactoId', value: 'c1-uuid' },
      { name: 'automatizacion', value: 'checkin_hoy' },
      { name: 'raro', value: 'a_b_c' },
    ]);
    expect(etiquetasResend(undefined)).toEqual([]);
  });
});

describe('enviarCorreo', () => {
  const base = { para: 'ana@x.com', asunto: 'Hola', html: '<p>Hola</p>', contactoId: 'c1', autor: 'automatizacion' };

  it('sin Resend configurado lanza ErrorCrm de conexión y no llama a nadie', async () => {
    delete process.env.RESEND_FROM;
    const { db } = dbFalsa(responder);
    await expect(enviarCorreo({ db: db as never, ...base })).rejects.toMatchObject({ name: 'ErrorCrm', codigo: 'conexion' });
    expect(m.fetch).not.toHaveBeenCalled();
  });

  it('respeta no contactar', async () => {
    m.obtenerContacto.mockResolvedValue({ id: 'c1', dnd: true });
    const { db } = dbFalsa(responder);
    await expect(enviarCorreo({ db: db as never, ...base })).rejects.toMatchObject({ codigo: 'datos' });
    expect(m.fetch).not.toHaveBeenCalled();
  });

  it('nunca un correo sin asunto', async () => {
    const { db } = dbFalsa(responder);
    await expect(enviarCorreo({ db: db as never, ...base, asunto: '  ' })).rejects.toThrow('sin asunto');
  });

  it('envía por Resend con nombre, responder-a, etiquetas y enlace de baja, y deja la actividad', async () => {
    ajuste = { remitente_nombre: 'Natural Lodge', responder_a: 'reservaciones@mail.lodge.com' };
    const { db } = dbFalsa(responder);
    const r = await enviarCorreo({ db: db as never, ...base, metadata: { contactoId: 'c1', automatizacion: 'checkin_hoy' }, enlaceBaja: 'https://panel/baja?c=c1' });
    expect(r).toEqual({ actividadId: 'act1', proveedor: 'resend', mensajeId: 'em1', hiloId: null });
    const [url, init] = m.fetch.mock.calls[0];
    expect(url).toBe('https://api.resend.com/emails');
    expect(JSON.parse(init.body)).toMatchObject({
      from: 'Natural Lodge <reservaciones@lodge.com>',
      to: ['ana@x.com'],
      subject: 'Hola',
      reply_to: 'reservaciones@mail.lodge.com',
      headers: { 'List-Unsubscribe': '<https://panel/baja?c=c1>' },
      tags: [
        { name: 'contactoId', value: 'c1' },
        { name: 'automatizacion', value: 'checkin_hoy' },
      ],
    });
    expect(m.registrarActividad.mock.calls[0][1]).toMatchObject({ tipo: 'correo', direccion: 'saliente', externo_id: 'correo:resend:em1', datos: { asunto: 'Hola', proveedor: 'resend' } });
  });

  it('si Resend rechaza, lanza con su mensaje y no deja actividad', async () => {
    m.fetch.mockResolvedValue(respuesta(422, { message: 'Invalid `to` field' }));
    const { db } = dbFalsa(responder);
    await expect(enviarCorreo({ db: db as never, ...base })).rejects.toThrow('Resend 422: Invalid `to` field');
    expect(m.registrarActividad).not.toHaveBeenCalled();
  });
});
