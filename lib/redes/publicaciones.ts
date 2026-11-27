import 'server-only';
import { createHash } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { ErrorCrm } from '@/lib/crm/contactos';
import { cuentasZernio, ErrorZernio, type Obj } from '@/lib/zernio/cliente';
import { cambioDesdeEvento, errorResumen, estadoDesdeZernio, idsDelEvento, resultadosDesdePost, type CambioPublicacion, type EstadoPublicacion, type Resultados } from './estado';
import { problemaProgramacion } from './horario';
import {
  construirPayloadEdicion,
  construirPayloadPost,
  hayErrores,
  NOMBRE_RED,
  payloadReprogramar,
  REDES_PUBLICABLES,
  validarPublicacion,
  type CuentaDestino,
  type DatosPublicacion,
  type Medio,
  type ModoEnvio,
  type OpcionesPublicacion,
  type Problema,
  type RedPublicable,
} from './payload';
import { cuentasParaFila, type FilaPublicacion } from './tipos';
import { actualizarPostZernio, borrarPostZernio, crearPostZernio, reintentarPostZernio } from './zernio-posts';

// Publicaciones: borradores en la tabla, y Programar / Publicar ahora / mover / cancelar /
// reintentar contra Zernio. Toda llamada que publica sale de una acción de una persona en el
// panel; con `dryRun` se arma el payload y se devuelve sin tocar Zernio ni la tabla.
//
// Estado: lo que contesta Zernio al crear (published/partial/failed con publishNow,
// scheduled al programar) y después los webhooks post.* (procesarEventoPublicacion).

export interface EntradaPublicacion {
  id?: string | null;
  titulo?: string | null;
  contenido: string;
  cuentas: CuentaDestino[];
  medios: Medio[];
  opciones: OpcionesPublicacion;
  /** ISO UTC. En un borrador es opcional (lo ubica en el calendario). */
  programadaPara?: string | null;
}

const COLUMNAS = 'id, titulo, contenido, plataformas, cuentas, medios, opciones, estado, programada_para, publicada_at, zernio_post_id, resultados, error, creada_por, created_at, updated_at';

// ── Entrada (lo que llega del compositor) ──

const texto = (v: unknown, max: number): string => (typeof v === 'string' ? v.slice(0, max) : '');

