import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Obj } from '@/lib/zernio/cliente';
import { agregarEtiquetas, nombreCompleto, notificar, partirNombre, registrarActividad, registrarLead } from '@/lib/crm/contactos';
import type { Contacto } from '@/lib/crm/tipos';
import {
  NOMBRE_PLATAFORMA,
  ACCIONES_VACIAS,
  esPlataformaRegla,
  pareceUnaPregunta,
  reglasQueCoinciden,
  type PlataformaRegla,
  type ReglaComentario,
} from './comentarios-reglas';

// Comentarios en publicaciones de Instagram y Facebook (comment.received).
//
// 1. El comentario queda en el historial de quien comentó (actividad 'comentario',
//    externo_id 'zernio:comentario:<id>'). Si la persona es nueva, se crea el contacto; si
//    ya existe (mismo id en la red, mismo @usuario o el mismo comentarista importado de
//    GHL), se reusa.
// 2. Las reglas encendidas de "Comenta y recibe" que coinciden (red, publicación, palabra)
//    corren sus acciones del CRM: etiquetas, aviso, tarea y pipeline. El DM y la respuesta
//    pública NO los manda el CRM: los manda la automatización nativa de Zernio.
// 3. Un comentario sin regla que parece una pregunta avisa al equipo en la campana.
//
// Los comentarios de la propia cuenta (respuestas del lodge) se ignoran.

type Resultado = 'procesado' | 'ignorado' | 'duplicado';

export async function procesarEventoComentario(db: SupabaseClient, evento: Obj): Promise<Resultado> {
  return procesarComentario(db, evento);
}

export interface OpcionesComentario {
  /** Ids de la cuenta del lodge en la red (además de isOwnAccount y el @usuario). */
  idsPropios?: string[];
}

const recortar = (t: unknown, n: number): string => {
  const s = String(t ?? '').replace(/\s+/g, ' ').trim();
  return s.length > n ? `${s.slice(0, n - 1)}…` : s;
};

const escaparLike = (t: string) => t.replace(/[\\%_]/g, (c) => `\\${c}`);

/** ¿Lo escribió la cuenta del lodge? */
export function esComentarioPropio(c: Obj, cuenta: Obj, idsPropios: string[] = []): boolean {
  const autor = (c.author ?? {}) as Obj;
  if (autor.isOwnAccount === true) return true;
  const usuario = String(autor.username ?? '').toLowerCase().replace(/^@/, '');
  if (usuario && usuario === String(cuenta.username ?? '').toLowerCase().replace(/^@/, '')) return true;
  return !!autor.id && idsPropios.includes(String(autor.id));
}

