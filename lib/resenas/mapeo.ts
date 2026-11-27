// Reseñas: lógica pura (sin base ni red). Cómo llega una reseña de Zernio, cómo se guarda
// sin pisar lo que el equipo ya hizo, y los indicadores del panel. Pruebas: mapeo.test.ts.
//
// Formas de Zernio (docs/zernio/llms-full.txt, GET /v1/inbox/reviews y review.*):
//  - Lista: { id, platform, accountId, reviewer: { id, name, profileImage }, rating,
//    recommendationType (Facebook: positive | negative), text, created, hasReply,
//    reply: { id, text, created }, reviewUrl, locationName, hasPhotos, photos }
//  - Webhook review.new / review.updated / review.restored: { review: { id, platform,
//    rating, text, reviewer, createdAt, hasReply, reply: { text, createdAt } }, account }
//  - review.deleted: { review: { id, platform, rating, createdAt, lastSeenAt }, account }

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Obj = Record<string, any>;

export type EstadoResena = 'pendiente' | 'borrador_ia' | 'respondida' | 'ignorada';

export interface Resena {
  id: string;
  zernio_review_id: string;
  plataforma: string;
  cuenta_id: string | null;
  autor: string | null;
  autor_foto: string | null;
  calificacion: number | null;
  texto: string | null;
  publicada_at: string | null;
  respuesta: string | null;
  respondida_at: string | null;
  respondida_por: string | null;
  estado: EstadoResena;
  borrador_ia: string | null;
  contacto_id: string | null;
  datos: Record<string, unknown>;
  eliminada_at: string | null;
  created_at: string;
  updated_at: string;
}

export const NOMBRE_RED_RESENA: Record<string, string> = { googlebusiness: 'Google', facebook: 'Facebook' };

export interface ResenaNormalizada {
  zernioId: string;
  plataforma: string;
  cuentaId: string | null;
  autor: string | null;
  autorFoto: string | null;
  calificacion: number | null;
  /** Facebook: recomienda (positive) o no (negative). */
  recomendacion: 'positive' | 'negative' | null;
  texto: string | null;
  publicadaAt: string | null;
  tieneRespuesta: boolean;
  respuesta: string | null;
  respondidaAt: string | null;
  datos: Record<string, unknown>;
}

function fechaIso(v: unknown): string | null {
  if (!v) return null;
  const t = Date.parse(String(v).replace(/\+0000$/, 'Z'));
  return Number.isFinite(t) ? new Date(t).toISOString() : null;
}

/** Una reseña de la lista o del webhook, en una sola forma. null si no trae id. */
export function normalizarResena(r: Obj, cuenta?: Obj | null): ResenaNormalizada | null {
  if (!r || !r.id) return null;
  const rating = Number(r.rating);
  const reply = (r.reply ?? null) as Obj | null;
  const tieneRespuesta = r.hasReply === true || !!(reply && String(reply.text ?? '').trim());
  const rec = r.recommendationType === 'positive' || r.recommendationType === 'negative' ? r.recommendationType : null;
  const datos: Record<string, unknown> = {};
  if (rec) datos.recomendacion = rec;
  if (r.reviewUrl) datos.enlace = r.reviewUrl;
  if (r.locationName) datos.ubicacion = r.locationName;
  if (r.locationId) datos.ubicacion_id = r.locationId;
  if (r.reviewer?.id) datos.autor_id = String(r.reviewer.id);
  if (Array.isArray(r.photos) && r.photos.length) datos.fotos = r.photos.map((p: Obj) => p?.url).filter(Boolean).slice(0, 10);
  if (reply?.id) datos.respuesta_id = String(reply.id);
  return {
    zernioId: String(r.id),
    plataforma: String(r.platform ?? cuenta?.platform ?? '').toLowerCase() || 'googlebusiness',
    cuentaId: String(r.accountId ?? cuenta?.accountId ?? cuenta?.id ?? '') || null,
    autor: r.reviewer?.name ? String(r.reviewer.name).trim() : null,
    autorFoto: r.reviewer?.profileImage ?? null,
    calificacion: Number.isInteger(rating) && rating >= 1 && rating <= 5 ? rating : null,
    recomendacion: rec,
    texto: typeof r.text === 'string' && r.text.trim() ? r.text.trim() : null,
    publicadaAt: fechaIso(r.created ?? r.createdAt),
    tieneRespuesta,
    respuesta: tieneRespuesta && reply?.text ? String(reply.text) : null,
    respondidaAt: tieneRespuesta ? fechaIso(reply?.created ?? reply?.createdAt) : null,
    datos,
  };
}

/** Estrellas para decidir: las de Google o, en Facebook, recomienda = 5 y no recomienda = 1. */
export function estrellasEfectivas(r: { calificacion: number | null; datos?: Record<string, unknown> | null }): number | null {
  if (r.calificacion) return r.calificacion;
  const rec = r.datos?.recomendacion;
  if (rec === 'positive') return 5;
  if (rec === 'negative') return 1;
  return null;
}

/** Una respuesta publicada desde el panel hace menos de esto no se da por borrada si Zernio todavía no la ve. */
const GRACIA_RESPUESTA_MS = 15 * 60_000;

/**
 * La fila a guardar para una reseña que llegó de Zernio, sin pisar el trabajo del equipo:
 * un borrador de la IA o una reseña ignorada siguen así mientras no tenga respuesta; si
 * Zernio dice que ya tiene respuesta, queda respondida (por 'externo' si no fue el panel).
 */
