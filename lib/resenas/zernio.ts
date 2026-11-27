import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { ErrorCrm } from '@/lib/crm/contactos';
import { cuentasDe, zernio, ErrorZernio, type Obj } from '@/lib/zernio/cliente';
import { filaParaGuardar, normalizarResena, type Resena, type ResenaNormalizada } from './mapeo';

// Reseñas ↔ Zernio. Leer (GET /v1/inbox/reviews, perfil y métricas de Google) se puede
// siempre; publicar una respuesta (POST /v1/inbox/reviews/{id}/reply) solo desde el botón
// "Publicar respuesta" del panel o desde la IA de reseñas cuando está encendida en modo auto.

export type Llamar = <T = Obj>(ruta: string, init?: RequestInit) => Promise<T>;
const llamarZernio: Llamar = (ruta, init) => zernio(ruta, init);

const COLUMNAS = 'id, zernio_review_id, estado, respondida_at, respondida_por, respuesta, borrador_ia, datos, eliminada_at';

/** Guarda (o actualiza) una reseña sin pisar el trabajo del equipo. Devuelve la fila y si era nueva. */
export async function guardarResena(db: SupabaseClient, n: ResenaNormalizada): Promise<{ resena: Resena; nueva: boolean }> {
  const { data: existente, error: e1 } = await db.from('resenas').select(COLUMNAS).eq('zernio_review_id', n.zernioId).maybeSingle();
  if (e1) throw new Error(`No se pudo leer la reseña (${e1.message})`);
  const fila = filaParaGuardar(n, (existente as Resena | null) ?? null);
  const { data, error } = await db.from('resenas').upsert(fila, { onConflict: 'zernio_review_id' }).select('*').single();
  if (error) throw new Error(`No se pudo guardar la reseña (${error.message})`);
  return { resena: data as Resena, nueva: !existente };
}

export interface ResultadoSincronizacion {
  leidas: number;
  nuevas: number;
  actualizadas: number;
  cuentas: number;
  fallidas: { cuenta: string; error: string }[];
  omitidas: string[];
}

/** "Sincronizar reseñas": trae todas las reseñas de Zernio (solo lectura) y las guarda. */
export async function sincronizarResenas(db: SupabaseClient, llamar: Llamar = llamarZernio): Promise<ResultadoSincronizacion> {
  const res: ResultadoSincronizacion = { leidas: 0, nuevas: 0, actualizadas: 0, cuentas: 0, fallidas: [], omitidas: [] };
  let cursor: string | null = null;
  for (let pagina = 0; pagina < 20; pagina++) {
    const q = new URLSearchParams({ limit: '50', sortBy: 'date', sortOrder: 'desc' });
    if (cursor) q.set('cursor', cursor);
    const r: Obj = await llamar<Obj>(`/inbox/reviews?${q}`);
    if (pagina === 0) {
      res.cuentas = Number(r?.meta?.accountsQueried ?? 0);
      res.fallidas = ((r?.meta?.failedAccounts ?? []) as Obj[]).map((f) => ({ cuenta: String(f.accountUsername ?? f.accountId ?? ''), error: String(f.error ?? '') }));
      res.omitidas = ((r?.meta?.accountsSkipped ?? []) as Obj[]).map((f) => String(f.platform ?? ''));
    }
    for (const crudo of (r?.data ?? []) as Obj[]) {
      const n = normalizarResena(crudo);
      if (!n) continue;
      res.leidas++;
      const { nueva } = await guardarResena(db, n);
      if (nueva) res.nuevas++;
      else res.actualizadas++;
    }
    cursor = r?.pagination?.hasMore ? (r.pagination.nextCursor ?? null) : null;
    if (!cursor) break;
  }
  return res;
}

/**
 * Publica la respuesta a una reseña en Google o Facebook y la deja como respondida.
 * `por` es el correo de quien la publicó o 'ia'.
 */
export async function publicarRespuestaResena(
  db: SupabaseClient,
  resena: Pick<Resena, 'id' | 'zernio_review_id' | 'cuenta_id' | 'estado'>,
  texto: string,
  por: string,
  llamar: Llamar = llamarZernio,
): Promise<Resena> {
  const mensaje = texto.trim();
  if (!mensaje) throw new ErrorCrm('datos', 'Escribí la respuesta antes de publicarla.');
  if (mensaje.length > 4000) throw new ErrorCrm('datos', 'La respuesta es demasiado larga (máximo 4000 caracteres).');
  if (!resena.cuenta_id) throw new ErrorCrm('datos', 'No se sabe de qué cuenta es la reseña: sincronizá las reseñas y probá de nuevo.');
  try {
    await llamar(`/inbox/reviews/${encodeURIComponent(resena.zernio_review_id)}/reply`, {
      method: 'POST',
      headers: { 'Idempotency-Key': `nlcn-resena-${resena.id}-${hashCorto(mensaje)}` },
      body: JSON.stringify({ accountId: resena.cuenta_id, message: mensaje }),
    });
  } catch (e) {
    if (e instanceof ErrorZernio) throw new ErrorCrm('conexion', `Zernio no publicó la respuesta: ${e.message}`);
    throw e;
  }
  const { data, error } = await db
    .from('resenas')
    .update({ estado: 'respondida', respuesta: mensaje, respondida_at: new Date().toISOString(), respondida_por: por })
    .eq('id', resena.id)
    .select('*')
    .single();
  if (error) throw new Error(`La respuesta se publicó, pero no se pudo guardar en el panel (${error.message})`);
  return data as Resena;
}