export async function procesarComentario(db: SupabaseClient, evento: Obj, opts: OpcionesComentario = {}): Promise<Resultado> {
  const c = (evento.comment ?? {}) as Obj;
  const post = (evento.post ?? {}) as Obj;
  const cuenta = (evento.account ?? {}) as Obj;
  const plataforma = String(c.platform ?? cuenta.platform ?? '').toLowerCase();
  if (!esPlataformaRegla(plataforma) || !c.id || !c.author?.id) return 'ignorado';
  if (esComentarioPropio(c, cuenta, opts.idsPropios)) return 'ignorado';

  const externo = `zernio:comentario:${c.id}`;
  const { data: ya, error: errorYa } = await db.from('actividades').select('id').eq('externo_id', externo).maybeSingle();
  if (errorYa) throw new Error(`No se pudo revisar el comentario (${errorYa.message})`);
  if (ya) return 'duplicado';

  const texto = typeof c.text === 'string' && c.text.trim() ? c.text : null;
  const platformPostId = String(c.platformPostId ?? post.platformPostId ?? '') || null;
  const postId = String(c.postId ?? post.id ?? '') || null;
  const cuentaId = String(cuenta.accountId ?? cuenta.id ?? '') || null;
  const autor = c.author as Obj;
  const usuario = autor.username ? String(autor.username).replace(/^@/, '') : null;

  const { contacto, nuevo } = await ubicarComentarista(db, {
    plataforma,
    autorId: String(autor.id),
    usuario,
    nombre: autor.name ? String(autor.name).trim() : null,
    foto: autor.picture ?? null,
    cuentaId,
    permalink: post.permalink ?? null,
  });

  const reglas = await reglasEncendidas(db);
  const coincidentes = reglasQueCoinciden(reglas, { plataforma, platformPostId, postId, texto });

  try {
    await registrarActividad(db, {
      contacto_id: contacto.id,
      tipo: 'comentario',
      direccion: 'entrante',
      contenido: texto,
      datos: {
        proveedor: 'zernio',
        plataforma,
        comentario_id: String(c.id),
        post_id: platformPostId,
        zernio_post_id: postId,
        cuenta_id: cuentaId,
        permalink: post.permalink ?? null,
        enlace: post.permalink ?? null,
        publicacion: post.content ? recortar(post.content, 300) : null,
        imagen: post.imageUrl ?? null,
        es_respuesta: !!c.isReply,
        comentario_padre: c.parentCommentId ?? null,
        ...(usuario ? { usuario } : {}),
        ...(c.ad ? { anuncio: { id: c.ad.id ?? null, titulo: c.ad.title ?? null } } : {}),
        ...(coincidentes.length ? { reglas: coincidentes.map((r) => ({ id: r.id, nombre: r.nombre })) } : {}),
      },
      autor: null,
      externo_id: externo,
      ocurrio_at: fecha(c.createdAt ?? evento.timestamp),
    });
  } catch (e) {
    if (String((e as Error).message).includes('duplicate')) return 'duplicado';
    throw e;
  }

  const red = NOMBRE_PLATAFORMA[plataforma];
  const quien = nombreCompleto(contacto);
  const ctx: ContextoAcciones = { plataforma, red, quien, texto, permalink: post.permalink ?? null, comentarioId: String(c.id) };

  for (const regla of coincidentes) {
    const fallas = await ejecutarAcciones(db, regla, contacto, ctx);
    const { error } = await db
      .from('reglas_comentarios')
      .update({ disparos: (regla.disparos ?? 0) + 1, ultimo_disparo_at: new Date().toISOString() })
      .eq('id', regla.id);
    if (error) fallas.push(`contador: ${error.message}`);
    if (fallas.length) console.error(`comentarios: la regla "${regla.nombre}" no pudo hacer todo`, fallas);
  }

  if (!coincidentes.length && pareceUnaPregunta(texto)) {
    await notificar(db, {
      tipo: 'comentario',
      titulo: `Pregunta en ${red}: ${quien}${nuevo ? ' (nuevo)' : ''}`,
      cuerpo: `"${recortar(texto, 220)}"${post.permalink ? `\n${post.permalink}` : ''}`,
      enlace: '/comentarios?tab=recientes',
      contacto_id: contacto.id,
    });
  }
  return 'procesado';
}

function fecha(crudo: unknown): string {
  const t = crudo ? Date.parse(String(crudo).replace(/\+0000$/, 'Z')) : NaN;
  return new Date(Number.isFinite(t) ? t : Date.now()).toISOString();
}

// ── Reglas ───────────────────────────────────────────────────────

async function reglasEncendidas(db: SupabaseClient): Promise<ReglaComentario[]> {
  const { data, error } = await db.from('reglas_comentarios').select('*').eq('activa', true);
  if (error) throw new Error(`No se pudieron leer las reglas de comentarios (${error.message})`);
  return ((data ?? []) as ReglaComentario[]).map((r) => ({
    ...r,
    acciones: { ...ACCIONES_VACIAS, ...(r.acciones ?? {}) },
    publicaciones: r.publicaciones ?? [],
    palabras_clave: r.palabras_clave ?? [],
    plataformas: r.plataformas ?? [],
  }));
}

// ── Quién comentó ────────────────────────────────────────────────

interface Comentarista {
  plataforma: PlataformaRegla;
  autorId: string;
  usuario: string | null;
  nombre: string | null;
  foto: string | null;
  cuentaId: string | null;
  permalink: string | null;
}

/**
 * El contacto de quien comentó. En orden: el mismo id en la red (contacto_canales), el mismo
 * @usuario de Instagram, el mismo comentarista importado de GHL (sus comentarios guardan el
 * usuario), un contacto importado cuyo nombre es ese @usuario. Si no aparece, uno nuevo.
 */
