import type { ProcessedMessage } from '@/lib/chatbot-message';
import type { AdjuntoIdentificado } from '@/lib/attachment-kind';

/**
 * Convierte el adjunto de un mensaje en texto que el agente pueda leer.
 *
 * Las dependencias se inyectan para poder probar el ruteo de tipos sin
 * llamar a Claude ni al transcriptor.
 */
export type MediaDeps = {
  describeImage: (url: string) => Promise<string>;
  transcribeAudio: (url: string) => Promise<string>;
  identificar: (url: string) => Promise<AdjuntoIdentificado>;
  /** Para dejar rastro del fallo sin acoplar esto al log de workflows. */
  onError?: (node: string, err: unknown) => void | Promise<void>;
};

/**
 * `texto` es lo que se le manda al agente. `respuesta` es un mensaje ya
 * listo para el huésped: no hubo nada que leer y hay que decírselo.
 */
export type MediaResuelta = { texto: string } | { respuesta: string };

const SIN_AUDIO =
  'Por el momento no puedo procesar audios. Si querés contarme con palabras de qué se trata, con gusto te ayudo.';

const SIN_ADJUNTO =
  'Recibí tu archivo pero no pude abrirlo. Si querés contarme con palabras de qué se trata, con gusto te ayudo.';

function conImagen(desc: string, caption: string): string {
  return caption
    ? `[El usuario envió una imagen. Descripción]: ${desc}\n\nMensaje del usuario: ${caption}`
    : `[El usuario envió una imagen. Descripción]: ${desc}\n\n(El usuario no escribió texto adicional)`;
}

export async function resolverMedia(
  p: ProcessedMessage,
  deps: MediaDeps,
): Promise<MediaResuelta> {
  const url = p.attachmentUrl || '';
  const caption = p.message || '';

  // Un adjunto que la URL no identifica todavía puede ser una foto o una
  // nota de voz: Instagram y Facebook los sirven sin extensión. Se pregunta
  // por el `Content-Type` antes de darse por vencido.
  let tipo: ProcessedMessage['messageType'] = p.messageType;
  if (tipo === 'desconocido' && url) {
    const identificado = await deps.identificar(url);
    if (identificado) tipo = identificado;
  }

  if (tipo === 'image' && url) {
    const desc = await deps
      .describeImage(url)
      .catch(() => 'No se pudo procesar la imagen');
    return { texto: conImagen(desc, caption) };
  }

  if (tipo === 'audio' && url) {
    try {
      const trans = await deps.transcribeAudio(url);
      return { texto: `[El usuario envió un audio. Transcripción]: ${trans}` };
    } catch (err) {
      await deps.onError?.('transcribe', err);
      return { respuesta: SIN_AUDIO };
    }
  }

  // Adjunto ilegible: lo que el huésped escribió sigue valiendo. Tirarlo era
  // el bug del 29-ago — llegó "😍" con un sticker y el bot contestó un error
  // en vez de contestarle a la persona.
  if (caption) return { texto: caption };
  if (tipo === 'desconocido') return { respuesta: SIN_ADJUNTO };

  return { texto: '' };
}
