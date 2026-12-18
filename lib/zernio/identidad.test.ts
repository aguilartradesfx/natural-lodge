import { describe, expect, it } from 'vitest';
import {
  autorDeSaliente,
  canalDePlataforma,
  claveNombre,
  coincidenciaUnica,
  conversacionYCuenta,
  correoDelEvento,
  escaparLike,
  escritoPorPersona,
  esEventoCorreo,
  externoDelCanal,
  fechaDelMensaje,
  hayQueAvisar,
  idMensaje,
  motivoPausa,
  origenSaliente,
  participanteDe,
  partirRemitente,
  pausaPorSaliente,
  resumenMensaje,
  textoDelMensaje,
  stickerDe,
} from './identidad';

// Forma del evento según docs/zernio/llms-full.txt ("Inbox webhooks", "WhatsApp inbox") y
// los eventos reales que vio EcoViva (api/_lib/crm/zernio.test.ts).
function entrante(o: { id?: string; texto?: string; telefono?: string; plataforma?: string } = {}) {
  return {
    id: `evt_${o.id ?? '1'}`,
    event: 'message.received',
    message: {
      id: `msg_${o.id ?? '1'}`,
      conversationId: 'conv_1',
      platform: o.plataforma ?? 'whatsapp',
      platformMessageId: `wamid.${o.id ?? '1'}`,
      direction: 'incoming',
      text: o.texto ?? 'Hola, ¿tienen habitaciones para el sábado?',
      attachments: [],
      sender: { id: '50688881111', phoneNumber: o.telefono ?? '+50688881111', businessScopedUserId: 'bsuid-1', name: 'Ana Mora' },
      sentAt: '2026-11-11T15:00:00Z',
      accountId: 'acc_wa1',
    },
    conversation: { id: 'conv_1', participantName: 'Ana Mora' },
    account: { accountId: 'acc_wa1', profileId: 'prof_1', platform: 'whatsapp' },
    metadata: null,
    timestamp: '2026-11-11T15:00:01Z',
  };
}

// Instagram tal como lo documenta Zernio (multi-tenant inbox).
const instagram = {
  id: 'evt_5f8e2a1c',
  event: 'message.received',
  message: {
    id: '66d4a1b2c3e4f5a6b7c8d9e1',
    conversationId: '66c3d2ae7b4f6c8d0e1f2a3b',
    platform: 'instagram',
    direction: 'incoming',
    text: 'Hi, is this still available?',
    sender: { id: '17841400000000000', name: 'Jane', username: 'jane_doe' },
  },
  conversation: { id: '66c3d2ae7b4f6c8d0e1f2a3b', status: 'active' },
  account: { id: '66b2e19d8c3f5a7e9d0b1c2d', accountId: '66b2e19d8c3f5a7e9d0b1c2d', profileId: '66a1f0c2a4b9d3e8f1a2b3c4', platform: 'instagram' },
  timestamp: '2027-01-04T14:00:03Z',
};

describe('canalDePlataforma', () => {
  it('Facebook es Messenger; lo que no es chat no cuenta', () => {
    expect(canalDePlataforma('facebook')).toBe('messenger');
    expect(canalDePlataforma('WhatsApp')).toBe('whatsapp');
    expect(canalDePlataforma('instagram')).toBe('instagram');
    expect(canalDePlataforma('tiktok')).toBeNull();
    expect(canalDePlataforma(undefined)).toBeNull();
  });
});

describe('participanteDe', () => {
  it('WhatsApp: el BSUID como id y el teléfono normalizado', () => {
    expect(participanteDe(entrante())).toMatchObject({ canal: 'whatsapp', externoId: 'bsuid-1', telefono: '+50688881111', nombre: 'Ana Mora' });
  });

  it('WhatsApp sin BSUID: el número sirve de id y de teléfono aunque venga sin +', () => {
    const e = entrante();
    e.message.sender = { id: '50688881111', phoneNumber: '50688881111', name: '+506 8888 1111' } as never;
    const p = participanteDe(e)!;
    expect(p.externoId).toBe('50688881111');
    expect(p.telefono).toBe('+50688881111');
    // Un número no es un nombre.
    expect(p.nombre).toBeNull();
  });

  it('Instagram: id del remitente y @usuario, sin teléfono', () => {
    expect(participanteDe(instagram)).toMatchObject({ canal: 'instagram', externoId: '17841400000000000', telefono: null, usuario: 'jane_doe', nombre: 'Jane' });
  });

  it('Facebook es Messenger', () => {
    const e = entrante({ plataforma: 'facebook' });
    e.message.sender = { id: 'psid-9', name: 'Luis' } as never;
    expect(participanteDe(e)).toMatchObject({ canal: 'messenger', externoId: 'psid-9', telefono: null, nombre: 'Luis' });
  });

  it('en un saliente la persona sale de la conversación, nunca del remitente (el lodge)', () => {
    const e = {
      event: 'message.sent',
      message: { id: 'm2', platform: 'instagram', direction: 'outgoing', text: 'Con gusto', sender: { id: 'lodge', name: 'naturallodgecanonegro' } },
      conversation: { id: 'c9', participantId: 'igsid-7', participantName: 'naomii_feralis', participantUsername: 'naomii_feralis' },
    };
    expect(participanteDe(e)).toMatchObject({ externoId: 'igsid-7', nombre: 'naomii_feralis', usuario: 'naomii_feralis' });
  });

  it('plataformas que no son de mensajería: null', () => {
    expect(participanteDe(entrante({ plataforma: 'tiktok' }))).toBeNull();
  });
});