export async function ubicarComentarista(db: SupabaseClient, p: Comentarista): Promise<{ contacto: Contacto; nuevo: boolean }> {
  const canal = p.plataforma === 'instagram' ? 'instagram' : 'messenger';

  const { data: fila, error: e1 } = await db
    .from('contacto_canales')
    .select('id, contacto_id, usuario, nombre, foto, contactos(*)')
    .eq('proveedor', 'zernio')
    .eq('canal', canal)
    .eq('externo_id', p.autorId)
    .maybeSingle();
  if (e1) throw new Error(`No se pudo buscar al comentarista (${e1.message})`);
  if (fila?.contactos) {
    const cambios: Record<string, unknown> = {};
    if (!fila.usuario && p.usuario) cambios.usuario = p.usuario;
    if (!fila.nombre && p.nombre) cambios.nombre = p.nombre;
    if (p.foto && p.foto !== fila.foto) cambios.foto = p.foto;
    if (Object.keys(cambios).length) await db.from('contacto_canales').update(cambios).eq('id', fila.id);
    return { contacto: fila.contactos as unknown as Contacto, nuevo: false };
  }

  let contacto: Contacto | null = null;
  const clave = p.plataforma === 'instagram' ? p.usuario : (p.nombre ?? p.usuario);

  if (p.plataforma === 'instagram' && p.usuario) {
    const { data } = await db
      .from('contacto_canales')
      .select('contactos(*)')
      .eq('canal', 'instagram')
      .ilike('usuario', escaparLike(p.usuario))
      .limit(1);
    contacto = ((data?.[0] as Obj | undefined)?.contactos as Contacto | undefined) ?? null;
  }

  if (!contacto && clave) {
    const { data } = await db
      .from('actividades')
      .select('contacto_id, contactos(*)')
      .eq('tipo', 'comentario')
      .ilike('datos->>usuario', escaparLike(clave))
      .order('ocurrio_at', { ascending: false })
      .limit(1);
    contacto = ((data?.[0] as Obj | undefined)?.contactos as Contacto | undefined) ?? null;
  }

  if (!contacto && p.plataforma === 'instagram' && p.usuario) {
    const { data } = await db
      .from('contactos')
      .select('*')
      .ilike('nombre', escaparLike(p.usuario))
      .is('apellidos', null)
      .eq('origen', 'instagram')
      .limit(2);
    if (data?.length === 1) contacto = data[0] as Contacto;
  }

  let nuevo = false;
  if (!contacto) {
    const partes = p.nombre ? partirNombre(p.nombre) : { nombre: p.usuario, apellidos: null };
    const r = await registrarLead(db, {
      nombre: partes.nombre,
      apellidos: partes.apellidos,
      origen: 'comentario',
      atribucion: { canal: p.plataforma, via: 'comentario', publicacion: p.permalink },
    });
    contacto = r.contacto;
    nuevo = r.nuevo;
  }

  const { error: e2 } = await db.from('contacto_canales').upsert(
    {
      contacto_id: contacto.id,
      canal,
      proveedor: 'zernio',
      externo_id: p.autorId,
      cuenta_id: p.cuentaId,
      nombre: p.nombre,
      usuario: p.usuario,
      foto: p.foto,
    },
    { onConflict: 'proveedor,canal,externo_id', ignoreDuplicates: true },
  );
  if (e2) console.error('comentarios: no se pudo guardar el canal del comentarista', e2);
  if (!contacto.foto_url && p.foto && nuevo) await db.from('contactos').update({ foto_url: p.foto }).eq('id', contacto.id);
  return { contacto, nuevo };
}

// ── Acciones del CRM ─────────────────────────────────────────────

interface ContextoAcciones {
  plataforma: PlataformaRegla;
  red: string;
  quien: string;
  texto: string | null;
  permalink: string | null;
  comentarioId: string;
}