/** Convierte el cuerpo JSON en una entrada válida o lanza ErrorCrm('datos'). */
export function leerEntrada(b: Record<string, unknown>): EntradaPublicacion {
  const cuentasCrudas = Array.isArray(b.cuentas) ? b.cuentas : [];
  const cuentas: CuentaDestino[] = [];
  for (const c of cuentasCrudas as Obj[]) {
    const plataforma = String(c?.plataforma ?? c?.platform ?? '') as RedPublicable;
    const cuentaId = String(c?.cuentaId ?? c?.accountId ?? '').trim();
    if (!REDES_PUBLICABLES.includes(plataforma) || !cuentaId) throw new ErrorCrm('datos', 'Hay una red elegida que no se reconoce.');
    cuentas.push({ plataforma, cuentaId });
  }
  const medios: Medio[] = [];
  for (const m of (Array.isArray(b.medios) ? b.medios : []) as Obj[]) {
    const url = String(m?.url ?? '');
    const tipo = m?.tipo === 'video' ? 'video' : m?.tipo === 'image' ? 'image' : null;
    if (!/^https:\/\//.test(url) || !tipo) throw new ErrorCrm('datos', 'Una de las fotos o videos no tiene una dirección válida. Quitala y subila de nuevo.');
    medios.push({
      url,
      tipo,
      ...(typeof m.nombre === 'string' ? { nombre: m.nombre.slice(0, 200) } : {}),
      ...(typeof m.ruta === 'string' ? { ruta: m.ruta.slice(0, 300) } : {}),
      ...(typeof m.alt === 'string' && m.alt.trim() ? { alt: m.alt.slice(0, 1000) } : {}),
      ...(typeof m.tamano === 'number' ? { tamano: m.tamano } : {}),
    });
  }
  if (medios.length > 20) throw new ErrorCrm('datos', 'Se pueden adjuntar hasta 20 fotos o videos.');
  const o = (b.opciones ?? {}) as Obj;
  const tipoIg = o.instagram?.tipo;
  const opciones: OpcionesPublicacion = {};
  if (o.instagram) {
    opciones.instagram = {
      tipo: tipoIg === 'reel' || tipoIg === 'story' ? tipoIg : 'feed',
      colaboradores: Array.isArray(o.instagram.colaboradores) ? o.instagram.colaboradores.map((x: unknown) => String(x).slice(0, 60)).slice(0, 10) : [],
      ...(o.instagram.compartirEnFeed === false ? { compartirEnFeed: false } : {}),
    };
  }
  if (o.facebook) opciones.facebook = { primerComentario: texto(o.facebook.primerComentario, 8000) };
  const programadaPara = typeof b.programadaPara === 'string' && b.programadaPara ? b.programadaPara : null;
  if (programadaPara && !Number.isFinite(Date.parse(programadaPara))) throw new ErrorCrm('datos', 'La fecha de publicación no es válida.');
  return {
    id: typeof b.id === 'string' && b.id ? b.id : null,
    titulo: texto(b.titulo, 200) || null,
    contenido: texto(b.contenido, 70_000),
    cuentas,
    medios,
    opciones,
    programadaPara: programadaPara ? new Date(programadaPara).toISOString() : null,
  };
}

function datosDeEntrada(e: EntradaPublicacion): DatosPublicacion {
  return { contenido: e.contenido, cuentas: e.cuentas, medios: e.medios, opciones: e.opciones };
}

function columnasDeEntrada(e: EntradaPublicacion) {
  return {
    titulo: e.titulo ?? null,
    contenido: e.contenido,
    plataformas: [...new Set(e.cuentas.map((c) => c.plataforma))],
    cuentas: cuentasParaFila(e.cuentas),
    medios: e.medios,
    opciones: e.opciones,
  };
}

async function leerFila(db: SupabaseClient, id: string): Promise<FilaPublicacion> {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) throw new ErrorCrm('no_encontrado', 'Esa publicación ya no existe.');
  const { data, error } = await db.from('redes_publicaciones').select(COLUMNAS).eq('id', id).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new ErrorCrm('no_encontrado', 'Esa publicación ya no existe.');
  return data as FilaPublicacion;
}

async function actualizarFila(db: SupabaseClient, id: string, cambios: object): Promise<FilaPublicacion> {
  const { data, error } = await db.from('redes_publicaciones').update(cambios as Record<string, unknown>).eq('id', id).select(COLUMNAS).single();
  if (error) throw new Error(error.message);
  return data as FilaPublicacion;
}

/** Error de Zernio → mensaje claro en español (y el detalle de Zernio al final). */
function errorDeZernio(e: unknown, accion: string): ErrorCrm {
  if (e instanceof ErrorZernio) {
    const detalle = e.message.replace(/^Zernio \d+:\s*/, '');
    if (e.estado === 0) return new ErrorCrm('conexion', 'Falta configurar la llave de Zernio en el servidor.');
    if (e.estado === 409) return new ErrorCrm('duplicado', `Zernio no lo aceptó: este mismo contenido ya está programado o se publicó en esa cuenta en las últimas 24 horas. (${detalle})`);
    if (e.estado === 429) return new ErrorCrm('ocupado', 'Zernio pidió esperar un momento (demasiadas solicitudes). Probá de nuevo en un minuto.');
    if (e.estado >= 400 && e.estado < 500) return new ErrorCrm('datos', `Zernio no aceptó ${accion}: ${detalle}`);
    return new ErrorCrm('conexion', `Zernio no respondió bien al ${accion === 'la publicación' ? 'publicar' : 'guardar'}. Probá de nuevo en unos minutos. (${detalle})`);
  }
  return new ErrorCrm('conexion', `No se pudo hablar con Zernio: ${e instanceof Error ? e.message : String(e)}`);
}

