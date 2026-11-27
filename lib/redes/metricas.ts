// Normalización de las analíticas de Zernio para el panel. Puro.
//
// Lo que Zernio devuelve de verdad para estas cuentas (lecturas GET del 11-nov-2026):
//  - GET /v1/analytics (por publicación): impressions, reach, likes, comments, shares,
//    saves, clicks, views, engagementRate, más thumbnailUrl, platformPostUrl, content,
//    mediaType y mediaProductType (FEED / REELS / STORY).
//  - GET /v1/analytics/instagram/account-insights: reach, views, accounts_engaged,
//    total_interactions, profile_views, website_clicks, profile_links_taps,
//    follows_and_unfollows, likes, comments, shares, saves (total_value); reach también
//    como serie diaria (time_series).
//  - GET /v1/analytics/facebook/page-insights: page_media_view, page_total_media_view_unique,
//    page_views_total, page_post_engagements, page_video_views, page_follows,
//    followers_gained, followers_lost (máx. 89 días; serie diaria disponible).
//  - GET /v1/accounts: followersCount por cuenta (se refresca una vez al día).

import { sumarDias } from './horario';
import type { MetricasPost, PostConMetricas } from './tipos';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Obj = Record<string, any>;

export type Periodo = 7 | 30 | 90;
export const PERIODOS: Periodo[] = [7, 30, 90];

export function periodoDe(valor: unknown): Periodo {
  const n = Number(valor);
  return n === 7 || n === 90 ? n : 30;
}

/** Ventana de N días que termina hoy (fechas de Costa Rica) y la ventana anterior del mismo largo. */
export function rangoPeriodo(dias: number, hoy: string): { desde: string; hasta: string; desdeAnterior: string; hastaAnterior: string } {
  const desde = sumarDias(hoy, -(dias - 1));
  return { desde, hasta: hoy, desdeAnterior: sumarDias(desde, -dias), hastaAnterior: sumarDias(desde, -1) };
}

const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

export function metricasDe(a: Obj | null | undefined): MetricasPost {
  const m = a ?? {};
  const meGusta = num(m.likes);
  const comentarios = num(m.comments);
  const compartidos = num(m.shares);
  const guardados = num(m.saves);
  return {
    impresiones: num(m.impressions),
    alcance: num(m.reach),
    vistas: num(m.views),
    meGusta,
    comentarios,
    compartidos,
    guardados,
    clics: num(m.clicks),
    interaccion: meGusta + comentarios + compartidos + guardados,
  };
}

/** Una publicación de GET /v1/analytics → lo que muestra el panel. */
export function normalizarPost(p: Obj): PostConMetricas {
  const primerMedio = Array.isArray(p.mediaItems) ? p.mediaItems[0] : null;
  const miniatura = p.thumbnailUrl ?? primerMedio?.thumbnail ?? (primerMedio?.type === 'image' ? primerMedio.url : null) ?? null;
  return {
    id: String(p._id ?? p.id ?? p.postId ?? ''),
    postZernioId: p.latePostId ? String(p.latePostId) : null,
    plataforma: String(p.platform ?? p.platforms?.[0]?.platform ?? ''),
    contenido: String(p.content ?? ''),
    publicadaAt: p.publishedAt ?? null,
    url: p.platformPostUrl ?? p.platforms?.[0]?.platformPostUrl ?? null,
    miniatura,
    tipoMedio: p.mediaType ?? primerMedio?.type ?? null,
    formato: p.mediaProductType ?? null,
    metricas: metricasDe(p.analytics ?? p.metrics),
  };
}

/** Las mejores por interacción (me gusta + comentarios + compartidos + guardados), luego por alcance. */
export function mejoresPosts(posts: PostConMetricas[], n: number): PostConMetricas[] {
  return [...posts]
    .filter((p) => p.formato !== 'STORY')
    .sort((a, b) => b.metricas.interaccion - a.metricas.interaccion || b.metricas.alcance - a.metricas.alcance)
    .slice(0, n);
}

export function ultimosPosts(posts: PostConMetricas[], n: number): PostConMetricas[] {
  return [...posts].sort((a, b) => (b.publicadaAt ?? '').localeCompare(a.publicadaAt ?? '')).slice(0, n);
}

