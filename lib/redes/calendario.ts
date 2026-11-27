import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Obj } from '@/lib/zernio/cliente';
import { cuentasRedes, postsPublicados } from './analiticas';
import { conCache } from './cache';
import { estadoDesdeZernio, resultadosDesdePost } from './estado';
import type { CuentaRed, FilaPublicacion, ItemCalendario } from './tipos';
import { listarPostsZernio } from './zernio-posts';

// Lo que muestra /publicaciones: las filas del panel, los posts que viven en Zernio (creados
// desde su panel) y lo publicado directo en Instagram/Facebook (de las analíticas), todo
// junto para el calendario y la lista. Solo lecturas.

export interface DatosPublicaciones {
  items: ItemCalendario[];
  cuentas: CuentaRed[];
  avisos: string[];
}

const COLUMNAS = 'id, titulo, contenido, plataformas, cuentas, medios, opciones, estado, programada_para, publicada_at, zernio_post_id, resultados, error, creada_por, created_at, updated_at';

function itemDeFila(f: FilaPublicacion): ItemCalendario {
  const primero = f.medios?.[0];
  return {
    id: f.id,
    origen: 'panel',
    estado: f.estado,
    fecha: f.estado === 'publicada' || f.estado === 'parcial' ? f.publicada_at ?? f.programada_para : f.programada_para,
    contenido: f.contenido,
    plataformas: f.plataformas ?? [],
    miniatura: primero ? (primero.tipo === 'image' ? primero.url : null) : null,
    formato: f.plataformas?.includes('instagram') ? (f.opciones?.instagram?.tipo ?? 'feed').toUpperCase() : null,
    resultados: f.resultados ?? {},
    error: f.error,
    zernioPostId: f.zernio_post_id,
    fila: f,
    metricas: null,
  };
}

function itemDeZernio(p: Obj): ItemCalendario | null {
  const estado = estadoDesdeZernio(p.status);
  if (!estado) return null;
  const medio = Array.isArray(p.mediaItems) ? p.mediaItems[0] : null;
  return {
    id: `z:${p._id}`,
    origen: 'zernio',
    estado,
    fecha: p.scheduledFor ?? p.publishedAt ?? null,
    contenido: String(p.content ?? ''),
    plataformas: [...new Set(((p.platforms ?? []) as Obj[]).map((x) => String(x.platform ?? '')).filter(Boolean))],
    miniatura: medio ? (medio.thumbnail ?? (medio.type === 'image' ? medio.url : null)) : null,
    formato: null,
    resultados: resultadosDesdePost(p),
    error: null,
    zernioPostId: String(p._id),
    fila: null,
    metricas: null,
  };
}

export async function datosPublicaciones(db: SupabaseClient): Promise<DatosPublicaciones> {
  const avisos: string[] = [];
  const desde = new Date(Date.now() - 120 * 86_400_000).toISOString();

  const [filas, cuentas, zposts, publicados] = await Promise.all([
    db
      .from('redes_publicaciones')
      .select(COLUMNAS)
      .or(`programada_para.gte.${desde},programada_para.is.null,created_at.gte.${desde}`)
      .order('programada_para', { ascending: true, nullsFirst: false })
      .limit(500),
    cuentasRedes(db),
    conCache(db, 'zernio-posts', () => listarPostsZernio({ desde: desde.slice(0, 10), limite: 100 }), { ttlMs: 2 * 60_000, esperaTrasErrorMs: 60_000 }),
    postsPublicados(db, 90),
  ]);

  if (filas.error) throw new Error(filas.error.message);
  const propias = (filas.data ?? []) as FilaPublicacion[];
  const idsZernio = new Set(propias.map((f) => f.zernio_post_id).filter(Boolean) as string[]);
  const items: ItemCalendario[] = propias.map(itemDeFila);

  if (zposts.error) avisos.push(zposts.datos ? 'Los posts de Zernio pueden estar desactualizados.' : `No se pudieron leer los posts de Zernio: ${zposts.error}`);
  for (const p of zposts.datos ?? []) {
    if (idsZernio.has(String(p._id))) continue;
    const it = itemDeZernio(p);
    if (it) {
      idsZernio.add(String(p._id));
      items.push(it);
    }
  }

  if (publicados?.error && !publicados.datos?.length) avisos.push('No se pudo leer lo publicado en Instagram y Facebook.');
  for (const p of publicados?.datos ?? []) {
    if (p.postZernioId && idsZernio.has(p.postZernioId)) continue;
    items.push({
      id: `r:${p.id}`,
      origen: 'red',
      estado: 'publicada',
      fecha: p.publicadaAt,
      contenido: p.contenido,
      plataformas: [p.plataforma],
      miniatura: p.miniatura,
      formato: p.formato,
      resultados: { [p.plataforma]: { plataforma: p.plataforma, cuentaId: null, estado: 'publicada', url: p.url, error: null, categoria: null, publicadaAt: p.publicadaAt } },
      error: null,
      zernioPostId: p.postZernioId,
      fila: null,
      metricas: p.metricas,
    });
  }

  if (cuentas.error) avisos.push(cuentas.datos?.length ? 'La lista de cuentas de Zernio puede estar desactualizada.' : `No se pudieron leer las cuentas de Zernio: ${cuentas.error}`);
  return {
    items,
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    cuentas: (cuentas.datos ?? []).map(({ perfilId, ...c }) => c),
    avisos,
  };
}
