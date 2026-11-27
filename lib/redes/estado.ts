// Estados de una publicación y cómo se mueven con lo que dice Zernio (respuesta de
// POST /v1/posts, GET /v1/posts y los webhooks post.*). Puro, para probarlo.
//
// Zernio (docs "Post lifecycle"): draft → scheduled → publishing → published | partial |
// failed; cancelled cuando se desconecta la cuenta o se despublica todo. Cada entrada de
// `platforms[]` tiene su estado, su enlace (platformPostUrl, o publishedUrl en webhooks)
// y su error (errorMessage, errorCategory).

export type EstadoPublicacion = 'borrador' | 'programada' | 'publicando' | 'publicada' | 'parcial' | 'fallida' | 'cancelada';

export const ESTADOS_PUBLICACION: EstadoPublicacion[] = ['borrador', 'programada', 'publicando', 'publicada', 'parcial', 'fallida', 'cancelada'];

export const ETIQUETA_ESTADO: Record<EstadoPublicacion, string> = {
  borrador: 'Borrador',
  programada: 'Programada',
  publicando: 'Publicando',
  publicada: 'Publicada',
  parcial: 'Parcial',
  fallida: 'Fallida',
  cancelada: 'Cancelada',
};

/** Estados en los que la publicación ya terminó su recorrido. */
export const TERMINALES: EstadoPublicacion[] = ['publicada', 'parcial', 'fallida', 'cancelada'];

/** Qué se puede hacer en cada estado (Zernio: update en draft/scheduled/failed/partial/cancelled; retry en failed/partial). */
export function accionesPermitidas(e: EstadoPublicacion): { editar: boolean; mover: boolean; cancelar: boolean; reintentar: boolean; borrar: boolean } {
  return {
    editar: e === 'borrador' || e === 'programada' || e === 'fallida' || e === 'cancelada',
    mover: e === 'programada' || e === 'borrador',
    cancelar: e === 'programada',
    reintentar: e === 'fallida' || e === 'parcial',
    borrar: e === 'borrador' || e === 'cancelada' || e === 'fallida',
  };
}

export function estadoDesdeZernio(status: unknown): EstadoPublicacion | null {
  switch (String(status ?? '').toLowerCase()) {
    case 'draft':
    case 'pending_approval':
      return 'borrador';
    case 'scheduled':
      return 'programada';
    case 'publishing':
      return 'publicando';
    case 'published':
      return 'publicada';
    case 'partial':
      return 'parcial';
    case 'failed':
      return 'fallida';
    case 'cancelled':
    case 'canceled':
      return 'cancelada';
    default:
      return null;
  }
}

export type EstadoRed = 'pendiente' | 'publicada' | 'fallida' | 'cancelada' | 'eliminada';

export interface ResultadoRed {
  plataforma: string;
  cuentaId: string | null;
  estado: EstadoRed;
  url: string | null;
  error: string | null;
  categoria: string | null;
  publicadaAt: string | null;
}

export type Resultados = Record<string, ResultadoRed>;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Obj = Record<string, any>;

function estadoRed(status: unknown): EstadoRed {
  switch (String(status ?? '').toLowerCase()) {
    case 'published':
      return 'publicada';
    case 'failed':
      return 'fallida';
    case 'cancelled':
    case 'canceled':
      return 'cancelada';
    case 'deleted':
      return 'eliminada';
    default:
      return 'pendiente';
  }
}

/** Una entrada de `platforms[]` de Zernio → resultado de esa red, sin perder lo que ya sabíamos. */
export function resultadoDesdeEntrada(e: Obj, previo?: ResultadoRed): ResultadoRed {
  const url = e.platformPostUrl ?? e.publishedUrl ?? e.url ?? null;
  const error = e.errorMessage ?? (typeof e.error === 'string' ? e.error : e.error?.message) ?? null;
  const estado = e.removedFromPlatformAt ? 'eliminada' : estadoRed(e.status);
  return {
    plataforma: String(e.platform ?? previo?.plataforma ?? ''),
    cuentaId: e.accountId ? String(typeof e.accountId === 'object' ? e.accountId._id ?? '' : e.accountId) || null : previo?.cuentaId ?? null,
    estado,
    url: url ?? previo?.url ?? null,
    error: estado === 'publicada' ? null : error ?? (estado === 'fallida' ? previo?.error ?? null : null),
    categoria: e.errorCategory ?? (estado === 'fallida' ? previo?.categoria ?? null : null),
    publicadaAt: e.publishedAt ?? previo?.publicadaAt ?? null,
  };
}

/** Todas las entradas de un post → resultados por red (clave = plataforma). */
export function resultadosDesdePost(post: Obj | null | undefined, previos: Resultados = {}): Resultados {
  const r: Resultados = { ...previos };
  for (const e of (post?.platforms ?? []) as Obj[]) {
    const clave = String(e.platform ?? '');
    if (!clave) continue;
    r[clave] = resultadoDesdeEntrada(e, previos[clave]);
  }
  return r;
}

/** El error para mostrar en la fila: los de cada red que falló, unidos. */
export function errorResumen(res: Resultados): string | null {
  const errores = Object.values(res)
    .filter((x) => x.estado === 'fallida' && x.error)
    .map((x) => `${nombrePlataforma(x.plataforma)}: ${x.error}`);
  return errores.length ? errores.join(' · ') : null;
}