/** Total de una métrica de los endpoints de insights (`metrics.<nombre>.total`), o null si no vino. */
export function totalInsight(resp: Obj | null | undefined, nombre: string): number | null {
  const v = resp?.metrics?.[nombre]?.total;
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

export interface Punto {
  fecha: string;
  valor: number;
}

/**
 * Serie diaria de los insights. `corrimientoDias` = −1 para Facebook: Meta fecha cada valor
 * con el fin del día (el dato del 11 llega fechado el 12).
 */
export function serieInsight(resp: Obj | null | undefined, nombre: string, corrimientoDias = 0): Punto[] {
  const valores = resp?.metrics?.[nombre]?.values;
  if (!Array.isArray(valores)) return [];
  return valores
    .filter((v: Obj) => typeof v?.date === 'string')
    .map((v: Obj) => ({ fecha: corrimientoDias ? sumarDias(String(v.date).slice(0, 10), corrimientoDias) : String(v.date).slice(0, 10), valor: num(v.value) }));
}

/** Un valor por día entre `desde` y `hasta` (los días sin dato quedan en 0). */
export function rellenarSerie(puntos: Punto[], desde: string, hasta: string): Punto[] {
  const mapa = new Map<string, number>();
  for (const p of puntos) mapa.set(p.fecha, (mapa.get(p.fecha) ?? 0) + p.valor);
  const r: Punto[] = [];
  for (let d = desde; d <= hasta; d = sumarDias(d, 1)) r.push({ fecha: d, valor: mapa.get(d) ?? 0 });
  return r;
}

/** Variación porcentual (null si no hay base para comparar). */
export function variacion(actual: number | null | undefined, anterior: number | null | undefined): number | null {
  if (actual === null || actual === undefined || anterior === null || anterior === undefined) return null;
  if (anterior === 0) return actual === 0 ? 0 : null;
  return Math.round(((actual - anterior) / anterior) * 1000) / 10;
}

/** Suma que ignora los null; null si todos lo son. */
export function sumar(...valores: (number | null | undefined)[]): number | null {
  const v = valores.filter((x): x is number => typeof x === 'number');
  return v.length ? v.reduce((a, b) => a + b, 0) : null;
}

// ── Mensajes del CRM (rpc redes_actividad) ──

export type CanalMensajes = 'whatsapp' | 'instagram' | 'messenger';
export const CANALES_MENSAJES: CanalMensajes[] = ['whatsapp', 'instagram', 'messenger'];

export interface MetricasCanal {
  recibidos: number;
  enviados: number;
  personas: number;
  bot: number;
}

export interface ActividadRedes {
  desde: string;
  canales: Record<string, MetricasCanal>;
  /** Un punto por día: recibidos por canal. */
  serie: { dia: string; whatsapp: number; instagram: number; messenger: number }[];
  whatsappLineas: Record<string, MetricasCanal>;
  esperan: Record<string, number>;
  nuevos: Record<string, number>;
}

export const CANAL_VACIO: MetricasCanal = { recibidos: 0, enviados: 0, personas: 0, bot: 0 };

export function actividadDesdeRpc(r: Obj | null | undefined, desde: string, hasta: string): ActividadRedes {
  const porDia = new Map<string, { whatsapp: number; instagram: number; messenger: number }>();
  for (const s of (r?.serie ?? []) as Obj[]) {
    if (!CANALES_MENSAJES.includes(s.canal)) continue;
    const d = porDia.get(s.dia) ?? { whatsapp: 0, instagram: 0, messenger: 0 };
    d[s.canal as CanalMensajes] += num(s.recibidos);
    porDia.set(s.dia, d);
  }
  const serie: ActividadRedes['serie'] = [];
  for (let d = desde; d <= hasta; d = sumarDias(d, 1)) serie.push({ dia: d, ...(porDia.get(d) ?? { whatsapp: 0, instagram: 0, messenger: 0 }) });
  const canales: Record<string, MetricasCanal> = {};
  for (const [k, v] of Object.entries((r?.canales ?? {}) as Obj)) canales[k] = { ...CANAL_VACIO, ...(v as Obj) };
  const lineas: Record<string, MetricasCanal> = {};
  for (const [k, v] of Object.entries((r?.whatsapp_lineas ?? {}) as Obj)) lineas[k] = { ...CANAL_VACIO, ...(v as Obj) };
  return {
    desde,
    canales,
    serie,
    whatsappLineas: lineas,
    esperan: (r?.esperan ?? {}) as Record<string, number>,
    nuevos: (r?.nuevos ?? {}) as Record<string, number>,
  };
}