function hashCorto(t: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < t.length; i++) {
    h ^= t.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36);
}

// ── Perfil de Google ─────────────────────────────────────────────

export interface PerfilGoogle {
  conectado: boolean;
  cuenta?: { id: string; nombre: string | null; usuario: string | null };
  ubicacion?: {
    nombre: string | null;
    direccion: string | null;
    telefono: string | null;
    web: string | null;
    categoria: string | null;
    descripcion: string | null;
    enlaceResena: string | null;
    enlaceMapa: string | null;
    verificada: boolean;
    horario: { dia: string; abre: string; cierra: string }[];
  };
  metricas?: { desde: string; hasta: string; totales: Record<string, number>; diario: { fecha: string; vistas: number }[]; retraso: string | null };
  palabras?: { palabra: string; impresiones: number; umbral: number | null }[];
  errores: string[];
}

const DIAS: Record<string, string> = {
  MONDAY: 'Lunes',
  TUESDAY: 'Martes',
  WEDNESDAY: 'Miércoles',
  THURSDAY: 'Jueves',
  FRIDAY: 'Viernes',
  SATURDAY: 'Sábado',
  SUNDAY: 'Domingo',
};

const VISTAS = ['BUSINESS_IMPRESSIONS_DESKTOP_MAPS', 'BUSINESS_IMPRESSIONS_DESKTOP_SEARCH', 'BUSINESS_IMPRESSIONS_MOBILE_MAPS', 'BUSINESS_IMPRESSIONS_MOBILE_SEARCH'];

function fechaCorta(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/** Datos de Google Business Profile (solo lectura). Sin cuenta conectada: { conectado: false }. */
export async function perfilGoogle(llamar: Llamar = llamarZernio): Promise<PerfilGoogle> {
  let cuentas;
  try {
    cuentas = await cuentasDe('googlebusiness');
  } catch (e) {
    return { conectado: false, errores: [e instanceof Error ? e.message : String(e)] };
  }
  const c = cuentas[0];
  if (!c) return { conectado: false, errores: [] };
  const out: PerfilGoogle = { conectado: true, cuenta: { id: c.id, nombre: c.nombre, usuario: c.usuario }, errores: [] };
  const id = encodeURIComponent(c.id);
  const hasta = new Date();
  const desde = new Date(hasta.getTime() - 30 * 86_400_000);
  const [det, perf, kw] = await Promise.allSettled([
    llamar<Obj>(`/accounts/${id}/gmb-location-details?readMask=${encodeURIComponent('title,phoneNumbers,categories,storefrontAddress,websiteUri,regularHours,profile')}`),
    llamar<Obj>(`/analytics/googlebusiness/performance?accountId=${id}&fromDate=${fechaCorta(desde)}&toDate=${fechaCorta(hasta)}`),
    llamar<Obj>(`/analytics/googlebusiness/search-keywords?accountId=${id}`),
  ]);
  if (det.status === 'fulfilled') {
    const d = det.value ?? {};
    const dir = (d.storefrontAddress ?? {}) as Obj;
    out.ubicacion = {
      nombre: d.title ?? d.location?.name ?? null,
      direccion: [...((dir.addressLines ?? []) as string[]), dir.locality, dir.administrativeArea].filter(Boolean).join(', ') || null,
      telefono: d.phoneNumbers?.primaryPhone ?? null,
      web: d.websiteUri ?? null,
      categoria: d.categories?.primaryCategory?.displayName ?? null,
      descripcion: d.profile?.description ?? null,
      enlaceResena: d.location?.reviewUrl ?? null,
      enlaceMapa: d.location?.mapsUri ?? null,
      verificada: d.location?.isVerified === true,
      horario: ((d.regularHours?.periods ?? []) as Obj[]).map((p) => ({ dia: DIAS[p.openDay] ?? p.openDay, abre: p.openTime ?? '', cierra: p.closeTime ?? '' })),
    };
  } else out.errores.push(`Perfil: ${det.reason instanceof Error ? det.reason.message : String(det.reason)}`);
  if (perf.status === 'fulfilled') {
    const m = (perf.value?.metrics ?? {}) as Record<string, Obj>;
    const totales: Record<string, number> = {};
    for (const [k, v] of Object.entries(m)) totales[k] = Number(v?.total ?? 0);
    const porDia = new Map<string, number>();
    for (const k of VISTAS) for (const v of (m[k]?.values ?? []) as Obj[]) porDia.set(v.date, (porDia.get(v.date) ?? 0) + Number(v.value ?? 0));
    out.metricas = {
      desde: perf.value?.dateRange?.startDate ?? fechaCorta(desde),
      hasta: perf.value?.dateRange?.endDate ?? fechaCorta(hasta),
      totales,
      diario: [...porDia.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([fecha, vistas]) => ({ fecha, vistas })),
      retraso: perf.value?.dataDelay ?? null,
    };
  } else out.errores.push(`Métricas: ${perf.reason instanceof Error ? perf.reason.message : String(perf.reason)}`);
  if (kw.status === 'fulfilled') {
    out.palabras = ((kw.value?.keywords ?? []) as Obj[]).slice(0, 25).map((k) => ({ palabra: String(k.keyword ?? ''), impresiones: Number(k.impressions ?? 0), umbral: k.impressionsThreshold ?? null }));
  } else out.errores.push(`Búsquedas: ${kw.reason instanceof Error ? kw.reason.message : String(kw.reason)}`);
  return out;
}
