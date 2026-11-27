import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { ErrorCrm } from '@/lib/crm/contactos';
import { cuentasZernio, zernio, ErrorZernio, type Obj } from '@/lib/zernio/cliente';
import {
  automatizacionesDeseadas,
  cuerpoParaActualizar,
  esPlataformaRegla,
  planSincronizacion,
  problemasParaZernio,
  type CuentaRegla,
  type PlanSincronizacion,
  type PlataformaRegla,
  type PublicacionRegla,
  type ReglaComentario,
  type ZernioIdRegla,
} from './comentarios-reglas';

// "Comenta y recibe" ↔ Zernio. Todo lo que ESCRIBE en Zernio (crear, cambiar, pausar o
// borrar una automatización; responder un comentario) corre solo desde un botón explícito
// del panel. Las lecturas (publicaciones, comentarios, estadísticas, registros) son GET.
//
// `llamar` se puede reemplazar (pruebas y ensayo): por defecto es el cliente de Zernio.

export type Llamar = <T = Obj>(ruta: string, init?: RequestInit) => Promise<T>;

const llamarZernio: Llamar = (ruta, init) => zernio(ruta, init);

// ── Cuentas ──────────────────────────────────────────────────────

export interface CuentaComentarios extends CuentaRegla {
  nombre: string | null;
  foto: string | null;
  /** Ids con los que la cuenta aparece como autora de un comentario (para ignorar los propios). */
  idsPropios: string[];
}

/** Instagram y Facebook conectados en Zernio. Nunca lanza: sin Zernio, lista vacía. */
export async function cuentasComentarios(): Promise<CuentaComentarios[]> {
  try {
    const cuentas = await cuentasZernio();
    return cuentas
      .filter((c) => c.activa && esPlataformaRegla(c.plataforma))
      .map((c) => {
        const perfil = c.crudo.profileId;
        const meta = (c.crudo.metadata ?? {}) as Obj;
        const ids = [c.crudo.platformUserId, meta.instagramScopedId, meta.selectedPageId, meta.profileData?.id]
          .filter(Boolean)
          .map((x) => String(x).split(':').pop() as string);
        return {
          platform: c.plataforma as PlataformaRegla,
          accountId: c.id,
          profileId: String(typeof perfil === 'object' && perfil ? perfil._id : (perfil ?? '')),
          usuario: c.usuario,
          nombre: c.nombre,
          foto: c.foto,
          idsPropios: [...new Set(ids)],
        };
      });
  } catch (e) {
    console.error('comentarios: no se pudieron leer las cuentas de Zernio', e);
    return [];
  }
}

// ── Sincronización de reglas ─────────────────────────────────────

export interface ResultadoPlan {
  zernioIds: ZernioIdRegla[];
  errores: string[];
  hechos: { accion: 'crear' | 'actualizar' | 'borrar'; clave: string; automationId: string }[];
}

function mensajeZernio(e: unknown): string {
  if (e instanceof ErrorZernio) {
    if (e.estado === 409) return 'Ya hay otra automatización activa en esa publicación (Zernio permite una por publicación).';
    return e.message;
  }
  return e instanceof Error ? e.message : String(e);
}

/**
 * Ejecuta el plan contra Zernio y devuelve cómo quedaron los ids. Si una llamada falla,
 * sigue con las demás y anota el error: lo que sí se hizo queda guardado.
 */
