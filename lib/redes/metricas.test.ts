import { describe, expect, it } from 'vitest';
import {
  actividadDesdeRpc,
  mejoresPosts,
  normalizarPost,
  periodoDe,
  rangoPeriodo,
  rellenarSerie,
  serieInsight,
  sumar,
  totalInsight,
  ultimosPosts,
  variacion,
} from './metricas';

// Forma real de GET /v1/analytics (lectura del 11-nov-2026, recortada).
const POST_IG = {
  _id: '6af50f22e62c52fa632ac837',
  publishedAt: '2026-11-11T21:47:32.000Z',
  status: 'published',
  analytics: { impressions: 23, reach: 16, likes: 2, comments: 1, shares: 0, saves: 1, clicks: 0, views: 23, engagementRate: 0 },
  platform: 'instagram',
  platformPostUrl: 'https://www.instagram.com/p/abc/',
  thumbnailUrl: 'https://media.zernio.com/media/external-posts/x.jpg',
  mediaType: 'video',
  mediaItems: [{ type: 'video', url: 'https://media.zernio.com/x.mp4', thumbnail: 'https://media.zernio.com/x.jpg' }],
  mediaProductType: 'REELS',
  content: 'Atardecer en Caño Negro',
};

describe('normalizarPost', () => {
  it('toma métricas, enlace, miniatura y formato', () => {
    expect(normalizarPost(POST_IG)).toEqual({
      id: '6af50f22e62c52fa632ac837',
      postZernioId: null,
      plataforma: 'instagram',
      contenido: 'Atardecer en Caño Negro',
      publicadaAt: '2026-11-11T21:47:32.000Z',
      url: 'https://www.instagram.com/p/abc/',
      miniatura: 'https://media.zernio.com/media/external-posts/x.jpg',
      tipoMedio: 'video',
      formato: 'REELS',
      metricas: { impresiones: 23, alcance: 16, vistas: 23, meGusta: 2, comentarios: 1, compartidos: 0, guardados: 1, clics: 0, interaccion: 4 },
    });
  });

  it('sin thumbnailUrl usa la foto del primer medio', () => {
    const p = normalizarPost({ _id: '1', platform: 'facebook', mediaItems: [{ type: 'image', url: 'https://img/1.jpg' }], analytics: null });
    expect(p.miniatura).toBe('https://img/1.jpg');
    expect(p.metricas.interaccion).toBe(0);
  });
});

describe('mejores y últimas', () => {
  const a = normalizarPost({ ...POST_IG, _id: 'a', analytics: { likes: 10, reach: 5 }, publishedAt: '2026-11-01T00:00:00Z' });
  const b = normalizarPost({ ...POST_IG, _id: 'b', analytics: { likes: 3, reach: 50 }, publishedAt: '2026-11-05T00:00:00Z' });
  const historia = normalizarPost({ ...POST_IG, _id: 'h', mediaProductType: 'STORY', analytics: { likes: 99 }, publishedAt: '2026-11-06T00:00:00Z' });
  it('las mejores no incluyen historias', () => {
    expect(mejoresPosts([b, historia, a], 5).map((p) => p.id)).toEqual(['a', 'b']);
  });
  it('las últimas por fecha', () => {
    expect(ultimosPosts([a, historia, b], 2).map((p) => p.id)).toEqual(['h', 'b']);
  });
});

describe('insights', () => {
  const ig = { metrics: { reach: { total: 1514, values: [{ date: '2026-11-10', value: 361 }, { date: '2026-11-11', value: 119 }] }, views: { total: 6721 } } };
  it('totales y series', () => {
    expect(totalInsight(ig, 'reach')).toBe(1514);
    expect(totalInsight(ig, 'profile_views')).toBeNull();
    expect(serieInsight(ig, 'reach')).toEqual([{ fecha: '2026-11-10', valor: 361 }, { fecha: '2026-11-11', valor: 119 }]);
  });
  it('Facebook fecha cada valor con el fin del día: se corre un día atrás', () => {
    const fb = { metrics: { page_media_view: { values: [{ date: '2026-11-12', value: 96 }] } } };
    expect(serieInsight(fb, 'page_media_view', -1)).toEqual([{ fecha: '2026-11-11', valor: 96 }]);
  });
  it('rellena los días sin dato', () => {
    expect(rellenarSerie([{ fecha: '2026-11-10', valor: 3 }], '2026-11-09', '2026-11-11')).toEqual([
      { fecha: '2026-11-09', valor: 0 },
      { fecha: '2026-11-10', valor: 3 },
      { fecha: '2026-11-11', valor: 0 },
    ]);
  });
});

describe('periodos y variaciones', () => {
  it('periodo por defecto 30', () => {
    expect(periodoDe('7')).toBe(7);
    expect(periodoDe('90')).toBe(90);
    expect(periodoDe('abc')).toBe(30);
  });
  it('rango de 7 días y su ventana anterior', () => {
    expect(rangoPeriodo(7, '2026-11-11')).toEqual({ desde: '2026-11-05', hasta: '2026-11-11', desdeAnterior: '2026-10-29', hastaAnterior: '2026-11-04' });
  });
  it('variación porcentual', () => {
    expect(variacion(150, 100)).toBe(50);
    expect(variacion(2068, 20869)).toBe(-90.1);
    expect(variacion(5, 0)).toBeNull();
    expect(variacion(0, 0)).toBe(0);
    expect(variacion(null, 3)).toBeNull();
  });
  it('sumar ignora null', () => {
    expect(sumar(1, null, 2)).toBe(3);
    expect(sumar(null, undefined)).toBeNull();
  });
});

describe('actividadDesdeRpc', () => {
  it('arma la serie diaria completa por canal', () => {
    const a = actividadDesdeRpc(
      {
        canales: { whatsapp: { recibidos: 10, enviados: 8, personas: 3, bot: 2 }, comentario_instagram: { recibidos: 1 } },
        serie: [
          { dia: '2026-11-10', canal: 'whatsapp', recibidos: 4 },
          { dia: '2026-11-10', canal: 'instagram', recibidos: 1 },
          { dia: '2026-11-11', canal: 'comentario_instagram', recibidos: 1 },
        ],
        esperan: { whatsapp: 2 },
        nuevos: { whatsapp: 1 },
        whatsapp_lineas: {},
      },
      '2026-11-09',
      '2026-11-11',
    );
    expect(a.serie).toEqual([
      { dia: '2026-11-09', whatsapp: 0, instagram: 0, messenger: 0 },
      { dia: '2026-11-10', whatsapp: 4, instagram: 1, messenger: 0 },
      { dia: '2026-11-11', whatsapp: 0, instagram: 0, messenger: 0 },
    ]);
    expect(a.canales.comentario_instagram).toEqual({ recibidos: 1, enviados: 0, personas: 0, bot: 0 });
    expect(a.esperan.whatsapp).toBe(2);
  });
});