/** Las cuentas elegidas tienen que estar conectadas y activas en Zernio. */
async function comprobarCuentas(cuentas: CuentaDestino[]): Promise<void> {
  let conectadas;
  try {
    conectadas = await cuentasZernio();
  } catch (e) {
    throw errorDeZernio(e, 'la publicación');
  }
  for (const c of cuentas) {
    const cuenta = conectadas.find((x) => x.id === c.cuentaId && x.plataforma === c.plataforma);
    if (!cuenta) throw new ErrorCrm('datos', `La cuenta de ${NOMBRE_RED[c.plataforma]} elegida no está conectada en Zernio. Conectala en Conexiones.`);
    if (!cuenta.activa || cuenta.necesitaReconexion) throw new ErrorCrm('datos', `La cuenta de ${NOMBRE_RED[c.plataforma]} necesita reconectarse en Conexiones antes de publicar.`);
  }
}

function primerError(p: Problema[]): string {
  const e = p.find((x) => x.nivel === 'error');
  return e ? (e.red ? `${NOMBRE_RED[e.red]}: ${e.mensaje}` : e.mensaje) : 'Revisá la publicación.';
}

// ── Borrador ──

/** Guarda (o actualiza) un borrador. No llama a Zernio. */
export async function guardarBorrador(db: SupabaseClient, autor: string, e: EntradaPublicacion): Promise<FilaPublicacion> {
  if (!e.contenido.trim() && !e.medios.length) throw new ErrorCrm('datos', 'Escribí algo o agregá una foto antes de guardar el borrador.');
  const cols = { ...columnasDeEntrada(e), programada_para: e.programadaPara ?? null };
  if (e.id) {
    const actual = await leerFila(db, e.id);
    if (actual.estado !== 'borrador' && actual.estado !== 'cancelada' && actual.estado !== 'fallida') {
      throw new ErrorCrm('ocupado', 'Esta publicación ya está programada o publicada: guardala con "Programar" o duplicala.');
    }
    if (actual.zernio_post_id && actual.estado === 'fallida') await borrarPostZernio(actual.zernio_post_id).catch(() => undefined);
    return actualizarFila(db, e.id, { ...cols, estado: 'borrador', error: null, zernio_post_id: null, resultados: {} });
  }
  const { data, error } = await db.from('redes_publicaciones').insert({ ...cols, estado: 'borrador', creada_por: autor }).select(COLUMNAS).single();
  if (error) throw new Error(error.message);
  return data as FilaPublicacion;
}

// ── Programar / Publicar ahora ──

export interface ResultadoEnvio {
  dryRun: boolean;
  /** Lo que se mandó (o se mandaría) a Zernio. */
  metodo: 'POST' | 'PUT';
  ruta: string;
  payload: Obj;
  problemas: Problema[];
  fila: FilaPublicacion | null;
}

function claveIdempotencia(id: string, payload: Obj): string {
  return `nl-${id}-${createHash('sha256').update(JSON.stringify(payload)).digest('hex').slice(0, 24)}`;
}

function cambiosDesdeRespuesta(post: Obj, programadaPara: string | null, previos: Resultados = {}): CambioPublicacion & { zernio_post_id?: string } {
  const estado: EstadoPublicacion = estadoDesdeZernio(post.status) ?? (programadaPara ? 'programada' : 'publicando');
  const resultados = resultadosDesdePost(post, previos);
  const c: CambioPublicacion & { zernio_post_id?: string } = { estado, resultados, error: null };
  const id = post._id ?? post.id;
  if (id) c.zernio_post_id = String(id);
  if (post.scheduledFor) c.programada_para = new Date(post.scheduledFor).toISOString();
  else if (programadaPara) c.programada_para = programadaPara;
  if (estado === 'publicada' || estado === 'parcial') c.publicada_at = post.publishedAt ? new Date(post.publishedAt).toISOString() : new Date().toISOString();
  if (estado === 'fallida' || estado === 'parcial') c.error = errorResumen(resultados) ?? 'Zernio no pudo publicar en todas las redes.';
  return c;
}