export async function ejecutarPlan(plan: PlanSincronizacion, existentes: ZernioIdRegla[], llamar: Llamar): Promise<ResultadoPlan> {
  const porClave = new Map(existentes.map((e) => [e.clave, { ...e }]));
  const errores: string[] = [];
  const hechos: ResultadoPlan['hechos'] = [];

  for (const b of plan.borrar) {
    try {
      await llamar(`/comment-automations/${encodeURIComponent(b.automationId)}`, { method: 'DELETE' });
      porClave.delete(b.clave);
      hechos.push({ accion: 'borrar', clave: b.clave, automationId: b.automationId });
    } catch (e) {
      if (e instanceof ErrorZernio && e.estado === 404) porClave.delete(b.clave);
      else errores.push(mensajeZernio(e));
    }
  }

  for (const { deseada, existente } of plan.actualizar) {
    try {
      await llamar(`/comment-automations/${encodeURIComponent(existente.automationId)}`, {
        method: 'PATCH',
        body: JSON.stringify(cuerpoParaActualizar(deseada.cuerpo)),
      });
      porClave.set(deseada.clave, { ...existente, firma: deseada.firma, activa: true });
      hechos.push({ accion: 'actualizar', clave: deseada.clave, automationId: existente.automationId });
    } catch (e) {
      if (e instanceof ErrorZernio && e.estado === 404) {
        // La borraron en Zernio: se crea de nuevo abajo.
        porClave.delete(deseada.clave);
        plan.crear.push(deseada);
      } else errores.push(mensajeZernio(e));
    }
  }

  for (const d of plan.crear) {
    try {
      const r = await llamar<Obj>('/comment-automations', { method: 'POST', body: JSON.stringify(d.cuerpo) });
      const id = String(r?.automation?.id ?? r?.automation?._id ?? r?.id ?? '');
      if (!id) throw new Error('Zernio no devolvió el id de la automatización');
      porClave.set(d.clave, { clave: d.clave, accountId: d.accountId, platform: d.platform, automationId: id, firma: d.firma, activa: true });
      hechos.push({ accion: 'crear', clave: d.clave, automationId: id });
    } catch (e) {
      errores.push(mensajeZernio(e));
    }
  }

  return { zernioIds: [...porClave.values()], errores, hechos };
}

async function guardarEstado(db: SupabaseClient, id: string, cambios: Record<string, unknown>) {
  const { error } = await db.from('reglas_comentarios').update(cambios).eq('id', id);
  if (error) throw new Error(`No se pudo guardar la regla (${error.message})`);
}

export interface Ensayo {
  ensayo: true;
  crear: { clave: string; cuerpo: Record<string, unknown> }[];
  actualizar: { clave: string; automationId: string; cuerpo: Record<string, unknown> }[];
  borrar: { clave: string; automationId: string }[];
  sinCambios: number;
}

/**
 * "Activar en Instagram/Facebook": deja Zernio igual a la regla (crea, cambia o borra
 * automatizaciones) y la enciende. Con `ensayo`, solo devuelve lo que mandaría.
 */
export async function activarEnZernio(
  db: SupabaseClient,
  regla: ReglaComentario,
  opts: { llamar?: Llamar; cuentas?: CuentaRegla[]; ensayo?: boolean } = {},
): Promise<ResultadoPlan | Ensayo> {
  const cuentas = opts.cuentas ?? (await cuentasComentarios());
  const problemas = problemasParaZernio(regla, cuentas);
  if (problemas.length) throw new ErrorCrm('datos', problemas.join(' '));
  const deseadas = automatizacionesDeseadas(regla, cuentas);
  const plan = planSincronizacion(deseadas, regla.zernio_ids ?? []);
  if (opts.ensayo) {
    return {
      ensayo: true,
      crear: plan.crear.map((d) => ({ clave: d.clave, cuerpo: d.cuerpo })),
      actualizar: plan.actualizar.map((a) => ({ clave: a.deseada.clave, automationId: a.existente.automationId, cuerpo: cuerpoParaActualizar(a.deseada.cuerpo) })),
      borrar: plan.borrar.map((b) => ({ clave: b.clave, automationId: b.automationId })),
      sinCambios: plan.iguales.length,
    };
  }
  const r = await ejecutarPlan(plan, regla.zernio_ids ?? [], opts.llamar ?? llamarZernio);
  await guardarEstado(db, regla.id, {
    zernio_ids: r.zernioIds,
    activa: true,
    sync_error: r.errores.length ? r.errores.join(' · ').slice(0, 1000) : null,
    ...(r.errores.length ? {} : { sincronizada_at: new Date().toISOString() }),
  });
  if (r.errores.length) throw new ErrorCrm('conexion', `Zernio no aceptó todo: ${r.errores.join(' · ')}`);
  return r;
}

