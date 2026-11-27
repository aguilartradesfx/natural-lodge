import { describe, expect, it } from 'vitest';
import {
  cuerpoPlantilla,
  cuerposMensaje,
  errorDeEnvio,
  errorDePlantilla,
  fueraDeVentanaWhatsapp,
  idEnviado,
  llaveIdempotencia,
  MENSAJE_PLANTILLA,
} from './envio-logica';
import { contarVariables, leerPlantilla, ordenarPlantillas, textoConVariables } from './plantillas-whatsapp';

describe('cuerposMensaje (POST /inbox/conversations/{id}/messages)', () => {
  it('texto solo', () => {
    expect(cuerposMensaje({ cuentaId: 'acc', canal: 'instagram', texto: '  Hola  ' })).toEqual([{ accountId: 'acc', message: 'Hola' }]);
  });
  it('un adjunto por mensaje; el texto va con el primero; documentos de WhatsApp con nombre', () => {
    const c = cuerposMensaje({
      cuentaId: 'acc',
      canal: 'whatsapp',
      texto: 'Le comparto la info',
      adjuntos: ['https://x.supabase.co/storage/v1/object/public/redes-medios/tarifas.pdf', 'https://x.supabase.co/foto.jpg', 'javascript:alert(1)'],
    });
    expect(c).toEqual([
      { accountId: 'acc', message: 'Le comparto la info', attachmentUrl: 'https://x.supabase.co/storage/v1/object/public/redes-medios/tarifas.pdf', attachmentType: 'file', attachmentName: 'tarifas.pdf' },
      { accountId: 'acc', attachmentUrl: 'https://x.supabase.co/foto.jpg', attachmentType: 'image' },
    ]);
  });
});

describe('cuerpoPlantilla (POST /inbox/conversations)', () => {
  it('el teléfono va en dígitos con código de país y sin +', () => {
    expect(cuerpoPlantilla({ cuentaId: 'wa1', telefono: '+506 8888-1111', nombre: 'bienvenida', idioma: 'es', parametros: ['Ana'] })).toEqual({
      accountId: 'wa1',
      participantId: '50688881111',
      templateName: 'bienvenida',
      templateLanguage: 'es',
      templateParams: ['Ana'],
    });
    expect(cuerpoPlantilla({ cuentaId: 'wa1', telefono: '+50688881111', nombre: 'hola', idioma: 'en', parametros: [] })).not.toHaveProperty('templateParams');
  });
});

describe('idempotencia e ids', () => {
  it('la misma llave para el mismo mensaje en el mismo minuto, otra al minuto siguiente', () => {
    const t = Date.parse('2026-11-11T15:00:10Z');
    expect(llaveIdempotencia(['c1', 'hola'], t)).toBe(llaveIdempotencia(['c1', 'hola'], t + 30_000));
    expect(llaveIdempotencia(['c1', 'hola'], t)).not.toBe(llaveIdempotencia(['c1', 'hola'], t + 60_000));
    expect(llaveIdempotencia(['c1', 'hola'], t)).not.toBe(llaveIdempotencia(['c1', 'chao'], t));
  });
  it('id del mensaje enviado', () => {
    expect(idEnviado({ success: true, data: { messageId: 'wamid.X', conversationId: 'c' } })).toBe('wamid.X');
    expect(idEnviado({ data: { messageIds: ['m1', 'm2'] } })).toBe('m1');
    expect(idEnviado(null)).toBeNull();
  });
  it('ventana de 24 h de WhatsApp', () => {
    const ahora = Date.parse('2026-11-11T15:00:00Z');
    expect(fueraDeVentanaWhatsapp('2026-11-11T01:00:00Z', ahora)).toBe(false);
    expect(fueraDeVentanaWhatsapp('2026-11-10T14:00:00Z', ahora)).toBe(true);
    expect(fueraDeVentanaWhatsapp(null, ahora)).toBe(true);
  });
});

