// Tipos de archivo de los adjuntos (lógica pura, sin red): extensión por MIME, tipo por lo
// que dice Zernio y qué attachmentType mandar al enviar.

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Obj = Record<string, any>;

const EXT: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
  'audio/ogg': '.ogg',
  'audio/opus': '.opus',
  'audio/mpeg': '.mp3',
  'audio/mp4': '.m4a',
  'audio/aac': '.aac',
  'audio/amr': '.amr',
  'video/mp4': '.mp4',
  'video/quicktime': '.mov',
  'video/3gpp': '.3gp',
  'application/pdf': '.pdf',
};

export function extensionDeMime(mime: string): string {
  return EXT[mime.toLowerCase()] ?? '';
}

/** MIME aproximado por el `type` que manda Zernio, cuando la descarga no lo dice. */
export function tipoDeAdjunto(a: Obj): string {
  const t = String(a.type ?? '').toLowerCase();
  if (t === 'image' || t === 'sticker') return 'image/jpeg';
  if (t === 'audio' || t === 'voice') return 'audio/ogg';
  if (t === 'video') return 'video/mp4';
  return 'application/octet-stream';
}

/** attachmentType para el envío: por la extensión de la URL. */
export function tipoEnvio(url: string): 'image' | 'video' | 'audio' | 'file' {
  let ext = '';
  try {
    ext = (/\.([a-z0-9]{2,5})$/i.exec(new URL(url).pathname)?.[1] ?? '').toLowerCase();
  } catch {
    /* URL inválida: archivo */
  }
  if (['jpg', 'jpeg', 'png', 'webp', 'gif'].includes(ext)) return 'image';
  if (['mp4', 'mov', '3gp', 'webm'].includes(ext)) return 'video';
  if (['ogg', 'opus', 'mp3', 'm4a', 'aac', 'amr', 'wav'].includes(ext)) return 'audio';
  return 'file';
}

export function nombreDeUrl(url: string): string {
  try {
    const u = new URL(url);
    const ultimo = u.pathname.split('/').filter(Boolean).pop();
    return ultimo ? decodeURIComponent(ultimo) : 'archivo';
  } catch {
    return 'archivo';
  }
}