/** Pausa las automatizaciones de la regla en Zernio (no manda más DMs). */
export async function pausarEnZernio(db: SupabaseClient, regla: ReglaComentario, opts: { llamar?: Llamar } = {}): Promise<ZernioIdRegla[]> {
  const llamar = opts.llamar ?? llamarZernio;
  const errores: string[] = [];
  const ids: ZernioIdRegla[] = [];
  for (const z of regla.zernio_ids ?? []) {
    if (!z.activa) {
      ids.push(z);
      continue;
    }
    try {
      await llamar(`/comment-automations/${encodeURIComponent(z.automationId)}`, { method: 'PATCH', body: JSON.stringify({ isActive: false }) });
      ids.push({ ...z, activa: false });
    } catch (e) {
      if (e instanceof ErrorZernio && e.estado === 404) continue; // ya no existe
      errores.push(mensajeZernio(e));
      ids.push(z);
    }
  }
  await guardarEstado(db, regla.id, { zernio_ids: ids, sync_error: errores.length ? errores.join(' · ').slice(0, 1000) : null });
  if (errores.length) throw new ErrorCrm('conexion', `No se pudo pausar en Zernio: ${errores.join(' · ')}`);
  return ids;
}

/** Borra las automatizaciones de la regla en Zernio (al borrar la regla). */
export async function quitarDeZernio(db: SupabaseClient | null, regla: ReglaComentario, opts: { llamar?: Llamar } = {}): Promise<void> {
  const llamar = opts.llamar ?? llamarZernio;
  const restantes: ZernioIdRegla[] = [];
  const errores: string[] = [];
  for (const z of regla.zernio_ids ?? []) {
    try {
      await llamar(`/comment-automations/${encodeURIComponent(z.automationId)}`, { method: 'DELETE' });
    } catch (e) {
      if (e instanceof ErrorZernio && e.estado === 404) continue;
      errores.push(mensajeZernio(e));
      restantes.push(z);
    }
  }
  if (db) await guardarEstado(db, regla.id, { zernio_ids: restantes, sync_error: errores.length ? errores.join(' · ').slice(0, 1000) : null });
  if (errores.length) throw new ErrorCrm('conexion', `No se pudo quitar de Zernio: ${errores.join(' · ')}`);
}

// ── Lecturas (GET) ───────────────────────────────────────────────

export interface EstadisticasRegla {
  automatizaciones: {
    automationId: string;
    platform: string;
    activa: boolean | null;
    disparos: number;
    dmsEnviados: number;
    dmsFallidos: number;
    clics: number;
    leidos: number;
    error: string | null;
  }[];
  registros: {
    id: string;
    platform: string;
    usuario: string | null;
    nombre: string | null;
    comentario: string | null;
    estado: string;
    respuestaPublica: string | null;
    error: string | null;
    fecha: string;
  }[];
  sinCoincidencia: { total: number; dias: number | null; ejemplos: string[] };
}

