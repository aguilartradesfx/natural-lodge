import { beforeEach, describe, expect, it, vi } from 'vitest';
import { dbFalsa, filtro, type OpFalsa, type RespuestaFalsa } from './prueba-db';

const m = vi.hoisted(() => ({
  enviarCorreo: vi.fn(),
  estadoConexiones: vi.fn(),
  cargarPlantillaCorreo: vi.fn(),
  obtenerContacto: vi.fn(),
  notificar: vi.fn(async () => {}),
  enviarPlantillaWhatsApp: vi.fn(),
}));

vi.mock('@/lib/correo', () => ({ enviarCorreo: m.enviarCorreo, correoConectado: vi.fn() }));
vi.mock('@/lib/correo/baja', () => ({ enlaceBaja: (id: string) => `https://panel/baja?c=${id}` }));
vi.mock('./conexiones', () => ({
  estadoConexiones: m.estadoConexiones,
  simple: (e: { correo: { conectado: boolean }; whatsapp: { conectado: boolean }; google: { conectado: boolean } }) => ({
    correo: e.correo.conectado,
    whatsapp: e.whatsapp.conectado,
    google: e.google.conectado,
  }),
}));
vi.mock('./acciones', () => ({ cargarPlantillaCorreo: m.cargarPlantillaCorreo, crearTarea: vi.fn(async () => 't1'), moverOportunidad: vi.fn(async () => 'Respondió') }));
vi.mock('./whatsapp', () => ({ enviarPlantillaWhatsApp: m.enviarPlantillaWhatsApp }));
vi.mock('@/lib/crm/contactos', async (original) => ({
  ...(await original<typeof import('@/lib/crm/contactos')>()),
  obtenerContacto: m.obtenerContacto,
  notificar: m.notificar,
  agregarEtiquetas: vi.fn(async () => []),
  quitarEtiquetas: vi.fn(async () => []),
}));

import { dispararAutomatizacion, vistaPrevia } from './motor';

const AUTO = {
  id: 'a1',
  clave: 'checkin_manana',
  nombre: 'El check-in es mañana',
  activa: true,
  config: { plantilla_correo: '4 Arrival' },
  requiere: ['correo'],
  ejecuciones: 3,
};
const CONTACTO = { id: 'c1', nombre: 'Ana', apellidos: 'Mora', email: 'ana@x.com', telefono: '+50688887777', empresa: null, dnd: false, campos: {}, etiquetas: [] };
const PLANTILLA = { id: 'p4', nombre: '4 Arrival', asunto: 'Preparing for your visit', cuerpo: '<p>Hi {{contact.first_name}}, see you {{contact.checkin}}</p>', categoria: 'huesped', idioma: 'en' };
const RESERVA = { id: 'r1', id_reserva_principal: 'HERXCNQ', check_in: '2027-01-07T15:00:00-06:00', check_out: '2027-01-10T11:00:00-06:00', tipo_habitacion: 'DBL', adultos: 2, ninos: 0 };
const CONECTADO = { correo: { conectado: true }, whatsapp: { conectado: false }, google: { conectado: false } };

let auto: Record<string, unknown> | null;
let insertEjecucion: RespuestaFalsa;

function responder(op: OpFalsa): RespuestaFalsa | undefined {
  if (op.tabla === 'automatizaciones' && op.op === 'select') return { data: auto };
  if (op.tabla === 'automatizacion_ejecuciones' && op.op === 'insert' && op.unico) return insertEjecucion;
  if (op.tabla === 'reservas_orbe') return { data: op.unico ? RESERVA : [RESERVA] };
  return undefined;
}

beforeEach(() => {
  vi.clearAllMocks();
  auto = { ...AUTO };
  insertEjecucion = { data: { id: 'e1' } };
  m.estadoConexiones.mockResolvedValue(CONECTADO);
  m.obtenerContacto.mockResolvedValue({ ...CONTACTO });
  m.cargarPlantillaCorreo.mockResolvedValue({ ...PLANTILLA });
  m.enviarCorreo.mockResolvedValue({ actividadId: 'act1', proveedor: 'zernio', mensajeId: 'm1', hiloId: 'h1' });
});

