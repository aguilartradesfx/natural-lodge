import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { ACCIONES_VACIAS, estadoEnZernio, type EstadoZernio, type ReglaComentario } from './comentarios-reglas';
import { cuentasComentarios, type CuentaComentarios } from './comentarios-zernio';

// Lo que necesita la pantalla "Comenta y recibe": reglas con su estado en Zernio, cuentas
// conectadas, pipelines (para la acción de oportunidad) y los últimos comentarios del CRM.

export interface ReglaConEstado extends ReglaComentario {
  estadoZernio: EstadoZernio;
  etapaNombre: string | null;
}

export interface PipelineOpcion {
  id: string;
  nombre: string;
  etapas: { id: string; nombre: string }[];
}

export interface ComentarioCrm {
  id: string;
  contactoId: string;
  contacto: { nombre: string | null; apellidos: string | null; foto: string | null };
  texto: string | null;
  fecha: string;
  plataforma: string | null;
  usuario: string | null;
  permalink: string | null;
  publicacion: string | null;
  comentarioId: string | null;
  postId: string | null;
  cuentaId: string | null;
  reglas: { id: string; nombre: string }[];
  /** Respuesta pública que se mandó desde el panel. */
  respuesta: string | null;
  origen: 'zernio' | 'ghl';
}

export interface CuentaPublica {
  platform: CuentaComentarios['platform'];
  accountId: string;
  usuario: string | null;
  nombre: string | null;
  foto: string | null;
}

export interface DatosComentarios {
  reglas: ReglaConEstado[];
  cuentas: CuentaPublica[];
  pipelines: PipelineOpcion[];
  comentarios: ComentarioCrm[];
  resumen: { comentarios30: number; disparos: number; activas: number; enZernio: number };
}

export function normalizarRegla(r: Record<string, unknown>): ReglaComentario {
  const x = r as unknown as ReglaComentario;
  return {
    ...x,
    palabras_clave: x.palabras_clave ?? [],
    plataformas: x.plataformas ?? [],
    publicaciones: Array.isArray(x.publicaciones) ? x.publicaciones : [],
    respuestas_publicas: x.respuestas_publicas ?? [],
    variantes_dm: x.variantes_dm ?? [],
    acciones: { ...ACCIONES_VACIAS, ...((x.acciones as object | null) ?? {}) },
    zernio_ids: Array.isArray(x.zernio_ids) ? x.zernio_ids : [],
    disparos: x.disparos ?? 0,
  };
}

export async function leerRegla(db: SupabaseClient, id: string): Promise<ReglaComentario | null> {
  const { data, error } = await db.from('reglas_comentarios').select('*').eq('id', id).maybeSingle();
  if (error) throw new Error(`No se pudo leer la regla (${error.message})`);
  return data ? normalizarRegla(data) : null;
}

export async function datosComentarios(db: SupabaseClient): Promise<DatosComentarios> {
  const hace30 = new Date(Date.now() - 30 * 86_400_000).toISOString();
  const [reglasR, pipelinesR, etapasR, comentariosR, respuestasR, conteoR, cuentas] = await Promise.all([
    db.from('reglas_comentarios').select('*').order('created_at', { ascending: false }),
    db.from('pipelines').select('id, nombre, orden').eq('activo', true).order('orden'),
    db.from('pipeline_etapas').select('id, pipeline_id, nombre, orden').order('orden'),
    db
      .from('actividades')
      .select('id, contacto_id, contenido, datos, ocurrio_at, externo_id, contactos(nombre, apellidos, foto_url)')
      .eq('tipo', 'comentario')
      .eq('direccion', 'entrante')
      .order('ocurrio_at', { ascending: false })
      .limit(60),
    db
      .from('actividades')
      .select('contenido, datos')
      .eq('tipo', 'comentario')
      .eq('direccion', 'saliente')
      .order('ocurrio_at', { ascending: false })
      .limit(200),
    db.from('actividades').select('id', { count: 'exact', head: true }).eq('tipo', 'comentario').eq('direccion', 'entrante').gte('ocurrio_at', hace30),
    cuentasComentarios(),
  ]);
  for (const r of [reglasR, pipelinesR, etapasR, comentariosR, respuestasR]) {
    if (r.error) throw new Error(`No se pudieron leer los datos de comentarios (${r.error.message})`);
  }

  const etapas = (etapasR.data ?? []) as { id: string; pipeline_id: string; nombre: string }[];
  const pipelines: PipelineOpcion[] = ((pipelinesR.data ?? []) as { id: string; nombre: string }[]).map((p) => ({
    id: p.id,
    nombre: p.nombre,
    etapas: etapas.filter((e) => e.pipeline_id === p.id).map((e) => ({ id: e.id, nombre: e.nombre })),
  }));
  const nombreEtapa = new Map(etapas.map((e) => [e.id, e.nombre]));

  const reglas = ((reglasR.data ?? []) as Record<string, unknown>[]).map((fila) => {
    const r = normalizarRegla(fila);
    return { ...r, estadoZernio: estadoEnZernio(r, cuentas), etapaNombre: r.acciones.etapa_id ? (nombreEtapa.get(r.acciones.etapa_id) ?? null) : null };
  });

  const respuestas = new Map<string, string>();
  for (const s of (respuestasR.data ?? []) as { contenido: string | null; datos: Record<string, unknown> }[]) {
    const a = s.datos?.en_respuesta_a;
    if (a && s.contenido && !respuestas.has(String(a))) respuestas.set(String(a), s.contenido);
  }

  const comentarios: ComentarioCrm[] = ((comentariosR.data ?? []) as Record<string, unknown>[]).map((a) => {
    const d = (a.datos ?? {}) as Record<string, unknown>;
    const c = (a.contactos ?? {}) as { nombre: string | null; apellidos: string | null; foto_url: string | null };
    const comentarioId = d.comentario_id ? String(d.comentario_id) : null;
    return {
      id: String(a.id),
      contactoId: String(a.contacto_id),
      contacto: { nombre: c.nombre ?? null, apellidos: c.apellidos ?? null, foto: c.foto_url ?? null },
      texto: (a.contenido as string | null) ?? null,
      fecha: String(a.ocurrio_at),
      plataforma: d.plataforma ? String(d.plataforma) : null,
      usuario: d.usuario ? String(d.usuario) : null,
      permalink: (d.permalink ?? d.enlace ?? null) as string | null,
      publicacion: (d.publicacion as string | null) ?? null,
      comentarioId,
      postId: d.post_id ? String(d.post_id) : null,
      cuentaId: d.cuenta_id ? String(d.cuenta_id) : null,
      reglas: Array.isArray(d.reglas) ? (d.reglas as { id: string; nombre: string }[]) : [],
      respuesta: comentarioId ? (respuestas.get(comentarioId) ?? null) : null,
      origen: String(a.externo_id ?? '').startsWith('ghl:') ? 'ghl' : 'zernio',
    };
  });

  return {
    reglas,
    cuentas: cuentas.map((c) => ({ platform: c.platform, accountId: c.accountId, usuario: c.usuario, nombre: c.nombre, foto: c.foto })),
    pipelines,
    comentarios,
    resumen: {
      comentarios30: conteoR.count ?? 0,
      disparos: reglas.reduce((s, r) => s + (r.disparos ?? 0), 0),
      activas: reglas.filter((r) => r.activa).length,
      enZernio: reglas.filter((r) => r.estadoZernio === 'activa' || r.estadoZernio === 'cambios').length,
    },
  };
}
