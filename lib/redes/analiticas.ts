import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { cuentasZernio, zernio, zernioConfigurado, type CuentaZernio, type Obj } from '@/lib/zernio/cliente';
import { conCache, type Cacheado } from './cache';
import { hoyCr, sumarDias } from './horario';
import {
  actividadDesdeRpc,
  normalizarPost,
  rangoPeriodo,
  rellenarSerie,
  serieInsight,
  totalInsight,
  type ActividadRedes,
  type Periodo,
  type Punto,
} from './metricas';
import type { CuentaRed, PostConMetricas } from './tipos';

// Lecturas para Redes (Resumen y cada canal). Todo lo de Zernio pasa por redes_cache
// (30 min) y degrada a la última copia buena; los mensajes salen del CRM (rpc redes_actividad).

export type MetricaIg =
  | 'reach'
  | 'views'
  | 'accounts_engaged'
  | 'total_interactions'
  | 'profile_views'
  | 'website_clicks'
  | 'profile_links_taps'
  | 'follows_and_unfollows'
  | 'likes'
  | 'comments'
  | 'shares'
  | 'saves';

const METRICAS_IG: MetricaIg[] = [
  'reach',
  'views',
  'accounts_engaged',
  'total_interactions',
  'profile_views',
  'website_clicks',
  'profile_links_taps',
  'follows_and_unfollows',
  'likes',
  'comments',
  'shares',
  'saves',
];

export type MetricaFb =
  | 'page_media_view'
  | 'page_total_media_view_unique'
  | 'page_views_total'
  | 'page_post_engagements'
  | 'page_video_views'
  | 'page_follows'
  | 'followers_gained'
  | 'followers_lost';

const METRICAS_FB: MetricaFb[] = [
  'page_media_view',
  'page_total_media_view_unique',
  'page_views_total',
  'page_post_engagements',
  'page_video_views',
  'page_follows',
  'followers_gained',
  'followers_lost',
];

/** Facebook no acepta más de 89 días por consulta. */
const MAX_DIAS_FB = 89;

export interface EstadoDato {
  actualizadoAt: string | null;
  error: string | null;
  desactualizado: boolean;
}

function estadoDe<T>(c: Cacheado<T>): EstadoDato {
  return { actualizadoAt: c.actualizadoAt, error: c.error, desactualizado: c.desactualizado };
}

function cuentaRed(c: CuentaZernio): CuentaRed & { perfilId: string | null } {
  return {
    id: c.id,
    plataforma: c.plataforma,
    usuario: c.usuario,
    nombre: c.nombre,
    foto: c.foto,
    url: c.url,
    activa: c.activa,
    seguidores: c.seguidores,
    necesitaReconexion: c.necesitaReconexion,
    telefono: c.telefono,
    perfilId: c.crudo?.profileId?._id ?? (typeof c.crudo?.profileId === 'string' ? c.crudo.profileId : null),
  };
}

export type CuentaConPerfil = CuentaRed & { perfilId: string | null };

/** Cuentas conectadas en Zernio (caché de 10 min en la tabla, por si Zernio no responde). */
export async function cuentasRedes(db: SupabaseClient, forzar = false): Promise<Cacheado<CuentaConPerfil[]>> {
  if (!zernioConfigurado()) return { datos: [], actualizadoAt: null, error: 'Falta ZERNIO_API_KEY', desactualizado: true };
  return conCache(db, 'cuentas', async () => (await cuentasZernio({ fresco: true })).map(cuentaRed), { ttlMs: 10 * 60_000, forzar, esperaTrasErrorMs: 2 * 60_000 });
}

export interface InsightsRed<M extends string> {
  cuentaId: string;
  desde: string;
  hasta: string;
  actual: Record<M, number | null>;
  anterior: Record<M, number | null>;
  series: Record<string, Punto[]>;
}

function totales<M extends string>(resp: Obj | null, metricas: M[]): Record<M, number | null> {
  const r = {} as Record<M, number | null>;
  for (const m of metricas) r[m] = totalInsight(resp, m);
  return r;
}

async function cargarInsightsIg(cuentaId: string, dias: Periodo, hoy: string): Promise<InsightsRed<MetricaIg>> {
  const r = rangoPeriodo(dias, hoy);
  const base = `/analytics/instagram/account-insights?accountId=${encodeURIComponent(cuentaId)}`;
  const lista = METRICAS_IG.join(',');
  // En serie (no en paralelo) para no sumar lecturas simultáneas contra el límite por segundo.
  const actual = await zernio<Obj>(`${base}&metrics=${lista}&since=${r.desde}&until=${r.hasta}`);
  const serie = await zernio<Obj>(`${base}&metrics=reach&metricType=time_series&since=${r.desde}&until=${r.hasta}`);
  const anterior = await zernio<Obj>(`${base}&metrics=${lista}&since=${r.desdeAnterior}&until=${r.hastaAnterior}`).catch(() => null);
  return {
    cuentaId,
    desde: r.desde,
    hasta: r.hasta,
    actual: totales(actual, METRICAS_IG),
    anterior: totales(anterior, METRICAS_IG),
    series: { reach: rellenarSerie(serieInsight(serie, 'reach'), r.desde, r.hasta) },
  };
}