/** Estadísticas y últimos registros de las automatizaciones de la regla (solo lectura). */
export async function estadisticasRegla(regla: Pick<ReglaComentario, 'zernio_ids'>, llamar: Llamar = llamarZernio): Promise<EstadisticasRegla> {
  const salida: EstadisticasRegla = { automatizaciones: [], registros: [], sinCoincidencia: { total: 0, dias: null, ejemplos: [] } };
  await Promise.all(
    (regla.zernio_ids ?? []).map(async (z) => {
      try {
        const [det, logs] = await Promise.all([
          llamar<Obj>(`/comment-automations/${encodeURIComponent(z.automationId)}`),
          llamar<Obj>(`/comment-automations/${encodeURIComponent(z.automationId)}/logs?limit=20`),
        ]);
        const a = (det?.automation ?? det ?? {}) as Obj;
        const s = (a.stats ?? {}) as Obj;
        salida.automatizaciones.push({
          automationId: z.automationId,
          platform: z.platform,
          activa: typeof a.isActive === 'boolean' ? a.isActive : null,
          disparos: Number(s.triggered ?? 0),
          dmsEnviados: Number(s.dmsSent ?? 0),
          dmsFallidos: Number(s.dmsFailed ?? 0),
          clics: Number(s.linkClicks ?? 0),
          leidos: Number(s.read ?? 0),
          error: null,
        });
        for (const l of (logs?.logs ?? []) as Obj[]) {
          salida.registros.push({
            id: String(l.id ?? l.commentId ?? Math.random()),
            platform: z.platform,
            usuario: l.commenterUsername ?? null,
            nombre: l.commenterName ?? null,
            comentario: l.commentText ?? null,
            estado: String(l.status ?? ''),
            respuestaPublica: l.commentReplyStatus ?? null,
            error: l.error ?? null,
            fecha: String(l.createdAt ?? ''),
          });
        }
        const m = (logs?.misses ?? {}) as Obj;
        salida.sinCoincidencia.total += Number(m.total ?? 0);
        salida.sinCoincidencia.dias = m.retentionDays ?? salida.sinCoincidencia.dias;
        for (const ej of (m.samples ?? []) as Obj[]) {
          const t = typeof ej === 'string' ? ej : (ej?.text ?? ej?.commentText);
          if (t && salida.sinCoincidencia.ejemplos.length < 5) salida.sinCoincidencia.ejemplos.push(String(t));
        }
      } catch (e) {
        salida.automatizaciones.push({
          automationId: z.automationId,
          platform: z.platform,
          activa: null,
          disparos: 0,
          dmsEnviados: 0,
          dmsFallidos: 0,
          clics: 0,
          leidos: 0,
          error: mensajeZernio(e),
        });
      }
    }),
  );
  salida.registros.sort((a, b) => b.fecha.localeCompare(a.fecha));
  return salida;
}

export interface PublicacionZernio extends PublicacionRegla {
  comentarios: number | null;
}

/** Publicaciones recientes de Instagram/Facebook con miniatura (para elegir a cuáles aplica). */
export async function publicacionesRecientes(
  o: { plataforma?: PlataformaRegla | null; cursor?: string | null; limite?: number } = {},
  llamar: Llamar = llamarZernio,
): Promise<{ publicaciones: PublicacionZernio[]; siguiente: string | null }> {
  const q = new URLSearchParams({ limit: String(o.limite ?? 24), sortBy: 'date', sortOrder: 'desc' });
  if (o.plataforma) q.set('platform', o.plataforma);
  if (o.cursor) q.set('cursor', o.cursor);
  const r = await llamar<Obj>(`/inbox/comments?${q}`);
  const publicaciones = ((r?.data ?? []) as Obj[])
    .filter((p) => !p.isAd && esPlataformaRegla(p.platform))
    .map(
      (p): PublicacionZernio => ({
        platform: p.platform,
        accountId: String(p.accountId ?? ''),
        platformPostId: String(p.id ?? ''),
        postId: null,
        permalink: p.permalink ?? null,
        preview: typeof p.content === 'string' ? p.content.replace(/\s+/g, ' ').trim().slice(0, 280) : null,
        imagen: p.picture ?? null,
        fecha: p.createdTime ?? null,
        comentarios: typeof p.commentCount === 'number' ? p.commentCount : null,
      }),
    );
  return { publicaciones, siguiente: r?.pagination?.hasMore ? (r.pagination.nextCursor ?? null) : null };
}

/** Publicaciones programadas en Zernio para Instagram/Facebook ("solo las próximas"). */
export async function publicacionesProgramadas(llamar: Llamar = llamarZernio): Promise<PublicacionZernio[]> {
  const r = await llamar<Obj>('/posts?status=scheduled&limit=30&sortBy=scheduled-asc');
  const salida: PublicacionZernio[] = [];
  for (const p of (r?.posts ?? []) as Obj[]) {
    const imagen = ((p.mediaItems ?? []) as Obj[])[0];
    for (const t of (p.platforms ?? []) as Obj[]) {
      if (!esPlataformaRegla(t.platform)) continue;
      const cuenta = typeof t.accountId === 'object' && t.accountId ? (t.accountId._id ?? t.accountId.id) : t.accountId;
      salida.push({
        platform: t.platform,
        accountId: String(cuenta ?? ''),
        platformPostId: null,
        postId: String(p._id ?? p.id ?? ''),
        permalink: null,
        preview: typeof p.content === 'string' ? p.content.replace(/\s+/g, ' ').trim().slice(0, 280) : null,
        imagen: imagen?.thumbnailUrl ?? imagen?.url ?? null,
        fecha: p.scheduledFor ?? null,
        comentarios: null,
      });
    }
  }
  return salida;
}

