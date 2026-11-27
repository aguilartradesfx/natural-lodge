import { describe, it, expect } from 'vitest';
import { resolverMedia, type MediaDeps } from './media';
import type { ProcessedMessage } from './chatbot-message';

const deps = (over: Partial<MediaDeps> = {}): MediaDeps => ({
  describeImage: async () => 'una foto de un tucán',
  transcribeAudio: async () => 'quiero reservar para diciembre',
  identificar: async () => null,
  ...over,
});

const msg = (over: Partial<ProcessedMessage>): ProcessedMessage => ({
  procesable: true,
  messageType: 'text',
  inboundChannel: 'IG',
  message: '',
  ...over,
});

describe('resolverMedia — adjuntos que la URL sí identifica', () => {
  it('describe una imagen y conserva el texto que la acompaña', async () => {
    const r = await resolverMedia(
      msg({ messageType: 'image', attachmentUrl: 'https://x.com/a.jpg', message: '¿es acá?' }),
      deps(),
    );
    expect(r).toEqual({ texto: expect.stringContaining('una foto de un tucán') });
    expect((r as { texto: string }).texto).toContain('¿es acá?');
  });

  it('transcribe un audio', async () => {
    const r = await resolverMedia(
      msg({ messageType: 'audio', attachmentUrl: 'https://x.com/a.ogg' }),
      deps(),
    );
    expect((r as { texto: string }).texto).toContain('quiero reservar para diciembre');
  });

  it('avisa cuando la transcripción falla, en vez de quedarse mudo', async () => {
    const r = await resolverMedia(
      msg({ messageType: 'audio', attachmentUrl: 'https://x.com/a.ogg' }),
      deps({
        transcribeAudio: async () => {
          throw new Error('whisper 500');
        },
      }),
    );
    expect(r).toHaveProperty('respuesta');
  });
});

describe('resolverMedia — adjuntos sin extensión (Instagram/Facebook)', () => {
  const META = 'https://lookaside.fbsbx.com/ig_messaging_cdn/?asset_id=1&signature=abc';

  it('transcribe una nota de voz que la URL no identificaba', async () => {
    // Antes esto contestaba "solo puedo procesar texto, imágenes y audios":
    // ningún audio de Instagram llegaba nunca al transcriptor.
    const r = await resolverMedia(
      msg({ messageType: 'desconocido', attachmentUrl: META }),
      deps({ identificar: async () => 'audio' }),
    );
    expect((r as { texto: string }).texto).toContain('quiero reservar para diciembre');
  });

  it('describe una imagen que la URL no identificaba', async () => {
    const r = await resolverMedia(
      msg({ messageType: 'desconocido', attachmentUrl: META }),
      deps({ identificar: async () => 'image' }),
    );
    expect((r as { texto: string }).texto).toContain('una foto de un tucán');
  });

  it('contesta el texto del huésped cuando el adjunto no se pudo identificar', async () => {
    // El caso del 29-ago: llegó "😍" con un sticker. El sticker da igual;
    // lo que el huésped escribió se contesta.
    const r = await resolverMedia(
      msg({ messageType: 'desconocido', attachmentUrl: META, message: '😍' }),
      deps({ identificar: async () => null }),
    );
    expect(r).toEqual({ texto: '😍' });
  });

  it('avisa solo cuando no hay ni adjunto legible ni texto', async () => {
    const r = await resolverMedia(
      msg({ messageType: 'desconocido', attachmentUrl: META, message: '' }),
      deps({ identificar: async () => null }),
    );
    expect(r).toHaveProperty('respuesta');
  });
});

describe('resolverMedia — texto puro', () => {
  it('lo devuelve tal cual', async () => {
    const r = await resolverMedia(msg({ message: 'buenas tardes' }), deps());
    expect(r).toEqual({ texto: 'buenas tardes' });
  });
});