async function cargarInsightsFb(cuentaId: string, dias: Periodo, hoy: string): Promise<InsightsRed<MetricaFb>> {
  const n = Math.min(dias, MAX_DIAS_FB);
  const r = rangoPeriodo(n, hoy);
  const base = `/analytics/facebook/page-insights?accountId=${encodeURIComponent(cuentaId)}`;
  const lista = METRICAS_FB.join(',');
  const actual = await zernio<Obj>(`${base}&metrics=${lista}&since=${r.desde}&until=${r.hasta}`);
  const serie = await zernio<Obj>(
    `${base}&metrics=page_media_view,page_total_media_view_unique,page_post_engagements&metricType=time_series&since=${r.desde}&until=${r.hasta}`,
  );
  const anterior = await zernio<Obj>(`${base}&metrics=${lista}&since=${r.desdeAnterior}&until=${r.hastaAnterior}`).catch(() => null);
  const s = (m: string) => rellenarSerie(serieInsight(serie, m, -1), r.desde, r.hasta);
  return {
    cuentaId,
    desde: r.desde,
    hasta: r.hasta,
    actual: totales(actual, METRICAS_FB),
    anterior: totales(anterior, METRICAS_FB),
    series: { page_media_view: s('page_media_view'), page_total_media_view_unique: s('page_total_media_view_unique'), page_post_engagements: s('page_post_engagements') },
  };
}

/** Publicaciones con métricas de todas las cuentas (Zernio y publicadas directo en la red). */
async function cargarPosts(dias: Periodo, hoy: string, perfilId: string | null): Promise<PostConMetricas[]> {
  const r = rangoPeriodo(dias, hoy);
  const q = new URLSearchParams({ fromDate: r.desde, toDate: sumarDias(r.hasta, 1), sortBy: 'date', order: 'desc', limit: '100' });
  if (perfilId) q.set('profileId', perfilId);
  const resp = await zernio<Obj>(`/analytics?${q}`);
  return ((resp?.posts ?? []) as Obj[]).map(normalizarPost);
}

/** Publicaciones con métricas de un periodo (la misma copia que usa Redes). */
export async function postsPublicados(db: SupabaseClient, dias: Periodo, forzar = false): Promise<Cacheado<PostConMetricas[]> | null> {
  const cuentas = (await cuentasRedes(db)).datos ?? [];
  const red = cuentas.find((c) => (c.plataforma === 'instagram' || c.plataforma === 'facebook') && c.activa);
  if (!red) return null;
  return conCache(db, `posts:${dias}`, () => cargarPosts(dias, hoyCr(), red.perfilId), { forzar });
}

export interface DatosRedes {
  dias: Periodo;
  hoy: string;
  desde: string;
  cuentas: CuentaConPerfil[];
  estadoCuentas: EstadoDato;
  instagram: InsightsRed<MetricaIg> | null;
  estadoInstagram: EstadoDato | null;
  facebook: InsightsRed<MetricaFb> | null;
  estadoFacebook: EstadoDato | null;
  posts: PostConMetricas[];
  estadoPosts: EstadoDato | null;
  actividad: ActividadRedes;
  errorActividad: string | null;
  publicaciones: { programadas: number; proxima: { id: string; contenido: string; programada_para: string; plataformas: string[] } | null; publicadasPeriodo: number };
}

