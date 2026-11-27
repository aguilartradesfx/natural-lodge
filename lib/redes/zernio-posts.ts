import 'server-only';
import { zernio, type Obj } from '@/lib/zernio/cliente';

// Llamadas a Zernio que crean, cambian o borran publicaciones. Cada una se dispara SOLO
// desde una acción explícita de una persona en el panel (Programar, Publicar ahora,
// arrastrar en el calendario, Cancelar, Reintentar). Las rutas aceptan `dryRun` para
// probar el armado sin tocar Zernio.
//
// Docs (docs/zernio/llms-full.txt): "Posting API", "Scheduler API" (mover / cancelar),
// "Post lifecycle" (qué se puede hacer en cada estado), "Error handling" (207 = alguna
// red falló, pero es 2xx).

export interface RespuestaPost {
  post: Obj;
  mensaje: string | null;
  avisos: string[];
}

function respuesta(r: Obj | null): RespuestaPost {
  return { post: (r?.post ?? r ?? {}) as Obj, mensaje: r?.message ?? null, avisos: Array.isArray(r?.warnings) ? r.warnings : [] };
}

/** POST /v1/posts. `clave` va como Idempotency-Key: un reintento de red no duplica el post. */
export async function crearPostZernio(cuerpo: Obj, clave: string): Promise<RespuestaPost> {
  const r = await zernio<Obj>('/posts', { method: 'POST', body: JSON.stringify(cuerpo), headers: { 'Idempotency-Key': clave } });
  return respuesta(r);
}

/** PUT /v1/posts/{id}: editar o mover (draft, scheduled, failed, partial, cancelled). */
export async function actualizarPostZernio(postId: string, cuerpo: Obj): Promise<RespuestaPost> {
  const r = await zernio<Obj>(`/posts/${encodeURIComponent(postId)}`, { method: 'PUT', body: JSON.stringify(cuerpo) });
  return respuesta(r);
}

/** DELETE /v1/posts/{id}: saca del calendario un post que no se publicó. 404 = ya no existe. */
export async function borrarPostZernio(postId: string): Promise<void> {
  try {
    await zernio(`/posts/${encodeURIComponent(postId)}`, { method: 'DELETE' });
  } catch (e) {
    if ((e as { estado?: number }).estado === 404) return;
    throw e;
  }
}

/** POST /v1/posts/{id}/retry: vuelve a publicar solo en las redes que fallaron. */
export async function reintentarPostZernio(postId: string): Promise<RespuestaPost> {
  const r = await zernio<Obj>(`/posts/${encodeURIComponent(postId)}/retry`, { method: 'POST' });
  return respuesta(r);
}

/** GET /v1/posts (solo lectura): posts que viven en Zernio, para el calendario. */
export async function listarPostsZernio(opts: { desde?: string; hasta?: string; limite?: number } = {}): Promise<Obj[]> {
  const q = new URLSearchParams({ limit: String(opts.limite ?? 100) });
  if (opts.desde) q.set('dateFrom', opts.desde);
  if (opts.hasta) q.set('dateTo', opts.hasta);
  const r = await zernio<Obj>(`/posts?${q}`);
  return (r?.posts ?? []) as Obj[];
}
