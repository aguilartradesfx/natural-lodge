import { beforeEach, describe, expect, it, vi } from 'vitest';
import { dbFalsa, type OpFalsa, type RespuestaFalsa } from '@/lib/automatizaciones/prueba-db';

const m = vi.hoisted(() => ({
  resend: vi.fn(),
  buscarExistente: vi.fn(),
  obtenerContacto: vi.fn(),
  registrarLead: vi.fn(),
  registrarActividad: vi.fn<(...a: unknown[]) => Promise<{ id: string }>>(async () => ({ id: 'a1' })),
  notificar: vi.fn(async () => {}),
  detenerPorRespuesta: vi.fn(async () => false),
  detenerInscripcionDe: vi.fn(async () => null),
  registrarRebote: vi.fn(async () => 'procesado'),
}));

vi.mock('@/lib/resend/cliente', () => ({ resend: m.resend }));
vi.mock('@/lib/bot/acciones', () => ({ urlPanel: (r: string) => `https://panel${r}` }));
vi.mock('@/lib/crm/contactos', async (original) => ({
  ...(await original<typeof import('@/lib/crm/contactos')>()),
  buscarExistente: m.buscarExistente,
  obtenerContacto: m.obtenerContacto,
  registrarLead: m.registrarLead,
  registrarActividad: m.registrarActividad,
  notificar: m.notificar,
}));
vi.mock('@/lib/automatizaciones/secuencia', () => ({ detenerPorRespuesta: m.detenerPorRespuesta, detenerInscripcionDe: m.detenerInscripcionDe }));
vi.mock('@/lib/correo/eventos', () => ({ registrarRebote: m.registrarRebote }));

import { procesarEventoResend } from './resend-eventos';

const ANA = { id: 'c1', nombre: 'Ana', apellidos: 'Mora', email: 'ana@gmail.com', dnd: false };
const RECIBIDO = {
  id: 'e1',
  from: 'Ana Mora <ana@gmail.com>',
  to: ['reservaciones@mail.canonegrocostarica.com'],
  subject: 'Re: Welcome to Natural Lodge',
  text: 'We arrive at 4pm.\n\nOn Tue, Dec 9, 2026 Natural Lodge <r@x.com> wrote:\n> Dear Ana',
  html: '<p>We arrive at 4pm.</p>',
  headers: {},
  created_at: '2026-12-10T15:00:00Z',
  attachments: [],
};

let ajuste: Record<string, unknown> | null;
let actividadExistente: unknown;
function responder(op: OpFalsa): RespuestaFalsa | undefined {
  if (op.tabla === 'ajustes') return { data: ajuste ? { valor: ajuste } : null };
  if (op.tabla === 'actividades' && op.op === 'select') return { data: actividadExistente };
  if (op.tabla === 'equipo') return { data: [{ email: 'lorena@canonegrolodge.com' }, { email: 'kenneth@gmail.com' }] };
  return undefined;
}

beforeEach(() => {
  vi.clearAllMocks();
  ajuste = { copia_respuestas_a: 'reservaciones@canonegrolodge.com' };
  actividadExistente = null;
  process.env.RESEND_FROM = 'reservaciones@canonegrocostarica.com';
  m.buscarExistente.mockResolvedValue({ ...ANA });
  m.obtenerContacto.mockResolvedValue({ ...ANA });
  m.registrarLead.mockResolvedValue({ contacto: { ...ANA, id: 'nuevo' }, nuevo: true });
  m.resend.mockImplementation(async (ruta: string) => {
    if (ruta === '/emails/receiving/e1') return { ...RECIBIDO };
    if (ruta === '/emails') return { id: 'copia1' };
    return {};
  });
});

const recibido = (data: Record<string, unknown> = {}) => ({ type: 'email.received', data: { email_id: 'e1', from: 'ana@gmail.com', ...data } });
const envios = () => m.resend.mock.calls.filter(([ruta]) => ruta === '/emails');