export function nombrePlataforma(p: string): string {
  return p === 'instagram' ? 'Instagram' : p === 'facebook' ? 'Facebook' : p === 'googlebusiness' ? 'Google Business' : p;
}

/** Los ids con que un evento post.* apunta a nuestra fila. */
export function idsDelEvento(evento: Obj): { publicacionId: string | null; postId: string | null } {
  const post = (evento?.post ?? evento?.data?.post ?? null) as Obj | null;
  const meta = (post?.metadata ?? evento?.metadata ?? {}) as Obj;
  const publicacionId = typeof meta.publicacionId === 'string' && meta.publicacionId ? meta.publicacionId : null;
  const postId = post?.id ?? post?._id ?? evento?.postId ?? null;
  return { publicacionId, postId: postId ? String(postId) : null };
}

export interface FilaEstado {
  estado: EstadoPublicacion;
  resultados: Resultados;
}

export interface CambioPublicacion {
  estado?: EstadoPublicacion;
  resultados?: Resultados;
  error?: string | null;
  publicada_at?: string | null;
  programada_para?: string | null;
}

/**
 * Qué cambia en la fila con un webhook post.*. Devuelve null si el evento no aplica
 * (post.recycled, post.external.*, tipos desconocidos) o si no cambia nada.
 *
 * Reglas:
 *  - post.scheduled → programada (también después de un reintento), salvo que ya esté publicada.
 *  - post.published / partial / failed → estado final, enlaces y errores por red.
 *  - post.cancelled → cancelada (la cuenta se desconectó).
 *  - post.platform.published / failed → solo el resultado de esa red; la fila pasa a "publicando".
 *  - post.platform.deleted → la red queda como eliminada (la borraron en la red).
 */
export function cambioDesdeEvento(evento: Obj, actual: FilaEstado): CambioPublicacion | null {
  const tipo = String(evento?.event ?? '');
  const post = (evento?.post ?? evento?.data?.post ?? {}) as Obj;
  const previos = actual.resultados ?? {};

  if (tipo === 'post.scheduled') {
    if (actual.estado === 'publicada') return null;
    const c: CambioPublicacion = { estado: 'programada', error: null };
    if (post.scheduledFor) c.programada_para = new Date(post.scheduledFor).toISOString();
    if (post.platforms) c.resultados = resultadosDesdePost(post, previos);
    return c;
  }

  if (tipo === 'post.published' || tipo === 'post.partial' || tipo === 'post.failed') {
    const estado: EstadoPublicacion = tipo === 'post.published' ? 'publicada' : tipo === 'post.partial' ? 'parcial' : 'fallida';
    const resultados = resultadosDesdePost(post, previos);
    const c: CambioPublicacion = { estado, resultados };
    if (estado === 'publicada') c.error = null;
    else c.error = errorResumen(resultados) ?? (estado === 'fallida' ? 'No se pudo publicar en ninguna red.' : 'Salió en algunas redes y falló en otras.');
    if (estado !== 'fallida') {
      c.publicada_at = post.publishedAt ? new Date(post.publishedAt).toISOString() : new Date(evento.timestamp ?? Date.now()).toISOString();
    }
    return c;
  }

  if (tipo === 'post.cancelled') {
    return {
      estado: 'cancelada',
      resultados: post.platforms ? resultadosDesdePost(post, previos) : previos,
      error: 'Zernio canceló la publicación porque la cuenta se desconectó. Reconectala en Conexiones y volvé a programarla.',
    };
  }

  if (tipo === 'post.platform.deleted') {
    const raiz = evento.platform;
    const nombre = typeof raiz === 'string' ? raiz : raiz?.platform ? String(raiz.platform) : null;
    if (!nombre) return null;
    const prev = previos[nombre] ?? resultadoDesdeEntrada({ platform: nombre });
    return { resultados: { ...previos, [nombre]: { ...prev, estado: 'eliminada' } } };
  }

  if (tipo === 'post.platform.published' || tipo === 'post.platform.failed') {
    // La forma exacta de estos eventos no está documentada: se acepta `platform` en la raíz
    // (objeto con la entrada, o solo el nombre) o la lista completa en post.platforms.
    const statusEvento = tipo === 'post.platform.published' ? 'published' : 'failed';
    const raiz = evento.platform;
    let entrada: Obj | null = null;
    if (raiz && typeof raiz === 'object') entrada = { status: statusEvento, ...raiz };
    else if (typeof raiz === 'string' && raiz) {
      entrada = { platform: raiz, status: statusEvento, platformPostUrl: evento.platformPostUrl ?? evento.publishedUrl, errorMessage: evento.errorMessage ?? evento.error };
    }
    let resultados: Resultados;
    if (entrada?.platform) {
      const clave = String(entrada.platform);
      resultados = { ...previos, [clave]: resultadoDesdeEntrada(entrada, previos[clave]) };
    } else if (Array.isArray(post.platforms)) {
      resultados = resultadosDesdePost(post, previos);
    } else {
      return null;
    }
    const c: CambioPublicacion = { resultados };
    if (actual.estado === 'programada') c.estado = 'publicando';
    return c;
  }

  return null;
}