const ejecuciones = (ops: OpFalsa[]) => ops.filter((o) => o.tabla === 'automatizacion_ejecuciones');

describe('dispararAutomatizacion: compuertas', () => {
  it('apagada: no hace nada ni deja registro', async () => {
    auto = { ...AUTO, activa: false };
    const { db, ops } = dbFalsa(responder);
    const r = await dispararAutomatizacion(db as never, 'checkin_manana', { contactoId: 'c1', claveUnica: 'checkin_manana:R1' });
    expect(r).toEqual({ estado: 'omitida', detalle: 'Está apagada' });
    expect(ejecuciones(ops)).toHaveLength(0);
    expect(m.enviarCorreo).not.toHaveBeenCalled();
  });

  it('activa_siempre corre aunque esté apagada', async () => {
    auto = { ...AUTO, clave: 'reservas_orbe', activa: false, config: { activa_siempre: true }, requiere: [] };
    const { db } = dbFalsa(responder);
    const r = await dispararAutomatizacion(db as never, 'reservas_orbe', { contactoId: 'c1', datos: { detalle: 'Reserva X' } });
    expect(r).toEqual({ estado: 'ok', detalle: 'Reserva X' });
  });

  it('no existe', async () => {
    auto = null;
    const { db } = dbFalsa(responder);
    expect((await dispararAutomatizacion(db as never, 'x', {})).estado).toBe('omitida');
  });

  it('sin correo conectado: omitida, registrada y la clave queda libre para reintentar', async () => {
    m.estadoConexiones.mockResolvedValue({ ...CONECTADO, correo: { conectado: false } });
    const { db, ops } = dbFalsa(responder);
    const r = await dispararAutomatizacion(db as never, 'checkin_manana', { contactoId: 'c1', reservaId: 'r1', claveUnica: 'checkin_manana:R1' });
    expect(r).toEqual({ estado: 'omitida', detalle: 'Falta conectar: correo' });
    expect(m.enviarCorreo).not.toHaveBeenCalled();
    const upd = ejecuciones(ops).find((o) => o.op === 'update');
    expect(upd?.payload).toMatchObject({ estado: 'omitida', detalle: 'Falta conectar: correo', clave_unica: null });
  });

  it('no contactar: omitida sin enviar', async () => {
    m.obtenerContacto.mockResolvedValue({ ...CONTACTO, dnd: true });
    const { db } = dbFalsa(responder);
    const r = await dispararAutomatizacion(db as never, 'checkin_manana', { contactoId: 'c1' });
    expect(r).toEqual({ estado: 'omitida', detalle: 'El contacto está marcado como no contactar' });
    expect(m.enviarCorreo).not.toHaveBeenCalled();
  });

  it('una plantilla sin asunto nunca se envía', async () => {
    m.cargarPlantillaCorreo.mockResolvedValue({ ...PLANTILLA, asunto: null });
    const { db } = dbFalsa(responder);
    const r = await dispararAutomatizacion(db as never, 'checkin_manana', { contactoId: 'c1' });
    expect(r.estado).toBe('omitida');
    expect(r.detalle).toContain('no tiene asunto');
    expect(m.enviarCorreo).not.toHaveBeenCalled();
  });
});

