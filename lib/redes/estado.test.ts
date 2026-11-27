import { describe, expect, it } from 'vitest';
import { accionesPermitidas, cambioDesdeEvento, estadoDesdeZernio, idsDelEvento, resultadosDesdePost, type FilaEstado } from './estado';

const programada: FilaEstado = { estado: 'programada', resultados: {} };

describe('estadoDesdeZernio', () => {
  it('mapea cada estado de Zernio', () => {
    expect(estadoDesdeZernio('draft')).toBe('borrador');
    expect(estadoDesdeZernio('pending_approval')).toBe('borrador');
    expect(estadoDesdeZernio('scheduled')).toBe('programada');
    expect(estadoDesdeZernio('publishing')).toBe('publicando');
    expect(estadoDesdeZernio('published')).toBe('publicada');
    expect(estadoDesdeZernio('partial')).toBe('parcial');
    expect(estadoDesdeZernio('failed')).toBe('fallida');
    expect(estadoDesdeZernio('cancelled')).toBe('cancelada');
    expect(estadoDesdeZernio('raro')).toBeNull();
  });
});

describe('idsDelEvento', () => {
  it('lee metadata.publicacionId y post.id', () => {
    expect(idsDelEvento({ event: 'post.published', post: { id: 'p1', metadata: { publicacionId: 'fila-1' } } })).toEqual({ publicacionId: 'fila-1', postId: 'p1' });
    expect(idsDelEvento({ event: 'post.failed', post: { _id: 'p2' } })).toEqual({ publicacionId: null, postId: 'p2' });
  });
});

describe('resultadosDesdePost', () => {
  it('toma platformPostUrl (API) o publishedUrl (webhook) y el error por red', () => {
    const r = resultadosDesdePost({
      platforms: [
        { platform: 'instagram', accountId: 'ig', status: 'published', publishedUrl: 'https://www.instagram.com/p/X/' },
        { platform: 'facebook', accountId: { _id: 'fb' }, status: 'failed', errorMessage: 'Token vencido', errorCategory: 'auth_expired' },
      ],
    });
    expect(r.instagram).toMatchObject({ estado: 'publicada', url: 'https://www.instagram.com/p/X/', error: null, cuentaId: 'ig' });
    expect(r.facebook).toMatchObject({ estado: 'fallida', url: null, error: 'Token vencido', categoria: 'auth_expired', cuentaId: 'fb' });
  });
});

describe('cambioDesdeEvento (webhooks post.*)', () => {
  it('post.published: publicada, enlaces y fecha', () => {
    const c = cambioDesdeEvento(
      {
        id: 'evt_1',
        event: 'post.published',
        post: {
          id: 'p1',
          status: 'published',
          scheduledFor: '2027-01-04T14:00:00Z',
          publishedAt: '2027-01-04T14:00:03Z',
          platforms: [{ platform: 'instagram', accountId: 'ig', status: 'published', publishedUrl: 'https://www.instagram.com/p/abc/' }],
        },
        timestamp: '2027-01-04T14:00:03Z',
      },
      programada,
    );
    expect(c).toMatchObject({ estado: 'publicada', error: null, publicada_at: '2027-01-04T14:00:03.000Z' });
    expect(c?.resultados?.instagram.url).toBe('https://www.instagram.com/p/abc/');
  });

  it('post.partial: parcial con el error de la red que falló', () => {
    const c = cambioDesdeEvento(
      {
        event: 'post.partial',
        post: {
          id: 'p1',
          publishedAt: '2027-01-04T14:00:05Z',
          platforms: [
            { platform: 'instagram', status: 'failed', errorMessage: 'Media processing failed: video too short for Reels' },
            { platform: 'facebook', status: 'published', platformPostUrl: 'https://www.facebook.com/1/posts/2' },
          ],
        },
      },
      programada,
    );
    expect(c?.estado).toBe('parcial');
    expect(c?.error).toBe('Instagram: Media processing failed: video too short for Reels');
    expect(c?.publicada_at).toBe('2027-01-04T14:00:05.000Z');
  });

  it('post.failed: fallida sin fecha de publicación', () => {
    const c = cambioDesdeEvento({ event: 'post.failed', post: { platforms: [{ platform: 'facebook', status: 'failed', errorMessage: 'Imagen muy grande' }] } }, programada);
    expect(c?.estado).toBe('fallida');
    expect(c?.error).toBe('Facebook: Imagen muy grande');
    expect(c?.publicada_at).toBeUndefined();
  });

  it('post.scheduled: programada con la hora de Zernio, también después de un reintento', () => {
    expect(cambioDesdeEvento({ event: 'post.scheduled', post: { scheduledFor: '2026-11-20T15:30:00Z' } }, { estado: 'fallida', resultados: {} })).toEqual({
      estado: 'programada',
      error: null,
      programada_para: '2026-11-20T15:30:00.000Z',
    });
  });

  it('post.scheduled no hace retroceder una publicada', () => {
    expect(cambioDesdeEvento({ event: 'post.scheduled', post: {} }, { estado: 'publicada', resultados: {} })).toBeNull();
  });

  it('post.cancelled: cancelada con explicación', () => {
    const c = cambioDesdeEvento({ event: 'post.cancelled', post: { id: 'p1' } }, programada);
    expect(c?.estado).toBe('cancelada');
    expect(c?.error).toMatch(/desconectó/);
  });

  it('post.platform.published: solo esa red y la fila pasa a publicando', () => {
    const c = cambioDesdeEvento({ event: 'post.platform.published', post: { id: 'p1' }, platform: { platform: 'facebook', platformPostUrl: 'https://fb/1' } }, programada);
    expect(c?.estado).toBe('publicando');
    expect(c?.resultados?.facebook).toMatchObject({ estado: 'publicada', url: 'https://fb/1' });
  });

  it('post.platform.failed con solo el nombre de la red', () => {
    const c = cambioDesdeEvento({ event: 'post.platform.failed', platform: 'instagram', errorMessage: 'Duplicate content detected.' }, { estado: 'publicando', resultados: {} });
    expect(c?.estado).toBeUndefined();
    expect(c?.resultados?.instagram).toMatchObject({ estado: 'fallida', error: 'Duplicate content detected.' });
  });

  it('post.platform.deleted: la red queda eliminada sin tocar el estado', () => {
    const actual: FilaEstado = {
      estado: 'publicada',
      resultados: { instagram: { plataforma: 'instagram', cuentaId: 'ig', estado: 'publicada', url: 'https://ig/p', error: null, categoria: null, publicadaAt: null } },
    };
    const c = cambioDesdeEvento({ event: 'post.platform.deleted', platform: 'instagram' }, actual);
    expect(c).toEqual({ resultados: { instagram: { ...actual.resultados.instagram, estado: 'eliminada' } } });
  });

  it('eventos que no aplican devuelven null', () => {
    expect(cambioDesdeEvento({ event: 'post.recycled', post: {} }, programada)).toBeNull();
    expect(cambioDesdeEvento({ event: 'post.external.created', post: {} }, programada)).toBeNull();
  });
});

describe('accionesPermitidas', () => {
  it('sigue las reglas de Zernio', () => {
    expect(accionesPermitidas('programada')).toMatchObject({ editar: true, mover: true, cancelar: true, reintentar: false });
    expect(accionesPermitidas('publicada')).toMatchObject({ editar: false, mover: false, cancelar: false, reintentar: false, borrar: false });
    expect(accionesPermitidas('fallida')).toMatchObject({ reintentar: true, editar: true });
    expect(accionesPermitidas('parcial')).toMatchObject({ reintentar: true, editar: false });
  });
});
