import { describe, expect, it } from 'vitest';
import {
  construirPayloadEdicion,
  construirPayloadPost,
  contarCaracteres,
  contarHashtags,
  hayErrores,
  limpiarColaboradores,
  payloadReprogramar,
  problemaArchivo,
  rutaArchivo,
  validarPublicacion,
  type DatosPublicacion,
} from './payload';

const IG = { plataforma: 'instagram' as const, cuentaId: '6af4b1507d0307ebf8dbd7a2' };
const FB = { plataforma: 'facebook' as const, cuentaId: '6af4b5b798057af991927a4e' };
const GBP = { plataforma: 'googlebusiness' as const, cuentaId: 'gbp1' };
const FOTO = { url: 'https://x.supabase.co/storage/v1/object/public/redes-medios/a.jpg', tipo: 'image' as const };
const FOTO2 = { url: 'https://x.supabase.co/storage/v1/object/public/redes-medios/b.jpg', tipo: 'image' as const };
const VIDEO = { url: 'https://x.supabase.co/storage/v1/object/public/redes-medios/c.mp4', tipo: 'video' as const };

function datos(p: Partial<DatosPublicacion> = {}): DatosPublicacion {
  return { contenido: 'Amanecer en el río Frío #CañoNegro', cuentas: [IG, FB], medios: [FOTO], opciones: {}, ...p };
}

const mensajes = (d: DatosPublicacion, nivel: 'error' | 'aviso' = 'error') =>
  validarPublicacion(d)
    .filter((x) => x.nivel === nivel)
    .map((x) => x.mensaje)
    .join(' | ');

describe('construirPayloadPost (forma de POST /v1/posts)', () => {
  it('programar: scheduledFor en UTC, timezone de Costa Rica y metadata con el id de la fila', () => {
    const p = construirPayloadPost(datos(), { modo: 'programar', programadaPara: '2026-11-20T15:30:00.000Z', publicacionId: 'fila-1' });
    expect(p).toEqual({
      content: 'Amanecer en el río Frío #CañoNegro',
      mediaItems: [{ type: 'image', url: FOTO.url }],
      platforms: [
        { platform: 'instagram', accountId: IG.cuentaId },
        { platform: 'facebook', accountId: FB.cuentaId },
      ],
      scheduledFor: '2026-11-20T15:30:00.000Z',
      timezone: 'America/Costa_Rica',
      metadata: { publicacionId: 'fila-1' },
    });
    expect(p.publishNow).toBeUndefined();
  });

  it('publicar ahora: publishNow sin scheduledFor', () => {
    const p = construirPayloadPost(datos(), { modo: 'publicar' });
    expect(p.publishNow).toBe(true);
    expect(p.scheduledFor).toBeUndefined();
    expect(p.timezone).toBeUndefined();
  });

  it('programar sin fecha lanza', () => {
    expect(() => construirPayloadPost(datos(), { modo: 'programar' })).toThrow();
  });

  it('texto solo en Facebook: sin mediaItems', () => {
    const p = construirPayloadPost(datos({ cuentas: [FB], medios: [] }), { modo: 'publicar' });
    expect(p.mediaItems).toBeUndefined();
    expect(p.platforms).toEqual([{ platform: 'facebook', accountId: FB.cuentaId }]);
  });

  it('carrusel con texto alternativo (altText solo en fotos)', () => {
    const p = construirPayloadPost(datos({ medios: [{ ...FOTO, alt: '  Garza en el río ' }, VIDEO, FOTO2] }), { modo: 'publicar' });
    expect(p.mediaItems).toEqual([
      { type: 'image', url: FOTO.url, altText: 'Garza en el río' },
      { type: 'video', url: VIDEO.url },
      { type: 'image', url: FOTO2.url },
    ]);
  });

  it('historia de Instagram: contentType story y, con varios medios, customMedia con el primero', () => {
    const p = construirPayloadPost(datos({ cuentas: [IG], medios: [FOTO, FOTO2], opciones: { instagram: { tipo: 'story', colaboradores: ['@alguien'] } } }), { modo: 'publicar' });
    expect(p.platforms[0]).toEqual({
      platform: 'instagram',
      accountId: IG.cuentaId,
      customMedia: [{ type: 'image', url: FOTO.url }],
      platformSpecificData: { contentType: 'story' },
    });
  });

  it('Reel de Instagram: sin contentType (un video solo es Reel) y shareToFeed solo si es false', () => {
    const reel = (compartirEnFeed?: boolean) =>
      construirPayloadPost(datos({ cuentas: [IG], medios: [VIDEO], opciones: { instagram: { tipo: 'reel', compartirEnFeed } } }), { modo: 'publicar' }).platforms[0];
    expect(reel()).toEqual({ platform: 'instagram', accountId: IG.cuentaId });
    expect(reel(true)).toEqual({ platform: 'instagram', accountId: IG.cuentaId });
    expect(reel(false)).toEqual({ platform: 'instagram', accountId: IG.cuentaId, platformSpecificData: { shareToFeed: false } });
  });

  it('colaboradores de Instagram limpios y como mucho 3', () => {
    const p = construirPayloadPost(datos({ cuentas: [IG], opciones: { instagram: { colaboradores: ['@Uno', 'dos', ' uno ', 'tres', 'cuatro'] } } }), { modo: 'publicar' });
    expect(p.platforms[0].platformSpecificData).toEqual({ collaborators: ['uno', 'dos', 'tres'] });
  });

  it('primer comentario de Facebook en platformSpecificData de esa entrada, no en Instagram', () => {
    const p = construirPayloadPost(datos({ opciones: { facebook: { primerComentario: '  Reservá en canonegrolodge.com ' } } }), { modo: 'publicar' });
    expect(p.platforms[0].platformSpecificData).toBeUndefined();
    expect(p.platforms[1]).toEqual({ platform: 'facebook', accountId: FB.cuentaId, platformSpecificData: { firstComment: 'Reservá en canonegrolodge.com' } });
  });

  it('Google Business Profile con varias fotos: customMedia con la primera foto', () => {
    const p = construirPayloadPost(datos({ cuentas: [GBP], medios: [FOTO, FOTO2] }), { modo: 'publicar' });
    expect(p.platforms[0]).toEqual({ platform: 'googlebusiness', accountId: 'gbp1', customMedia: [{ type: 'image', url: FOTO.url }] });
  });

  it('edición (PUT): todo el contenido y platforms, sin publishNow ni metadata', () => {
    const p = construirPayloadEdicion(datos(), '2026-11-21T14:00:00.000Z');
    expect(p.platforms).toHaveLength(2);
    expect(p.scheduledFor).toBe('2026-11-21T14:00:00.000Z');
    expect(p.timezone).toBe('America/Costa_Rica');
    expect(p.publishNow).toBeUndefined();
    expect(p.metadata).toBeUndefined();
  });

  it('reprogramar (arrastrar): solo la hora nueva', () => {
    expect(payloadReprogramar('2026-11-21T14:00:00Z')).toEqual({ scheduledFor: '2026-11-21T14:00:00.000Z', timezone: 'America/Costa_Rica' });
  });
});