describe('dispararAutomatizacion: no repetir', () => {
  it('la clave única ya usada no vuelve a enviar', async () => {
    insertEjecucion = { error: { message: 'duplicate key', code: '23505' } };
    const { db } = dbFalsa(responder);
    const r = await dispararAutomatizacion(db as never, 'checkin_manana', { contactoId: 'c1', claveUnica: 'checkin_manana:R1' });
    expect(r).toEqual({ estado: 'omitida', detalle: 'Ya se había ejecutado' });
    expect(m.enviarCorreo).not.toHaveBeenCalled();
  });

  it('reserva la clave ANTES de enviar y la confirma al terminar', async () => {
    const { db, ops } = dbFalsa(responder);
    const r = await dispararAutomatizacion(db as never, 'checkin_manana', { contactoId: 'c1', reservaId: 'r1', claveUnica: 'checkin_manana:R1' });
    expect(r.estado).toBe('ok');
    const ej = ejecuciones(ops);
    expect(ej[0]).toMatchObject({ op: 'insert', payload: { clave_unica: 'checkin_manana:R1', estado: 'omitida', detalle: 'En curso…' } });
    expect(ej[1]).toMatchObject({ op: 'update', payload: { estado: 'ok', clave_unica: 'checkin_manana:R1' } });
    expect(filtro(ej[1], 'id')).toBe('e1');
    // La reserva de la clave fue antes del envío.
    expect(ops.indexOf(ej[0])).toBeLessThan(ops.indexOf(ej[1]));
  });

  it('un error libera la clave', async () => {
    m.enviarCorreo.mockRejectedValue(new Error('Zernio 402: payment_required'));
    const { db, ops } = dbFalsa(responder);
    const r = await dispararAutomatizacion(db as never, 'checkin_manana', { contactoId: 'c1', claveUnica: 'k' });
    expect(r).toEqual({ estado: 'error', detalle: 'Zernio 402: payment_required' });
    expect(ejecuciones(ops).find((o) => o.op === 'update')?.payload).toMatchObject({ estado: 'error', clave_unica: null });
  });
});

describe('dispararAutomatizacion: envío', () => {
  it('arma el correo con los datos del contacto y la reserva, y suma la ejecución', async () => {
    const { db, ops } = dbFalsa(responder);
    const r = await dispararAutomatizacion(db as never, 'checkin_manana', { contactoId: 'c1', reservaId: 'r1', claveUnica: 'k' });
    expect(r).toEqual({ estado: 'ok', detalle: 'Correo enviado' });
    expect(m.enviarCorreo).toHaveBeenCalledTimes(1);
    const envio = m.enviarCorreo.mock.calls[0][0];
    expect(envio).toMatchObject({ para: 'ana@x.com', asunto: 'Preparing for your visit', contactoId: 'c1', autor: 'automatizacion', rastrear: true });
    expect(envio.html).toBe('<p>Hi Ana, see you January 7, 2027</p>');
    expect(envio.metadata).toMatchObject({ contactoId: 'c1', automatizacion: 'checkin_manana' });
    expect(ops.find((o) => o.op === 'rpc')).toMatchObject({ tabla: 'automatizacion_sumar_ejecucion', payload: { p_id: 'a1' } });
  });

  it('sin correo del contacto: omitida', async () => {
    m.obtenerContacto.mockResolvedValue({ ...CONTACTO, email: null });
    const { db } = dbFalsa(responder);
    expect(await dispararAutomatizacion(db as never, 'checkin_manana', { contactoId: 'c1' })).toEqual({ estado: 'omitida', detalle: 'Correo: El contacto no tiene correo' });
  });

  it('WhatsApp se pide cuando hay plantilla y línea conectada; el correo no se tumba si WhatsApp falla', async () => {
    auto = { ...AUTO, config: { plantilla_correo: '4 Arrival', plantilla_whatsapp: { nombre: 'llegada', idioma: 'es', parametros: ['{{contact.first_name}}'] } } };
    m.estadoConexiones.mockResolvedValue({ ...CONECTADO, whatsapp: { conectado: true } });
    m.enviarPlantillaWhatsApp.mockRejectedValue(new Error('no disponible'));
    const { db } = dbFalsa(responder);
    const r = await dispararAutomatizacion(db as never, 'checkin_manana', { contactoId: 'c1' });
    expect(r).toEqual({ estado: 'ok', detalle: 'Correo enviado · Falló: no disponible' });
    expect(m.enviarPlantillaWhatsApp.mock.calls[0][0]).toMatchObject({ plantilla: 'llegada', parametros: ['Ana'] });
  });

  it('la secuencia manda el correo del paso pedido', async () => {
    auto = { ...AUTO, clave: 'prospeccion_secuencia', config: {} };
    m.cargarPlantillaCorreo.mockResolvedValue({ ...PLANTILLA, nombre: 'Correo 2 · Seguimiento', asunto: 'Following up', categoria: 'prospeccion' });
    const { db } = dbFalsa(responder);
    const r = await dispararAutomatizacion(db as never, 'prospeccion_secuencia', { contactoId: 'c1', datos: { paso: 1, inscripcion_id: 'i1' } });
    expect(r).toEqual({ estado: 'ok', detalle: 'Correo 2 enviado: «Following up»' });
    expect(m.cargarPlantillaCorreo.mock.calls[0][1]).toBe('Correo 2 · Seguimiento');
    expect(m.enviarCorreo.mock.calls[0][0].html).toContain('https://panel/baja?c=c1');
  });
});