export interface ComentarioZernio {
  id: string;
  platform: PlataformaRegla;
  accountId: string;
  postId: string;
  texto: string;
  fecha: string;
  autor: { id: string | null; nombre: string | null; usuario: string | null; foto: string | null };
  propio: boolean;
  respondido: boolean;
  puedeResponder: boolean;
  enlace: string | null;
  publicacion: { preview: string | null; imagen: string | null; permalink: string | null };
}

/**
 * Los comentarios más recientes en Instagram y Facebook (solo lectura): las publicaciones
 * con comentarios más nuevas y sus comentarios. Zernio cachea la lista unos minutos.
 */
export async function comentariosRecientesZernio(o: { publicaciones?: number } = {}, llamar: Llamar = llamarZernio): Promise<ComentarioZernio[]> {
  // Zernio aplica minComments después de paginar: se pide una página ancha y se toman las
  // primeras publicaciones que de verdad tienen comentarios.
  const r = await llamar<Obj>('/inbox/comments?minComments=1&limit=40&sortBy=date&sortOrder=desc');
  const pubs = ((r?.data ?? []) as Obj[])
    .filter((p) => !p.isAd && esPlataformaRegla(p.platform) && Number(p.commentCount ?? 0) > 0)
    .slice(0, o.publicaciones ?? 6);
  const listas = await Promise.all(
    pubs.map(async (p) => {
      try {
        const c = await llamar<Obj>(`/inbox/comments/${encodeURIComponent(String(p.id))}?accountId=${encodeURIComponent(String(p.accountId))}&limit=15`);
        return ((c?.comments ?? []) as Obj[]).map(
          (x): ComentarioZernio => ({
            id: String(x.id),
            platform: p.platform,
            accountId: String(p.accountId),
            postId: String(p.id),
            texto: String(x.message ?? ''),
            fecha: x.createdTime ? new Date(String(x.createdTime).replace(/\+0000$/, 'Z')).toISOString() : '',
            autor: { id: x.from?.id ?? null, nombre: x.from?.name ?? null, usuario: x.from?.username ?? null, foto: x.from?.picture ?? null },
            propio: x.from?.isOwner === true,
            respondido: ((x.replies ?? []) as Obj[]).some((rr) => rr.from?.isOwner === true),
            puedeResponder: x.canReply !== false,
            enlace: x.url ?? null,
            publicacion: {
              preview: typeof p.content === 'string' ? p.content.replace(/\s+/g, ' ').trim().slice(0, 140) : null,
              imagen: p.picture ?? null,
              permalink: p.permalink ?? null,
            },
          }),
        );
      } catch (e) {
        console.error('comentarios: no se pudieron leer los comentarios de', p.id, e);
        return [];
      }
    }),
  );
  return listas.flat().sort((a, b) => b.fecha.localeCompare(a.fecha));
}

/** Responde en público un comentario (botón explícito del panel). Devuelve el id de la respuesta. */
export async function responderComentarioZernio(
  o: { postId: string; accountId: string; commentId: string; mensaje: string; claveIdempotencia: string },
  llamar: Llamar = llamarZernio,
): Promise<string | null> {
  const r = await llamar<Obj>(`/inbox/comments/${encodeURIComponent(o.postId)}`, {
    method: 'POST',
    headers: { 'Idempotency-Key': o.claveIdempotencia },
    body: JSON.stringify({ accountId: o.accountId, message: o.mensaje, commentId: o.commentId }),
  });
  const id = r?.data?.commentId ?? r?.commentId ?? r?.comment?.id ?? r?.id ?? null;
  return id ? String(id) : null;
}