describe('validarPublicacion y límites por red', () => {
  it('una publicación normal no tiene errores', () => {
    expect(hayErrores(validarPublicacion(datos()))).toBe(false);
  });

  it('sin redes elegidas', () => {
    expect(mensajes(datos({ cuentas: [] }))).toMatch(/al menos una red/);
  });

  it('Instagram necesita foto o video; Facebook no', () => {
    expect(mensajes(datos({ cuentas: [IG], medios: [] }))).toMatch(/Instagram necesita/);
    expect(hayErrores(validarPublicacion(datos({ cuentas: [FB], medios: [] })))).toBe(false);
  });

  it('límite de caracteres: Instagram 2.200, Facebook 63.206, Google Business 1.500', () => {
    const t = (n: number) => 'a'.repeat(n);
    expect(mensajes(datos({ contenido: t(2200) }))).toBe('');
    expect(mensajes(datos({ contenido: t(2201) }))).toMatch(/Instagram acepta hasta 2\D?200\./);
    expect(mensajes(datos({ cuentas: [FB], contenido: t(63206) }))).toBe('');
    expect(mensajes(datos({ cuentas: [FB], contenido: t(63207) }))).toMatch(/Facebook acepta hasta 63\D?206\./);
    expect(mensajes(datos({ cuentas: [GBP], contenido: t(1501) }))).toMatch(/hasta 1\D?500\./);
  });

  it('los emojis cuentan como un carácter', () => {
    expect(contarCaracteres('🐊🦜 río')).toBe(6);
  });

  it('Instagram: hasta 30 hashtags', () => {
    const tags = Array.from({ length: 31 }, (_, i) => `#tag${i}`).join(' ');
    expect(contarHashtags(tags)).toBe(31);
    expect(contarHashtags('correo#no #sí #CañoNegro')).toBe(2);
    expect(mensajes(datos({ contenido: tags }))).toMatch(/30 hashtags/);
  });

  it('Reel: un solo video', () => {
    const reel = { instagram: { tipo: 'reel' as const } };
    expect(mensajes(datos({ cuentas: [IG], medios: [FOTO], opciones: reel }))).toMatch(/solo video/);
    expect(mensajes(datos({ cuentas: [IG], medios: [VIDEO, VIDEO], opciones: reel }))).toMatch(/solo video/);
    expect(mensajes(datos({ cuentas: [IG], medios: [VIDEO], opciones: reel }))).toBe('');
  });

  it('historia: avisos (solo el primer medio, sin texto), no errores', () => {
    const d = datos({ cuentas: [IG], medios: [FOTO, FOTO2], opciones: { instagram: { tipo: 'story' } } });
    expect(mensajes(d)).toBe('');
    expect(mensajes(d, 'aviso')).toMatch(/primera foto/);
    expect(mensajes(d, 'aviso')).toMatch(/no muestran el texto/);
  });

  it('feed con un solo video avisa que sale como Reel', () => {
    expect(mensajes(datos({ cuentas: [IG], medios: [VIDEO] }), 'aviso')).toMatch(/sale como Reel/);
  });

  it('Facebook: no mezcla fotos y videos, un video, hasta 10 fotos', () => {
    expect(mensajes(datos({ cuentas: [FB], medios: [FOTO, VIDEO] }))).toMatch(/no mezcla/);
    expect(mensajes(datos({ cuentas: [FB], medios: [VIDEO, VIDEO] }))).toMatch(/un solo video/);
    expect(mensajes(datos({ cuentas: [FB], medios: Array(11).fill(FOTO) }))).toMatch(/hasta 10 fotos/);
  });

  it('Instagram carrusel hasta 20, y colaboradores hasta 3', () => {
    expect(mensajes(datos({ cuentas: [IG], medios: Array(21).fill(FOTO) }))).toMatch(/hasta 20/);
    expect(mensajes(datos({ cuentas: [IG], opciones: { instagram: { colaboradores: ['a', 'b', 'c', 'd'] } } }))).toMatch(/3 colaboradores/);
  });

  it('Google Business Profile: sin videos y con texto', () => {
    expect(mensajes(datos({ cuentas: [GBP], medios: [VIDEO] }))).toMatch(/no acepta videos/);
    expect(mensajes(datos({ cuentas: [GBP], contenido: ' ', medios: [FOTO] }))).toMatch(/necesita texto/);
  });

  it('una sola cuenta por red', () => {
    expect(mensajes(datos({ cuentas: [IG, { ...IG, cuentaId: 'otra' }] }))).toMatch(/una sola cuenta de Instagram/);
  });

  it('limpiarColaboradores', () => {
    expect(limpiarColaboradores(['@@Lodge', '', ' lodge ', 'Otro'])).toEqual(['lodge', 'otro']);
  });
});

describe('archivos', () => {
  it('acepta fotos y videos de los formatos que publican Instagram y Facebook', () => {
    expect(problemaArchivo({ tipo: 'image/jpeg', tamano: 2_000_000 })).toBeNull();
    expect(problemaArchivo({ tipo: 'video/mp4', tamano: 50_000_000 })).toBeNull();
    expect(problemaArchivo({ tipo: 'image/gif', tamano: 1000, nombre: 'a.gif' })).toMatch(/"a.gif" no es/);
    expect(problemaArchivo({ tipo: 'image/png', tamano: 20 * 1024 * 1024 })).toMatch(/15 MB/);
    expect(problemaArchivo({ tipo: 'video/quicktime', tamano: 400 * 1024 * 1024 })).toMatch(/300 MB/);
  });

  it('ruta segura dentro del bucket', () => {
    expect(rutaArchivo('Garza Río Frío (1).JPG', new Date('2026-11-11T12:00:00Z'), 'k3y')).toBe('publicaciones/2026/11/k3y-garza-rio-frio-1.jpg');
    expect(rutaArchivo('sin-extension', new Date('2026-01-01T00:00:00Z'), 'x')).toBe('publicaciones/2026/01/x-sin-extension.bin');
  });
});