export async function enviarPublicacion(
  db: SupabaseClient,
  autor: string,
  e: EntradaPublicacion,
  modo: ModoEnvio,
  opts: { dryRun?: boolean; ahora?: Date } = {},
): Promise<ResultadoEnvio> {
  const datos = datosDeEntrada(e);
  const problemas = validarPublicacion(datos);
  if (hayErrores(problemas)) throw new ErrorCrm('datos', primerError(problemas));
  if (modo === 'programar') {
    if (!e.programadaPara) throw new ErrorCrm('datos', 'Elegí el día y la hora de publicación.');
    const p = problemaProgramacion(e.programadaPara, opts.ahora);
    if (p) throw new ErrorCrm('datos', p);
  }

  const actual = e.id ? await leerFila(db, e.id) : null;
  if (actual && !['borrador', 'programada', 'fallida', 'cancelada'].includes(actual.estado)) {
    throw new ErrorCrm('ocupado', 'Esta publicación ya salió o se está publicando. Duplicala para hacer otra.');
  }
  // Una programada que se edita y se vuelve a programar → PUT del post existente.
  const editarExistente = !!(actual?.zernio_post_id && actual.estado === 'programada' && modo === 'programar');
  const programadaPara = modo === 'programar' ? e.programadaPara! : null;

  if (opts.dryRun) {
    const payload = editarExistente ? construirPayloadEdicion(datos, programadaPara!) : construirPayloadPost(datos, { modo, programadaPara, publicacionId: actual?.id ?? 'vista-previa' });
    return {
      dryRun: true,
      metodo: editarExistente ? 'PUT' : 'POST',
      ruta: editarExistente ? `/v1/posts/${actual!.zernio_post_id}` : '/v1/posts',
      payload,
      problemas,
      fila: null,
    };
  }

  await comprobarCuentas(e.cuentas);

  // La fila existe antes de llamar a Zernio: su id viaja en metadata y vuelve en los webhooks.
  let fila: FilaPublicacion;
  if (actual) {
    fila = await actualizarFila(db, actual.id, { ...columnasDeEntrada(e), programada_para: programadaPara ?? actual.programada_para, error: null });
  } else {
    const { data, error } = await db
      .from('redes_publicaciones')
      .insert({ ...columnasDeEntrada(e), estado: 'borrador', programada_para: programadaPara, creada_por: autor })
      .select(COLUMNAS)
      .single();
    if (error) throw new Error(error.message);
    fila = data as FilaPublicacion;
  }

  if (editarExistente) {
    const payload = construirPayloadEdicion(datos, programadaPara!);
    try {
      const r = await actualizarPostZernio(fila.zernio_post_id!, payload);
      const c = cambiosDesdeRespuesta({ status: 'scheduled', ...r.post }, programadaPara, fila.resultados);
      fila = await actualizarFila(db, fila.id, c);
      return { dryRun: false, metodo: 'PUT', ruta: `/v1/posts/${fila.zernio_post_id}`, payload, problemas, fila };
    } catch (err) {
      const ec = errorDeZernio(err, 'el cambio');
      await actualizarFila(db, fila.id, { error: ec.message });
      throw ec;
    }
  }

  // Publicar ahora una programada, o volver a mandar una fallida/cancelada: se saca el post
  // viejo del calendario de Zernio y se crea uno nuevo.
  if (fila.zernio_post_id) {
    try {
      await borrarPostZernio(fila.zernio_post_id);
    } catch (err) {
      throw errorDeZernio(err, 'el cambio');
    }
    fila = await actualizarFila(db, fila.id, { zernio_post_id: null, estado: 'borrador', resultados: {} });
  }

  const payload = construirPayloadPost(datos, { modo, programadaPara, publicacionId: fila.id });
  if (modo === 'publicar') fila = await actualizarFila(db, fila.id, { estado: 'publicando' });
  try {
    const r = await crearPostZernio(payload, claveIdempotencia(fila.id, payload));
    const c = cambiosDesdeRespuesta(r.post, programadaPara);
    fila = await actualizarFila(db, fila.id, c);
    return { dryRun: false, metodo: 'POST', ruta: '/v1/posts', payload, problemas, fila };
  } catch (err) {
    const ec = errorDeZernio(err, 'la publicación');
    // Si Zernio no la aceptó, queda como borrador con el motivo para corregir y reintentar.
    await actualizarFila(db, fila.id, { estado: 'borrador', error: ec.message });
    throw ec;
  }
}