describe('externoDelCanal', () => {
  it('WhatsApp guarda una fila por línea; Instagram y Messenger, una por persona', () => {
    expect(externoDelCanal({ canal: 'whatsapp', externoId: 'bsuid-1' }, 'acc_wa1')).toBe('acc_wa1:bsuid-1');
    expect(externoDelCanal({ canal: 'whatsapp', externoId: 'bsuid-1' }, 'acc_wa2')).toBe('acc_wa2:bsuid-1');
    expect(externoDelCanal({ canal: 'instagram', externoId: '1784' }, 'acc_ig')).toBe('1784');
  });
});

describe('ids, texto y fecha', () => {
  it('el id del mensaje es el de la plataforma (wamid) y si no, el de Zernio', () => {
    expect(idMensaje(entrante())).toBe('wamid.1');
    expect(idMensaje(instagram)).toBe('66d4a1b2c3e4f5a6b7c8d9e1');
    expect(idMensaje({ message: {} })).toBe('');
  });
  it('conversación y cuenta salen del mensaje o del bloque account', () => {
    expect(conversacionYCuenta(entrante())).toEqual({ conversacionId: 'conv_1', cuentaId: 'acc_wa1' });
    expect(conversacionYCuenta(instagram)).toEqual({ conversacionId: '66c3d2ae7b4f6c8d0e1f2a3b', cuentaId: '66b2e19d8c3f5a7e9d0b1c2d' });
  });
  it('texto vacío es null; el listado usa `message` en vez de `text`', () => {
    expect(textoDelMensaje({ text: '  ' })).toBeNull();
    expect(textoDelMensaje({ message: 'Hola' })).toBe('Hola');
  });
  it('una publicación compartida trae su texto (el 2-dic el asistente no vio "Know this bird?")', () => {
    const compartida = {
      text: null,
      attachments: [{ type: 'share', originalType: 'ig_post', url: 'https://x', payload: { url: 'https://x', title: 'Know this bird?\n\nSpotting this Montezuma oropendola at Cano Negro.' } }],
    };
    expect(textoDelMensaje(compartida)).toBe('[Compartió una publicación: «Know this bird?\n\nSpotting this Montezuma oropendola at Cano Negro.»]');
    expect(textoDelMensaje({ ...compartida, text: 'Look!' })).toBe('Look!\n\n[Compartió una publicación: «Know this bird?\n\nSpotting this Montezuma oropendola at Cano Negro.»]');
    // Una foto común no tiene título: no agrega nada.
    expect(textoDelMensaje({ text: null, attachments: [{ type: 'image', url: 'https://x' }] })).toBeNull();
    expect(textoDelMensaje({ text: null, attachments: [{ type: 'share', payload: { title: '  ' } }] })).toBeNull();
  });
  it('la fecha es la del envío, no la de llegada del webhook', () => {
    expect(fechaDelMensaje(entrante())).toBe('2026-11-11T15:00:00.000Z');
    expect(fechaDelMensaje(instagram)).toBe('2027-01-04T14:00:03.000Z');
  });
});

describe('quién mandó un saliente', () => {
  it('api = nosotros; broadcast/sequence/workflow = automatizaciones de Zernio', () => {
    expect(origenSaliente({ sentVia: 'api' })).toBe('api');
    expect(origenSaliente({ sentVia: 'broadcast' })).toBe('automatizacion');
    expect(origenSaliente({ sentVia: 'comment_automation' })).toBe('automatizacion');
    expect(autorDeSaliente({ sentVia: 'workflow' })).toBe('automatizacion');
  });
  it('human = bandeja de Zernio; null = la app del teléfono; ambos son personas', () => {
    expect(origenSaliente({ sentVia: 'human' })).toBe('zernio');
    expect(origenSaliente({ sentVia: null })).toBe('app');
    expect(escritoPorPersona({ sentVia: 'human' })).toBe(true);
    expect(escritoPorPersona({})).toBe(true);
    expect(escritoPorPersona({ sentVia: 'api' })).toBe(false);
    expect(escritoPorPersona({ source: 'meta_business_agent' })).toBe(false);
    expect(autorDeSaliente({ sentVia: null })).toBe('zernio');
  });
  it('motivo de la pausa del asistente', () => {
    expect(motivoPausa({ sentVia: 'human' }, 'instagram')).toBe('zernio:instagram');
    expect(motivoPausa({}, 'whatsapp')).toBe('app:whatsapp');
  });
  it('solo un saliente reciente escrito por una persona pausa al asistente', () => {
    const ahora = Date.parse('2026-11-11T16:00:00Z');
    const hace = (min: number) => new Date(ahora - min * 60_000).toISOString();
    expect(pausaPorSaliente({ direction: 'outgoing', sentVia: null }, hace(2), ahora)).toBe(true);
    expect(pausaPorSaliente({ direction: 'outgoing', sentVia: 'api' }, hace(2), ahora)).toBe(false);
    expect(pausaPorSaliente({ direction: 'outgoing', sentVia: null }, hace(13 * 60), ahora)).toBe(false);
    expect(pausaPorSaliente({ direction: 'incoming' }, hace(1), ahora)).toBe(false);
  });
});