export function filaParaGuardar(n: ResenaNormalizada, existente: Pick<Resena, 'estado' | 'respondida_at' | 'respondida_por' | 'respuesta' | 'borrador_ia' | 'datos' | 'eliminada_at'> | null, ahora = Date.now()): Record<string, unknown> {
  const fila: Record<string, unknown> = {
    zernio_review_id: n.zernioId,
    plataforma: n.plataforma,
    cuenta_id: n.cuentaId,
    autor: n.autor,
    autor_foto: n.autorFoto,
    calificacion: n.calificacion,
    texto: n.texto,
    publicada_at: n.publicadaAt,
    datos: { ...(existente?.datos ?? {}), ...n.datos },
    eliminada_at: null,
  };
  if (n.tieneRespuesta) {
    fila.estado = 'respondida';
    fila.respuesta = n.respuesta ?? existente?.respuesta ?? null;
    fila.respondida_at = n.respondidaAt ?? existente?.respondida_at ?? new Date(ahora).toISOString();
    fila.respondida_por = existente?.respondida_por ?? 'externo';
    return fila;
  }
  if (existente?.estado === 'respondida') {
    const reciente = existente.respondida_at && ahora - Date.parse(existente.respondida_at) < GRACIA_RESPUESTA_MS;
    if (reciente) return fila; // recién publicada desde el panel: Zernio todavía no la ve
    fila.estado = existente.borrador_ia ? 'borrador_ia' : 'pendiente';
    fila.respuesta = null;
    fila.respondida_at = null;
    fila.respondida_por = null;
    return fila;
  }
  if (existente?.estado === 'ignorada' && existente.eliminada_at) {
    fila.estado = existente.borrador_ia ? 'borrador_ia' : 'pendiente'; // volvió (review.restored)
    return fila;
  }
  fila.estado = existente?.estado ?? 'pendiente';
  return fila;
}

// ── Indicadores ──────────────────────────────────────────────────

export interface Indicadores {
  total: number;
  conCalificacion: number;
  promedio: number | null;
  distribucion: Record<1 | 2 | 3 | 4 | 5, number>;
  recomiendan: number;
  noRecomiendan: number;
  pendientes: number;
  borradores: number;
  respondidas: number;
  /** % de reseñas con respuesta (sin contar las ignoradas). */
  porcentajeRespondidas: number | null;
  /** Mediana de horas entre la reseña y la respuesta (solo las que tienen ambas fechas). */
  horasRespuesta: number | null;
  /** Últimos 6 meses (de más viejo a más nuevo): cantidad y promedio de estrellas. */
  tendencia: { mes: string; cantidad: number; promedio: number | null }[];
}

function mesDe(iso: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Costa_Rica', year: 'numeric', month: '2-digit' }).format(new Date(iso)).slice(0, 7);
}

export function calcularIndicadores(resenas: Pick<Resena, 'calificacion' | 'estado' | 'publicada_at' | 'respondida_at' | 'datos' | 'eliminada_at'>[], ahora = new Date()): Indicadores {
  const vivas = resenas.filter((r) => !r.eliminada_at);
  const distribucion: Indicadores['distribucion'] = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  let suma = 0;
  let conCalificacion = 0;
  let recomiendan = 0;
  let noRecomiendan = 0;
  const horas: number[] = [];
  for (const r of vivas) {
    if (r.calificacion && r.calificacion >= 1 && r.calificacion <= 5) {
      distribucion[r.calificacion as 1 | 2 | 3 | 4 | 5]++;
      suma += r.calificacion;
      conCalificacion++;
    }
    if (r.datos?.recomendacion === 'positive') recomiendan++;
    if (r.datos?.recomendacion === 'negative') noRecomiendan++;
    if (r.estado === 'respondida' && r.publicada_at && r.respondida_at) {
      const h = (Date.parse(r.respondida_at) - Date.parse(r.publicada_at)) / 3_600_000;
      if (h >= 0) horas.push(h);
    }
  }
  const pendientes = vivas.filter((r) => r.estado === 'pendiente').length;
  const borradores = vivas.filter((r) => r.estado === 'borrador_ia').length;
  const respondidas = vivas.filter((r) => r.estado === 'respondida').length;
  const contables = vivas.filter((r) => r.estado !== 'ignorada').length;
  horas.sort((a, b) => a - b);
  const mediana = horas.length ? (horas.length % 2 ? horas[(horas.length - 1) / 2] : (horas[horas.length / 2 - 1] + horas[horas.length / 2]) / 2) : null;

  const meses: string[] = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date(ahora.getTime());
    d.setUTCDate(15);
    d.setUTCMonth(d.getUTCMonth() - i);
    meses.push(mesDe(d.toISOString()));
  }
  const tendencia = meses.map((mes) => {
    const del = vivas.filter((r) => r.publicada_at && mesDe(r.publicada_at) === mes);
    const conEstrellas = del.filter((r) => r.calificacion);
    return {
      mes,
      cantidad: del.length,
      promedio: conEstrellas.length ? conEstrellas.reduce((s, r) => s + (r.calificacion ?? 0), 0) / conEstrellas.length : null,
    };
  });

  return {
    total: vivas.length,
    conCalificacion,
    promedio: conCalificacion ? suma / conCalificacion : null,
    distribucion,
    recomiendan,
    noRecomiendan,
    pendientes,
    borradores,
    respondidas,
    porcentajeRespondidas: contables ? Math.round((respondidas / contables) * 100) : null,
    horasRespuesta: mediana,
    tendencia,
  };
}