// ── Mover, cancelar, reintentar, borrar ──

/** Arrastrar en el calendario. Borrador: solo cambia la fecha. Programada: PUT en Zernio. */
export async function reprogramarPublicacion(db: SupabaseClient, id: string, programadaPara: string, opts: { dryRun?: boolean; ahora?: Date } = {}) {
  const fila = await leerFila(db, id);
  if (fila.estado === 'borrador') {
    if (opts.dryRun) return { dryRun: true, payload: null, fila };
    return { dryRun: false, payload: null, fila: await actualizarFila(db, id, { programada_para: programadaPara }) };
  }
  if (fila.estado !== 'programada' || !fila.zernio_post_id) throw new ErrorCrm('ocupado', 'Solo se pueden mover publicaciones programadas o borradores.');
  const p = problemaProgramacion(programadaPara, opts.ahora);
  if (p) throw new ErrorCrm('datos', p);
  const payload = payloadReprogramar(programadaPara);
  if (opts.dryRun) return { dryRun: true, payload, ruta: `/v1/posts/${fila.zernio_post_id}`, fila };
  try {
    const r = await actualizarPostZernio(fila.zernio_post_id, payload);
    const nueva = r.post?.scheduledFor ? new Date(r.post.scheduledFor).toISOString() : programadaPara;
    return { dryRun: false, payload, fila: await actualizarFila(db, id, { programada_para: nueva, error: null }) };
  } catch (err) {
    throw errorDeZernio(err, 'el cambio de fecha');
  }
}

/** Mover un post que vive solo en Zernio (creado fuera del panel). */
export async function reprogramarPostExterno(postId: string, programadaPara: string, opts: { dryRun?: boolean; ahora?: Date } = {}) {
  const p = problemaProgramacion(programadaPara, opts.ahora);
  if (p) throw new ErrorCrm('datos', p);
  const payload = payloadReprogramar(programadaPara);
  if (opts.dryRun) return { dryRun: true, payload, ruta: `/v1/posts/${postId}` };
  try {
    await actualizarPostZernio(postId, payload);
    return { dryRun: false, payload };
  } catch (err) {
    throw errorDeZernio(err, 'el cambio de fecha');
  }
}

/** Cancelar una programada: se borra de Zernio (no sale) y la fila queda "cancelada" para editarla o reprogramarla. */
export async function cancelarPublicacion(db: SupabaseClient, id: string, opts: { dryRun?: boolean } = {}) {
  const fila = await leerFila(db, id);
  if (fila.estado !== 'programada') throw new ErrorCrm('ocupado', 'Solo se pueden cancelar publicaciones programadas.');
  if (opts.dryRun) return { dryRun: true, ruta: fila.zernio_post_id ? `DELETE /v1/posts/${fila.zernio_post_id}` : null, fila };
  if (fila.zernio_post_id) {
    try {
      await borrarPostZernio(fila.zernio_post_id);
    } catch (err) {
      throw errorDeZernio(err, 'la cancelación');
    }
  }
  return { dryRun: false, fila: await actualizarFila(db, id, { estado: 'cancelada', zernio_post_id: null, error: null }) };
}

