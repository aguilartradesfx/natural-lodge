import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { dbFalsa, type OpFalsa } from './automatizaciones/prueba-db';

const m = vi.hoisted(() => ({
  cuentasZernio: vi.fn(),
  zernio: vi.fn(),
  zernioConfigurado: vi.fn(() => true),
  obtenerContacto: vi.fn(),
  buscarExistente: vi.fn(),
  registrarActividad: vi.fn<(...a: unknown[]) => Promise<{ id: string }>>(async () => ({ id: 'act1' })),
}));

vi.mock('@/lib/zernio/cliente', () => ({ cuentasZernio: m.cuentasZernio, zernio: m.zernio, zernioConfigurado: m.zernioConfigurado }));
vi.mock('@/lib/crm/contactos', async (original) => ({
  ...(await original<typeof import('@/lib/crm/contactos')>()),
  obtenerContacto: m.obtenerContacto,
  buscarExistente: m.buscarExistente,
  registrarActividad: m.registrarActividad,
}));

import { correoConectado, enviarCorreo, esCuentaCorreo } from './correo';

const responder = (op: OpFalsa) => (op.tabla === 'ajustes' ? { data: null } : undefined);
const GMAIL = { id: 'g1', plataforma: 'google', activa: true, necesitaReconexion: false, usuario: 'info@lodge.com', nombre: 'Lodge', crudo: { grantedAreas: ['email'] } };
const INSTAGRAM = { id: 'i1', plataforma: 'instagram', activa: true, necesitaReconexion: false, usuario: 'lodge', nombre: 'Lodge', crudo: {} };

beforeEach(() => {
  vi.clearAllMocks();
  m.zernioConfigurado.mockReturnValue(true);
  m.obtenerContacto.mockResolvedValue({ id: 'c1', dnd: false });
  m.buscarExistente.mockResolvedValue(null);
  delete process.env.RESEND_API_KEY;
  delete process.env.RESEND_FROM;
});
afterEach(() => {
  delete process.env.RESEND_API_KEY;
  delete process.env.RESEND_FROM;
});

describe('esCuentaCorreo', () => {
  it('solo buzones activos con el área de correo', () => {
    expect(esCuentaCorreo(GMAIL)).toBe(true);
    expect(esCuentaCorreo(INSTAGRAM)).toBe(false);
    expect(esCuentaCorreo({ ...GMAIL, crudo: { grantedAreas: ['calendar'] } })).toBe(false);
    expect(esCuentaCorreo({ ...GMAIL, necesitaReconexion: true })).toBe(false);
    expect(esCuentaCorreo({ ...GMAIL, plataforma: 'imap', crudo: {} })).toBe(true);
  });
});

describe('correoConectado', () => {
  it('hoy (solo Instagram/Facebook en Zernio y sin Resend) no hay correo', async () => {
    m.cuentasZernio.mockResolvedValue([INSTAGRAM]);
    const { db } = dbFalsa(responder);
    expect(await correoConectado(db as never)).toBeNull();
  });

  it('un buzón en Zernio', async () => {
    m.cuentasZernio.mockResolvedValue([INSTAGRAM, GMAIL]);
    const { db } = dbFalsa(responder);
    expect(await correoConectado(db as never)).toMatchObject({ tipo: 'zernio', cuentaId: 'g1' });
  });

  it('RESEND_API_KEY sola NO alcanza (es la de las alertas): hace falta RESEND_FROM', async () => {
    m.cuentasZernio.mockResolvedValue([]);
    process.env.RESEND_API_KEY = 're_x';
    const { db } = dbFalsa(responder);
    expect(await correoConectado(db as never)).toBeNull();
    process.env.RESEND_FROM = 'hola@lodge.com';
    expect(await correoConectado(db as never)).toEqual({ tipo: 'resend', desde: 'hola@lodge.com' });
  });
});

describe('enviarCorreo', () => {
  const base = { para: 'ana@x.com', asunto: 'Hola', html: '<p>Hola</p>', contactoId: 'c1', autor: 'automatizacion' };

  it('sin correo conectado lanza ErrorCrm de conexión y no llama a nadie', async () => {
    m.cuentasZernio.mockResolvedValue([INSTAGRAM]);
    const { db } = dbFalsa(responder);
    await expect(enviarCorreo({ db: db as never, ...base })).rejects.toMatchObject({ name: 'ErrorCrm', codigo: 'conexion' });
    expect(m.zernio).not.toHaveBeenCalled();
  });

  it('respeta no contactar', async () => {
    m.obtenerContacto.mockResolvedValue({ id: 'c1', dnd: true });
    m.cuentasZernio.mockResolvedValue([GMAIL]);
    const { db } = dbFalsa(responder);
    await expect(enviarCorreo({ db: db as never, ...base })).rejects.toMatchObject({ codigo: 'datos' });
    expect(m.zernio).not.toHaveBeenCalled();
  });

  it('nunca un correo sin asunto', async () => {
    const { db } = dbFalsa(responder);
    await expect(enviarCorreo({ db: db as never, ...base, asunto: '  ' })).rejects.toThrow('sin asunto');
  });

  it('envía por Zernio con rastreo y deja la actividad con el asunto', async () => {
    m.cuentasZernio.mockResolvedValue([GMAIL]);
    m.zernio.mockResolvedValue({ data: { id: 'msg1', threadId: 'th1' } });
    const { db } = dbFalsa(responder);
    const r = await enviarCorreo({ db: db as never, ...base, rastrear: true, metadata: { contactoId: 'c1' } });
    expect(r).toEqual({ actividadId: 'act1', proveedor: 'zernio', mensajeId: 'msg1', hiloId: 'th1' });
    const [ruta, init] = m.zernio.mock.calls[0];
    expect(ruta).toBe('/email/messages');
    expect(JSON.parse(init.body)).toMatchObject({ accountId: 'g1', to: [{ email: 'ana@x.com' }], subject: 'Hola', trackReplies: true, metadata: { contactoId: 'c1' } });
    expect(m.registrarActividad.mock.calls[0][1]).toMatchObject({ tipo: 'correo', direccion: 'saliente', externo_id: 'correo:zernio:msg1', datos: { asunto: 'Hola' } });
  });
});