describe('email.received', () => {
  it('guarda la respuesta en el historial (sin la cita), avisa en la campana y le copia al equipo', async () => {
    const { db } = dbFalsa(responder);
    expect(await procesarEventoResend(db as never, recibido())).toBe('procesado');

    expect(m.registrarActividad.mock.calls[0][1]).toMatchObject({
      contacto_id: 'c1',
      tipo: 'correo',
      direccion: 'entrante',
      contenido: 'We arrive at 4pm.',
      externo_id: 'correo:resend:in:e1',
      datos: { proveedor: 'resend', asunto: 'Re: Welcome to Natural Lodge', de: 'ana@gmail.com' },
    });
    expect(m.detenerPorRespuesta).toHaveBeenCalledWith(db, 'c1', expect.objectContaining({ canal: 'correo', texto: 'We arrive at 4pm.' }));
    expect(m.notificar).toHaveBeenCalledWith(db, expect.objectContaining({ tipo: 'correo', titulo: 'Ana Mora respondió por correo', enlace: '/contactos/c1', contacto_id: 'c1' }));

    const [, init] = envios()[0];
    const copia = JSON.parse(init.body);
    expect(copia).toMatchObject({ to: ['reservaciones@canonegrolodge.com'], reply_to: 'ana@gmail.com', subject: 'Re: Welcome to Natural Lodge' });
    expect(copia.from).toContain('reservaciones@canonegrocostarica.com');
    expect(copia.html).toContain('https://panel/contactos/c1');
  });

  it('si era una agencia en la secuencia, la secuencia se encarga del aviso (no se duplica)', async () => {
    m.detenerPorRespuesta.mockResolvedValueOnce(true);
    const { db } = dbFalsa(responder);
    await procesarEventoResend(db as never, recibido());
    expect(m.notificar).not.toHaveBeenCalled();
    expect(envios()).toHaveLength(1);
  });

  it('un remitente nuevo queda como contacto', async () => {
    m.buscarExistente.mockResolvedValue(null);
    const { db } = dbFalsa(responder);
    await procesarEventoResend(db as never, recibido());
    expect(m.registrarLead).toHaveBeenCalledWith(db, expect.objectContaining({ email: 'ana@gmail.com', nombre: 'Ana', apellidos: 'Mora', origen: 'correo' }));
    expect(m.registrarActividad.mock.calls[0][1]).toMatchObject({ contacto_id: 'nuevo' });
  });

  it('un fuera de oficina se guarda pero no avisa, no detiene la secuencia ni se copia', async () => {
    m.resend.mockImplementation(async (ruta: string) => (ruta === '/emails/receiving/e1' ? { ...RECIBIDO, subject: 'Automatic reply: Welcome', headers: { 'Auto-Submitted': 'auto-replied' } } : { id: 'x' }));
    const { db } = dbFalsa(responder);
    expect(await procesarEventoResend(db as never, recibido())).toBe('procesado');
    expect(m.registrarActividad).toHaveBeenCalledTimes(1);
    expect(m.registrarActividad.mock.calls[0][1]).toMatchObject({ datos: { automatica: true } });
    expect(m.detenerPorRespuesta).not.toHaveBeenCalled();
    expect(m.notificar).not.toHaveBeenCalled();
    expect(envios()).toHaveLength(0);
  });

  it('lo que manda el propio lodge o alguien del equipo no se registra (evita bucles)', async () => {
    for (const de of ['Lorena <reservaciones@canonegrolodge.com>', 'kenneth@gmail.com']) {
      m.resend.mockImplementation(async (ruta: string) => (ruta === '/emails/receiving/e1' ? { ...RECIBIDO, from: de } : { id: 'x' }));
      const { db } = dbFalsa(responder);
      expect(await procesarEventoResend(db as never, recibido())).toBe('ignorado');
    }
    expect(m.registrarActividad).not.toHaveBeenCalled();
    expect(envios()).toHaveLength(0);
  });

  it('un evento repetido no se procesa dos veces', async () => {
    actividadExistente = { id: 'ya' };
    const { db } = dbFalsa(responder);
    expect(await procesarEventoResend(db as never, recibido())).toBe('duplicado');
    expect(m.resend).not.toHaveBeenCalled();
  });

  it('los adjuntos viajan en la copia; si no se pueden leer, la copia avisa', async () => {
    m.resend.mockImplementation(async (ruta: string) => {
      if (ruta === '/emails/receiving/e1') return { ...RECIBIDO, attachments: [{ id: 'f1', filename: 'pasaporte.pdf' }] };
      if (ruta === '/emails/receiving/e1/attachments') return { data: [{ id: 'f1', filename: 'pasaporte.pdf', download_url: 'https://dl/f1' }] };
      return { id: 'copia1' };
    });
    const { db } = dbFalsa(responder);
    await procesarEventoResend(db as never, recibido());
    expect(JSON.parse(envios()[0][1].body).attachments).toEqual([{ filename: 'pasaporte.pdf', path: 'https://dl/f1' }]);

    vi.clearAllMocks();
    m.buscarExistente.mockResolvedValue({ ...ANA });
    m.resend.mockImplementation(async (ruta: string) => {
      if (ruta === '/emails/receiving/e1') return { ...RECIBIDO, attachments: [{ id: 'f1' }, { id: 'f2' }] };
      if (ruta === '/emails/receiving/e1/attachments') throw new Error('Resend 500');
      return { id: 'copia1' };
    });
    await procesarEventoResend(db as never, recibido());
    const copia = JSON.parse(envios()[0][1].body);
    expect(copia.attachments).toBeUndefined();
    expect(copia.html).toContain('2 adjuntos');
  });

  it('sin dirección para la copia, igual queda en el panel', async () => {
    ajuste = { copia_respuestas_a: null };
    const { db } = dbFalsa(responder);
    expect(await procesarEventoResend(db as never, recibido())).toBe('procesado');
    expect(envios()).toHaveLength(0);
    expect(m.registrarActividad).toHaveBeenCalledTimes(1);
  });
});