describe('avisos', () => {
  it('avisa al contacto nuevo, al primer mensaje y después de 30 minutos de silencio', () => {
    expect(hayQueAvisar({ nuevo: true, anteriorEntrante: '2026-11-11T14:59:00Z', ocurrio: '2026-11-11T15:00:00Z' })).toBe(true);
    expect(hayQueAvisar({ nuevo: false, anteriorEntrante: null, ocurrio: '2026-11-11T15:00:00Z' })).toBe(true);
    expect(hayQueAvisar({ nuevo: false, anteriorEntrante: '2026-11-11T14:50:00Z', ocurrio: '2026-11-11T15:00:00Z' })).toBe(false);
    expect(hayQueAvisar({ nuevo: false, anteriorEntrante: '2026-11-11T14:20:00Z', ocurrio: '2026-11-11T15:00:00Z' })).toBe(true);
  });
  it('resumen del mensaje para la campana', () => {
    expect(resumenMensaje('Hola', [], null)).toBe('Hola');
    expect(resumenMensaje(null, [{ tipo: 'audio/ogg' }], 'quiero reservar')).toBe('🎤 quiero reservar');
    expect(resumenMensaje(null, [{ tipo: 'audio/ogg' }], null)).toBe('🎤 Nota de voz');
    expect(resumenMensaje(null, [{ tipo: 'image/jpeg' }], null)).toBe('📷 Foto');
  });
});

describe('coincidencias por nombre', () => {
  const candidatos = [
    { id: 'a', nombre: 'Juan', apellidos: 'Pablo González' },
    { id: 'b', nombre: 'dianatruque', apellidos: null },
    { id: 'c', nombre: 'Ana', apellidos: 'Mora' },
    { id: 'd', nombre: 'Ana', apellidos: 'Mora' },
  ];
  it('nombre completo igual sin tildes, o el @usuario guardado como nombre', () => {
    expect(coincidenciaUnica(candidatos, { nombre: 'Juan Pablo Gonzalez', usuario: null })?.id).toBe('a');
    expect(coincidenciaUnica(candidatos, { nombre: 'Diana T', usuario: 'diana.truque' })?.id).toBe('b');
  });
  it('si hay dos iguales no se adivina; los nombres muy cortos no cuentan', () => {
    expect(coincidenciaUnica(candidatos, { nombre: 'Ana Mora', usuario: null })).toBeNull();
    expect(coincidenciaUnica(candidatos, { nombre: 'Al', usuario: null })).toBeNull();
  });
  it('claveNombre y escaparLike', () => {
    expect(claveNombre('José_Pérez')).toBe('joseperez');
    expect(escaparLike('ana_mora%')).toBe('ana\\_mora\\%');
  });
});

describe('correo entrante', () => {
  it('se reconoce por la plataforma o por metadata.email', () => {
    expect(esEventoCorreo({ message: { platform: 'google' } })).toBe(true);
    expect(esEventoCorreo({ account: { platform: 'imap' }, message: {} })).toBe(true);
    expect(esEventoCorreo({ message: { platform: 'whatsapp' } })).toBe(false);
  });
  it('remitente y asunto', () => {
    expect(partirRemitente('Ana Mora <Ana@Agencia.com>')).toEqual({ email: 'ana@agencia.com', nombre: 'Ana Mora' });
    expect(correoDelEvento({ message: { platform: 'google', sender: { id: 'ana@agencia.com', name: 'Ana' }, metadata: { email: { subject: 'Re: tarifas 2027' } } } })).toEqual({
      email: 'ana@agencia.com',
      nombre: 'Ana',
      asunto: 'Re: tarifas 2027',
    });
  });
});

describe('stickerDe', () => {
  it('reconoce el pulgar de Messenger', () => {
    expect(stickerDe([{ type: 'image', payload: { sticker_id: 369239263222822 } }])).toBe('like');
  });
  it('marca otros stickers (WhatsApp, Instagram)', () => {
    expect(stickerDe([{ type: 'sticker', url: 'https://x/y.webp' }])).toBe('otro');
    expect(stickerDe([{ type: 'image', payload: { sticker_id: '123' } }])).toBe('otro');
  });
  it('una foto común no es sticker', () => {
    expect(stickerDe([{ type: 'image', url: 'https://x/foto.jpg' }])).toBeNull();
    expect(stickerDe(undefined)).toBeNull();
  });
});