/** Todo lo que necesitan /redes y /redes/[canal]. `forzar` vuelve a leer de Zernio. */
export async function datosRedes(db: SupabaseClient, dias: Periodo, opts: { forzar?: boolean } = {}): Promise<DatosRedes> {
  const hoy = hoyCr();
  const { desde, hasta } = rangoPeriodo(dias, hoy);
  const cuentas = await cuentasRedes(db, opts.forzar);
  const lista = cuentas.datos ?? [];
  const ig = lista.find((c) => c.plataforma === 'instagram' && c.activa);
  const fb = lista.find((c) => c.plataforma === 'facebook' && c.activa);
  const perfilId = (ig ?? fb)?.perfilId ?? null;

  const [insIg, insFb, posts, actividad, programadas, publicadas] = await Promise.all([
    ig ? conCache(db, `ig:${ig.id}:${dias}`, () => cargarInsightsIg(ig.id, dias, hoy), { forzar: opts.forzar }) : null,
    fb ? conCache(db, `fb:${fb.id}:${dias}`, () => cargarInsightsFb(fb.id, dias, hoy), { forzar: opts.forzar }) : null,
    ig || fb ? conCache(db, `posts:${dias}`, () => cargarPosts(dias, hoy, perfilId), { forzar: opts.forzar }) : null,
    db.rpc('redes_actividad', { p_dias: dias }),
    db
      .from('redes_publicaciones')
      .select('id, contenido, programada_para, plataformas', { count: 'exact' })
      .eq('estado', 'programada')
      .gte('programada_para', new Date().toISOString())
      .order('programada_para', { ascending: true })
      .limit(1),
    db
      .from('redes_publicaciones')
      .select('id', { count: 'exact', head: true })
      .in('estado', ['publicada', 'parcial'])
      .gte('publicada_at', new Date(Date.parse(`${desde}T06:00:00Z`)).toISOString()),
  ]);

  return {
    dias,
    hoy,
    desde,
    cuentas: lista,
    estadoCuentas: estadoDe(cuentas),
    instagram: insIg?.datos ?? null,
    estadoInstagram: insIg ? estadoDe(insIg) : null,
    facebook: insFb?.datos ?? null,
    estadoFacebook: insFb ? estadoDe(insFb) : null,
    posts: posts?.datos ?? [],
    estadoPosts: posts ? estadoDe(posts) : null,
    actividad: actividadDesdeRpc(actividad.error ? null : actividad.data, desde, hasta),
    errorActividad: actividad.error?.message ?? null,
    publicaciones: {
      programadas: programadas.count ?? 0,
      proxima: (programadas.data?.[0] as DatosRedes['publicaciones']['proxima']) ?? null,
      publicadasPeriodo: publicadas.count ?? 0,
    },
  };
}

/** Conversaciones del CRM de un canal: las últimas y las que esperan respuesta. */
export interface FilaConversacion {
  contactoId: string;
  nombre: string;
  foto: string | null;
  contenido: string | null;
  direccion: 'entrante' | 'saliente' | null;
  autor: string | null;
  ocurrioAt: string;
}

export async function conversacionesCanal(db: SupabaseClient, tipo: 'whatsapp' | 'instagram' | 'messenger'): Promise<{ ultimas: FilaConversacion[]; esperan: FilaConversacion[]; error: string | null }> {
  const hace30 = new Date(Date.now() - 30 * 86_400_000).toISOString();
  const [ult, esp] = await Promise.all([
    db.from('crm_bandeja').select('contacto_id, contenido, direccion, autor, ocurrio_at').eq('tipo', tipo).order('ocurrio_at', { ascending: false }).limit(8),
    db
      .from('crm_bandeja')
      .select('contacto_id, contenido, direccion, autor, ocurrio_at')
      .eq('tipo', tipo)
      .eq('direccion', 'entrante')
      .gte('ocurrio_at', hace30)
      .order('ocurrio_at', { ascending: false })
      .limit(20),
  ]);
  const error = ult.error?.message ?? esp.error?.message ?? null;
  const filas = [...(ult.data ?? []), ...(esp.data ?? [])];
  const ids = [...new Set(filas.map((f) => f.contacto_id as string))];
  const contactos = new Map<string, Obj>();
  if (ids.length) {
    const { data } = await db.from('contactos').select('id, nombre, apellidos, empresa, telefono, email, foto_url, bandeja_archivada').in('id', ids);
    for (const c of data ?? []) contactos.set(c.id, c);
  }
  const nombre = (c: Obj | undefined) =>
    [c?.nombre, c?.apellidos].filter(Boolean).join(' ').trim() || c?.empresa || c?.telefono || c?.email || 'Sin nombre';
  const fila = (f: Obj): FilaConversacion => ({
    contactoId: f.contacto_id,
    nombre: nombre(contactos.get(f.contacto_id)),
    foto: contactos.get(f.contacto_id)?.foto_url ?? null,
    contenido: f.contenido,
    direccion: f.direccion,
    autor: f.autor,
    ocurrioAt: f.ocurrio_at,
  });
  return {
    ultimas: (ult.data ?? []).map(fila),
    esperan: (esp.data ?? []).filter((f) => !contactos.get(f.contacto_id)?.bandeja_archivada).slice(0, 8).map(fila),
    error,
  };
}

/** Últimos comentarios recibidos en una red (actividades tipo comentario). */
export async function comentariosRecientes(db: SupabaseClient, plataforma: 'instagram' | 'facebook', limite = 6) {
  const { data, error } = await db
    .from('actividades')
    .select('id, contacto_id, contenido, datos, ocurrio_at')
    .eq('tipo', 'comentario')
    .eq('datos->>plataforma', plataforma)
    .order('ocurrio_at', { ascending: false })
    .limit(limite);
  return {
    comentarios: (data ?? []).map((a) => ({
      id: a.id as string,
      contactoId: a.contacto_id as string,
      texto: (a.contenido as string | null) ?? '',
      usuario: ((a.datos as Obj)?.usuario as string | undefined) ?? null,
      enlace: ((a.datos as Obj)?.enlace as string | undefined) ?? null,
      ocurrioAt: a.ocurrio_at as string,
    })),
    error: error?.message ?? null,
  };
}
