/**
 * Identifica un adjunto cuya URL no dice de qué tipo es.
 *
 * WhatsApp llega por el CDN de GHL con extensión (`.ogg`, `.jpeg`) y se
 * resuelve mirando la URL. Instagram y Facebook no: Meta los sirve desde
 * `lookaside.fbsbx.com/ig_messaging_cdn/?asset_id=...&signature=...`, sin
 * nombre de archivo ni extensión. Ahí la única pista es el `Content-Type`.
 *
 * Devuelve null para todo lo que no sabemos convertir en texto (video, PDF,
 * o un servidor que no contesta): el caller decide qué responder.
 */
export type AdjuntoIdentificado = 'image' | 'audio' | null;

export async function identificarAdjunto(
  url: string,
  fetchImpl: typeof fetch = fetch,
): Promise<AdjuntoIdentificado> {
  let tipo = '';
  try {
    const res = await fetchImpl(url, { method: 'HEAD' });
    tipo = (res.headers.get('content-type') || '').toLowerCase();
  } catch {
    // Un CDN caído o que no acepta HEAD no debe tumbar la conversación.
    return null;
  }

  if (tipo.startsWith('audio/')) return 'audio';
  if (tipo.startsWith('image/')) return 'image';
  return null;
}