/** Corre las acciones de la regla. Devuelve lo que falló (no lanza: una acción no tumba las demás). */
export async function ejecutarAcciones(db: SupabaseClient, regla: ReglaComentario, contacto: Contacto, ctx: ContextoAcciones): Promise<string[]> {
  const a = { ...ACCIONES_VACIAS, ...(regla.acciones ?? {}) };
  const fallas: string[] = [];
  const intentar = async (nombre: string, fn: () => Promise<unknown>) => {
    try {
      await fn();
    } catch (e) {
      fallas.push(`${nombre}: ${e instanceof Error ? e.message : String(e)}`);
    }
  };

  if (a.etiquetas.length) await intentar('etiquetas', () => agregarEtiquetas(db, contacto.id, a.etiquetas));

  if (a.crear_tarea) {
    await intentar('tarea', async () => {
      const { error } = await db.from('tareas').insert({
        contacto_id: contacto.id,
        titulo: a.tarea_titulo?.trim() || `Dar seguimiento a ${ctx.quien}: comentó en ${ctx.red}`,
        notas: [`Regla "${regla.nombre}".`, ctx.texto ? `Comentario: "${recortar(ctx.texto, 400)}"` : null, ctx.permalink].filter(Boolean).join('\n'),
        vence_at: new Date(Date.now() + 24 * 3600_000).toISOString(),
        prioridad: 'normal',
        creada_por: 'comenta_y_recibe',
        externo_id: `comentario:${ctx.comentarioId}:${regla.id}`,
      });
      if (error && error.code !== '23505') throw new Error(error.message);
    });
  }

  if (a.pipeline_id && a.etapa_id) {
    await intentar('pipeline', () => ponerEnPipeline(db, { pipelineId: a.pipeline_id!, etapaId: a.etapa_id!, contacto, regla, red: ctx.red }));
  }

  if (a.avisar_equipo) {
    await notificar(db, {
      tipo: 'comentario',
      titulo: `${ctx.quien} comentó en ${ctx.red} · ${regla.nombre}`,
      cuerpo: `${ctx.texto ? `"${recortar(ctx.texto, 220)}"` : '(sin texto)'}${ctx.permalink ? `\n${ctx.permalink}` : ''}`,
      enlace: `/contactos/${contacto.id}`,
      contacto_id: contacto.id,
    });
  }
  return fallas;
}

/**
 * Crea la oportunidad del contacto en la etapa elegida o, si ya tiene una abierta en ese
 * pipeline, la mueve ahí. Nunca la mueve hacia atrás ni toca una ganada o perdida.
 */
async function ponerEnPipeline(
  db: SupabaseClient,
  o: { pipelineId: string; etapaId: string; contacto: Contacto; regla: ReglaComentario; red: string },
): Promise<void> {
  const { data: etapas, error: e0 } = await db.from('pipeline_etapas').select('id, nombre, orden').eq('pipeline_id', o.pipelineId);
  if (e0) throw new Error(e0.message);
  const destino = (etapas ?? []).find((e) => e.id === o.etapaId);
  if (!destino) throw new Error('La etapa elegida ya no existe en ese pipeline');

  const { data: abiertas, error: e1 } = await db
    .from('oportunidades')
    .select('id, etapa_id, estado')
    .eq('pipeline_id', o.pipelineId)
    .eq('contacto_id', o.contacto.id)
    .order('created_at', { ascending: false })
    .limit(5);
  if (e1) throw new Error(e1.message);
  const actual = (abiertas ?? []).find((x) => x.estado === 'abierta');
  if ((abiertas ?? []).some((x) => x.estado === 'ganada' || x.estado === 'perdida') && !actual) return;

  if (actual) {
    if (actual.etapa_id === o.etapaId) return;
    const orden = (etapas ?? []).find((e) => e.id === actual.etapa_id)?.orden ?? -1;
    if (orden >= destino.orden) return; // ya está más adelante
    const { error } = await db.from('oportunidades').update({ etapa_id: o.etapaId, etapa_cambiada_at: new Date().toISOString() }).eq('id', actual.id);
    if (error) throw new Error(error.message);
    await registrarActividad(db, {
      contacto_id: o.contacto.id,
      tipo: 'cambio_etapa',
      contenido: `Pasó a "${destino.nombre}" por la regla "${o.regla.nombre}" (comentó en ${o.red}).`,
      datos: { oportunidad_id: actual.id, pipeline_id: o.pipelineId, etapa_id: o.etapaId, regla_id: o.regla.id },
      autor: 'automatizacion',
    });
    return;
  }

  const { data: nueva, error } = await db
    .from('oportunidades')
    .insert({
      pipeline_id: o.pipelineId,
      etapa_id: o.etapaId,
      contacto_id: o.contacto.id,
      nombre: `${nombreCompleto(o.contacto)} · ${o.regla.nombre}`,
      fuente: `comentario:${o.red.toLowerCase()}`,
    })
    .select('id')
    .single();
  if (error) throw new Error(error.message);
  await registrarActividad(db, {
    contacto_id: o.contacto.id,
    tipo: 'cambio_etapa',
    contenido: `Entró al pipeline en "${destino.nombre}" por la regla "${o.regla.nombre}" (comentó en ${o.red}).`,
    datos: { oportunidad_id: nueva.id, pipeline_id: o.pipelineId, etapa_id: o.etapaId, regla_id: o.regla.id },
    autor: 'automatizacion',
  });
}