describe('email.bounced', () => {
  const rebote = (bounce: Record<string, unknown>, extra: Record<string, unknown> = {}) => ({
    type: 'email.bounced',
    data: { email_id: 'em9', to: ['ana@gmail.com'], tags: { contactoId: 'c1', automatizacion: 'prospeccion_secuencia' }, bounce, ...extra },
  });

  it('un rebote permanente se registra como duro con el contacto de la etiqueta', async () => {
    const { db } = dbFalsa(responder);
    expect(await procesarEventoResend(db as never, rebote({ type: 'Permanent', subType: 'General', message: 'Mailbox does not exist' }))).toBe('procesado');
    expect(m.registrarRebote).toHaveBeenCalledWith(db, 'c1', expect.objectContaining({ temporal: false, diagnostico: 'Mailbox does not exist', mensajeId: 'em9', automatizacion: 'prospeccion_secuencia', autor: 'resend' }));
  });

  it('uno temporal se anota como temporal', async () => {
    const { db } = dbFalsa(responder);
    await procesarEventoResend(db as never, rebote({ type: 'Transient', message: 'Mailbox full' }));
    expect(m.registrarRebote).toHaveBeenCalledWith(db, 'c1', expect.objectContaining({ temporal: true }));
  });

  it('sin etiqueta busca el contacto por el envío guardado y después por la dirección', async () => {
    actividadExistente = { contacto_id: 'c7' };
    const { db } = dbFalsa(responder);
    await procesarEventoResend(db as never, rebote({ type: 'Permanent' }, { tags: undefined }));
    expect(m.registrarRebote).toHaveBeenCalledWith(db, 'c7', expect.anything());

    actividadExistente = null;
    m.buscarExistente.mockResolvedValue({ id: 'c8' });
    await procesarEventoResend(db as never, rebote({ type: 'Permanent' }, { tags: undefined }));
    expect(m.registrarRebote).toHaveBeenLastCalledWith(db, 'c8', expect.anything());
  });
});

describe('email.complained', () => {
  it('quien marca spam queda en no contactar y sale de la secuencia', async () => {
    const { db, ops } = dbFalsa(responder);
    expect(await procesarEventoResend(db as never, { type: 'email.complained', data: { email_id: 'em9', to: ['ana@gmail.com'], tags: { contactoId: 'c1' } } })).toBe('procesado');
    expect(ops.find((o) => o.tabla === 'contactos' && o.op === 'update')?.payload).toEqual({ dnd: true });
    expect(m.detenerInscripcionDe).toHaveBeenCalledWith(db, 'c1', expect.stringContaining('spam'));
    expect(m.registrarActividad.mock.calls[0][1]).toMatchObject({ contacto_id: 'c1', tipo: 'sistema' });
  });
});

describe('otros eventos', () => {
  it('se ignoran', async () => {
    const { db } = dbFalsa(responder);
    expect(await procesarEventoResend(db as never, { type: 'email.delivered', data: { email_id: 'x' } })).toBe('ignorado');
  });
});