describe('vistaPrevia', () => {
  it('arma lo mismo que se enviaría, sin enviar', async () => {
    const { db } = dbFalsa(responder);
    const v = await vistaPrevia(db as never, 'checkin_manana', 'c1');
    expect(m.enviarCorreo).not.toHaveBeenCalled();
    expect(v.mensajes).toHaveLength(1);
    expect(v.mensajes[0]).toMatchObject({ canal: 'correo', para: 'ana@x.com', asunto: 'Preparing for your visit', seEnviaria: true });
    expect(v.reserva?.id_reserva_principal).toBe('HERXCNQ');
  });

  it('la secuencia muestra los cuatro correos y marca los que no tienen asunto', async () => {
    auto = { ...AUTO, clave: 'prospeccion_secuencia', config: {} };
    m.cargarPlantillaCorreo.mockImplementation(async (_db: unknown, ref: string) => ({ ...PLANTILLA, nombre: ref, categoria: 'prospeccion', asunto: ref.startsWith('Correo 3') || ref.startsWith('Correo 4') ? null : 'Hi' }));
    const { db } = dbFalsa(responder);
    const v = await vistaPrevia(db as never, 'prospeccion_secuencia', 'c1');
    expect(v.mensajes.map((x) => x.seEnviaria)).toEqual([true, true, false, false]);
    expect(v.mensajes[2]).toMatchObject({ motivo: 'La plantilla no tiene asunto: este correo no se envía hasta ponérselo.' });
  });
});

describe('correos de reenvío de Booking/Expedia', () => {
  it('no le escribe a un correo de reenvío de Booking mientras el remitente no esté registrado allá', async () => {
    m.obtenerContacto.mockResolvedValue({ ...CONTACTO, email: 'jdoe.123456@guest.booking.com' });
    const { db } = dbFalsa(responder);
    const r = await dispararAutomatizacion(db as never, 'checkin_manana', { contactoId: 'c1', claveUnica: 'checkin_manana:R1' });
    expect(r.estado).toBe('omitida');
    expect(r.detalle).toContain('Booking.com');
    expect(m.enviarCorreo).not.toHaveBeenCalled();
  });

  it('sí le escribe cuando el remitente ya está registrado (correo_saliente.reenvios_ota)', async () => {
    m.obtenerContacto.mockResolvedValue({ ...CONTACTO, email: 'abc@m.expediapartnercentral.com' });
    const { db } = dbFalsa((op) => (op.tabla === 'ajustes' ? { data: { valor: { reenvios_ota: true } } } : responder(op)));
    const r = await dispararAutomatizacion(db as never, 'checkin_manana', { contactoId: 'c1', claveUnica: 'checkin_manana:R1' });
    expect(r.estado).toBe('ok');
    expect(m.enviarCorreo).toHaveBeenCalledTimes(1);
  });

  it('la vista previa avisa que a ese correo no se le enviaría', async () => {
    m.obtenerContacto.mockResolvedValue({ ...CONTACTO, email: 'jdoe.123456@guest.booking.com' });
    const { db } = dbFalsa(responder);
    const v = await vistaPrevia(db as never, 'checkin_manana', 'c1');
    expect(v.mensajes[0]).toMatchObject({ canal: 'correo', seEnviaria: false });
    expect(v.mensajes[0].motivo).toContain('Booking.com');
  });
});
