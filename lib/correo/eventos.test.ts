import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({
  obtenerContacto: vi.fn(),
  buscarExistente: vi.fn(),
  registrarActividad: vi.fn<(...a: unknown[]) => Promise<{ id: string }>>(async () => ({ id: 'a1' })),
  detenerPorRespuesta: vi.fn(async () => true),
  detenerInscripcionDe: vi.fn(),
  dispararAutomatizacion: vi.fn(async () => ({ estado: 'ok' })),
}));

vi.mock('@/lib/crm/contactos', async (original) => ({
  ...(await original<typeof import('@/lib/crm/contactos')>()),
  obtenerContacto: m.obtenerContacto,
  buscarExistente: m.buscarExistente,
  registrarActividad: m.registrarActividad,
}));
vi.mock('@/lib/automatizaciones/secuencia', () => ({ detenerPorRespuesta: m.detenerPorRespuesta, detenerInscripcionDe: m.detenerInscripcionDe }));
vi.mock('@/lib/automatizaciones/motor', () => ({ dispararAutomatizacion: m.dispararAutomatizacion }));

import { procesarEventoCorreo } from './eventos';

const db = {} as never;

beforeEach(() => {
  vi.clearAllMocks();
  m.obtenerContacto.mockResolvedValue({ id: 'c1' });
  m.buscarExistente.mockResolvedValue({ id: 'c2' });
  m.detenerInscripcionDe.mockResolvedValue({ id: 'i1', oportunidad_id: 'o1' });
});

describe('email.thread_replied', () => {
  it('una respuesta real detiene la secuencia del contacto de la metadata', async () => {
    const r = await procesarEventoCorreo(db, {
      event: 'email.thread_replied',
      metadata: { contactoId: 'c1' },
      reply: { from: { email: 'ana@agency.com' }, subject: 'Re: Following up', snippet: 'Yes, send the rates.' },
    });
    expect(r).toBe('procesado');
    expect(m.detenerPorRespuesta).toHaveBeenCalledWith(db, 'c1', expect.objectContaining({ canal: 'correo', asunto: 'Re: Following up', texto: 'Yes, send the rates.' }));
  });

  it('un fuera de oficina se ignora', async () => {
    const r = await procesarEventoCorreo(db, {
      event: 'email.thread_replied',
      data: { metadata: { contactoId: 'c1' }, subject: 'Automatic reply: Following up', text: 'I am out of the office until Monday.' },
    });
    expect(r).toBe('ignorado');
    expect(m.detenerPorRespuesta).not.toHaveBeenCalled();
  });

  it('sin metadata busca por la dirección', async () => {
    m.obtenerContacto.mockResolvedValue(null);
    await procesarEventoCorreo(db, { event: 'email.thread_replied', from: 'Ana <ana@agency.com>', subject: 'Re: hi', text: 'Interested' });
    expect(m.buscarExistente).toHaveBeenCalledWith(db, { email: 'ana@agency.com' });
    expect(m.detenerPorRespuesta).toHaveBeenCalledWith(db, 'c2', expect.anything());
  });
});

describe('email.bounced', () => {
  it('un rebote duro detiene la secuencia y dispara "Correo rebotado"', async () => {
    const r = await procesarEventoCorreo(db, {
      event: 'email.bounced',
      email: { messageId: 'm1', metadata: { contactoId: 'c1', automatizacion: 'prospeccion_secuencia' } },
      bounce: { recipient: 'ana@agency.com', type: 'hard', recommendedAction: 'remove', status: '5.1.1', diagnostic: 'User unknown' },
    });
    expect(r).toBe('procesado');
    expect(m.detenerInscripcionDe).toHaveBeenCalledWith(db, 'c1', 'El correo rebotó (5.1.1)');
    expect(m.dispararAutomatizacion).toHaveBeenCalledWith(db, 'prospeccion_rebotes', expect.objectContaining({ contactoId: 'c1', oportunidadId: 'o1', claveUnica: 'prospeccion_rebotes:c1:m1' }));
    expect(m.registrarActividad.mock.calls[0][1]).toMatchObject({ tipo: 'sistema', contacto_id: 'c1' });
  });

  it('un rebote temporal solo se anota', async () => {
    const r = await procesarEventoCorreo(db, {
      event: 'email.bounced',
      metadata: { contactoId: 'c1' },
      bounce: { type: 'soft', recommendedAction: 'retry', diagnostic: 'Mailbox full' },
    });
    expect(r).toBe('procesado');
    expect(m.detenerInscripcionDe).not.toHaveBeenCalled();
    expect(m.dispararAutomatizacion).not.toHaveBeenCalled();
  });

  it('el rebote de un correo que no es de la secuencia no dispara la automatización', async () => {
    m.detenerInscripcionDe.mockResolvedValue(null);
    await procesarEventoCorreo(db, { event: 'email.bounced', metadata: { contactoId: 'c1', automatizacion: 'checkin_manana' }, bounce: { type: 'hard' } });
    expect(m.dispararAutomatizacion).not.toHaveBeenCalled();
  });
});

describe('otros eventos', () => {
  it('se ignoran', async () => {
    expect(await procesarEventoCorreo(db, { event: 'email.opened' })).toBe('ignorado');
    expect(await procesarEventoCorreo(db, { event: 'email.sent' })).toBe('ignorado');
  });
});