describe('errorDeEnvio', () => {
  it('WhatsApp fuera de la ventana pide plantilla (TEMPLATE_REQUIRED, 131047 o 403)', () => {
    expect(errorDeEnvio(400, { error: 'Template required', code: 'TEMPLATE_REQUIRED' }, 'Zernio 400: Template required', 'whatsapp').message).toBe(MENSAJE_PLANTILLA);
    expect(errorDeEnvio(400, { error: { message: '(#131047) Re-engagement message' } }, 'Zernio 400', 'whatsapp').message).toBe(MENSAJE_PLANTILLA);
    expect(errorDeEnvio(403, {}, 'Zernio 403: Forbidden', 'whatsapp').message).toBe(MENSAJE_PLANTILLA);
    expect(errorDeEnvio(403, {}, 'Zernio 403: Forbidden', 'whatsapp').codigo).toBe('datos');
  });
  it('Instagram fuera de la ventana no habla de plantillas', () => {
    const e = errorDeEnvio(400, { error: 'This message is sent outside of allowed window.' }, 'Zernio 400', 'instagram');
    expect(e.message).toMatch(/Instagram ya no deja responder/);
  });
  it('otra app tiene el control (409 not_thread_owner)', () => {
    const e = errorDeEnvio(409, { error: 'not_thread_owner', code: 'not_thread_owner' }, 'Zernio 409', 'messenger');
    expect(e.codigo).toBe('ocupado');
    expect(e.message).toMatch(/Otra app tiene el control/);
  });
  it('conversación que ya no existe, cupo agotado, reconexión y llave', () => {
    expect(errorDeEnvio(404, { error: 'Conversation not found' }, 'Zernio 404', 'instagram').codigo).toBe('no_encontrado');
    expect(errorDeEnvio(403, { code: 'message_allowance_exceeded' }, 'Zernio 403: message_allowance_exceeded', 'whatsapp').message).toMatch(/cupo de mensajes/);
    expect(errorDeEnvio(400, { error: 'Facebook tokens expired. Please reconnect.' }, 'Zernio 400', 'messenger').message).toMatch(/necesita reconectarse/);
    expect(errorDeEnvio(401, {}, 'Zernio 401', 'whatsapp').codigo).toBe('conexion');
    expect(errorDeEnvio(0, null, 'Falta ZERNIO_API_KEY', 'whatsapp').message).toMatch(/ZERNIO_API_KEY/);
  });
  it('lo demás: 4xx con el motivo, 5xx como problema de conexión', () => {
    expect(errorDeEnvio(400, { error: 'Bad thing' }, 'Zernio 400: Bad thing', 'instagram').message).toMatch(/^Instagram no aceptó el mensaje: Bad thing/);
    expect(errorDeEnvio(502, {}, 'Zernio 502: upstream', 'instagram').codigo).toBe('conexion');
  });
  it('plantillas: no aprobada o con datos de más', () => {
    expect(errorDePlantilla(400, { error: 'Template not found in phase template_lookup' }, 'Zernio 400').message).toMatch(/no está aprobada/);
    expect(errorDePlantilla(400, { error: 'INVALID_TEMPLATE_PARAMS' }, 'Zernio 400').message).toMatch(/Faltan o sobran datos/);
  });
});

describe('plantillas de WhatsApp', () => {
  const meta = {
    id: '123',
    name: 'confirmacion_reserva',
    language: 'es',
    category: 'UTILITY',
    status: 'APPROVED',
    components: [
      { type: 'HEADER', format: 'TEXT', text: 'Hola {{1}}' },
      { type: 'BODY', text: 'Su reserva del {{1}} al {{2}} está confirmada.' },
      { type: 'FOOTER', text: 'Natural Lodge Caño Negro' },
      { type: 'BUTTONS', buttons: [{ type: 'QUICK_REPLY', text: 'Gracias' }] },
    ],
  };
  it('lee la forma de Meta y cuenta las variables del encabezado y el cuerpo', () => {
    const p = leerPlantilla(meta);
    expect(p).toMatchObject({ nombre: 'confirmacion_reserva', idioma: 'es', estado: 'APPROVED', encabezado: 'Hola {{1}}', pie: 'Natural Lodge Caño Negro', botones: ['Gracias'], variables: 3 });
    expect(contarVariables('{{1}} y {{3}}')).toBe(3);
  });
  it('el texto que le llega a la persona (los parámetros van en orden: encabezado, después cuerpo)', () => {
    const p = leerPlantilla(meta);
    expect(textoConVariables(p, ['Ana', '20 nov', '22 nov'])).toBe('Hola Ana\n\nSu reserva del 20 nov al 22 nov está confirmada.');
  });
  it('aprobadas primero', () => {
    const lista = [leerPlantilla({ ...meta, name: 'b', status: 'PENDING' }), leerPlantilla({ ...meta, name: 'z' }), leerPlantilla({ ...meta, name: 'a', status: 'REJECTED' })];
    expect(ordenarPlantillas(lista).map((p) => p.nombre)).toEqual(['z', 'b', 'a']);
  });
});