/** Reintentar una fallida o parcial: Zernio vuelve a publicar solo en las redes que fallaron. */
export async function reintentarPublicacion(db: SupabaseClient, id: string, opts: { dryRun?: boolean } = {}) {
  const fila = await leerFila(db, id);
  if (fila.estado !== 'fallida' && fila.estado !== 'parcial') throw new ErrorCrm('ocupado', 'Solo se reintentan publicaciones fallidas o parciales.');
  if (!fila.zernio_post_id) throw new ErrorCrm('datos', 'Esta publicación no llegó a Zernio: editala y programala de nuevo.');
  if (opts.dryRun) return { dryRun: true, ruta: `POST /v1/posts/${fila.zernio_post_id}/retry`, fila };
  try {
    const r = await reintentarPostZernio(fila.zernio_post_id);
    const c = cambiosDesdeRespuesta(r.post, fila.programada_para, fila.resultados);
    // Si Zernio no devolvió estado, queda "publicando" hasta que llegue el webhook.
    if (!estadoDesdeZernio(r.post?.status)) c.estado = 'publicando';
    return { dryRun: false, fila: await actualizarFila(db, id, c) };
  } catch (err) {
    throw errorDeZernio(err, 'el reintento');
  }
}

/** Borrar la fila (borradores, canceladas, fallidas). Una fallida se saca también de Zernio. */
export async function borrarPublicacion(db: SupabaseClient, id: string) {
  const fila = await leerFila(db, id);
  if (!['borrador', 'cancelada', 'fallida'].includes(fila.estado)) {
    throw new ErrorCrm('ocupado', fila.estado === 'programada' ? 'Primero cancelala.' : 'Las publicaciones que ya salieron quedan en el historial.');
  }
  if (fila.zernio_post_id) {
    try {
      await borrarPostZernio(fila.zernio_post_id);
    } catch (err) {
      throw errorDeZernio(err, 'el borrado');
    }
  }
  const { error } = await db.from('redes_publicaciones').delete().eq('id', id);
  if (error) throw new Error(error.message);
}

// ── Webhook ──

/** Estado de las publicaciones (post.*): actualiza la fila con el estado, los enlaces y los errores por red. */
export async function procesarEventoPublicacion(db: SupabaseClient, evento: Obj): Promise<'procesado' | 'ignorado' | 'duplicado'> {
  const { publicacionId, postId } = idsDelEvento(evento);
  if (!publicacionId && !postId) return 'ignorado';
  let consulta = db.from('redes_publicaciones').select('id, estado, resultados, zernio_post_id');
  consulta = publicacionId && /^[0-9a-f-]{36}$/i.test(publicacionId) ? consulta.eq('id', publicacionId) : consulta.eq('zernio_post_id', postId);
  const { data: fila, error } = await consulta.maybeSingle();
  if (error) throw new Error(error.message);
  if (!fila) return 'ignorado';
  // Un evento de un post viejo (reemplazado al editar o reintentar) no pisa al nuevo.
  if (postId && fila.zernio_post_id && fila.zernio_post_id !== postId) return 'ignorado';

  const cambio = cambioDesdeEvento(evento, { estado: fila.estado as EstadoPublicacion, resultados: (fila.resultados ?? {}) as FilaPublicacion['resultados'] });
  if (!cambio) return 'ignorado';
  const cols: Record<string, unknown> = { ...cambio };
  if (postId && !fila.zernio_post_id) cols.zernio_post_id = postId;
  const { error: e2 } = await db.from('redes_publicaciones').update(cols).eq('id', fila.id);
  if (e2) throw new Error(e2.message);
  return 'procesado';
}

