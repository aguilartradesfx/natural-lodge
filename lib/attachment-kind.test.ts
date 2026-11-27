import { describe, it, expect } from 'vitest';
import { identificarAdjunto } from './attachment-kind';

/** Un fetch de mentira que solo contesta el Content-Type que le pidamos. */
function respondeCon(contentType: string | null, ok = true): typeof fetch {
  return (async () => ({
    ok,
    headers: new Headers(contentType ? { 'content-type': contentType } : {}),
  })) as unknown as typeof fetch;
}

describe('identificarAdjunto', () => {
  it('reconoce una nota de voz por su content-type', () => {
    // Instagram sirve el audio sin extensión; la única pista es la cabecera.
    return expect(
      identificarAdjunto('https://lookaside.fbsbx.com/x?id=1', respondeCon('audio/ogg; codecs=opus')),
    ).resolves.toBe('audio');
  });

  it('reconoce una imagen por su content-type', () => {
    return expect(
      identificarAdjunto('https://lookaside.fbsbx.com/x?id=1', respondeCon('image/jpeg')),
    ).resolves.toBe('image');
  });

  it('devuelve null para lo que no sabemos leer', () => {
    return expect(
      identificarAdjunto('https://x.com/a', respondeCon('application/pdf')),
    ).resolves.toBeNull();
  });

  it('devuelve null si el servidor no dice el tipo', () => {
    return expect(identificarAdjunto('https://x.com/a', respondeCon(null))).resolves.toBeNull();
  });

  it('no revienta si la petición falla', () => {
    const explota = (async () => {
      throw new Error('ECONNRESET');
    }) as unknown as typeof fetch;
    return expect(identificarAdjunto('https://x.com/a', explota)).resolves.toBeNull();
  });
});
