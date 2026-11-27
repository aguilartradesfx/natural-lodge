import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { ErrorCrm, registrarActividad } from '@/lib/crm/contactos';
import type { EstadoOportunidad } from '@/lib/crm/tipos';
import { estadoDeEtapa, ordenEntre, planMovimiento, textoCambioEtapa, normalizarBusqueda } from './reglas';
import type {
  AjustesPipeline,
  ContactoTarjeta,
  DatosOportunidad,
  EtapaTablero,
  PersonaEquipo,
  PipelineTablero,
  TarjetaOportunidad,
} from './tipos';
import type { DatosMovimiento } from './validar';

// Lectura y escritura del tablero de oportunidades. Lo usan la página /pipeline y las
// rutas de /api/pipeline. Supabase-js no lanza: cada { error } se revisa acá.

const ETIQUETAS_EN_TARJETA = 3;

const SELECT_TARJETA =
  'id, pipeline_id, etapa_id, nombre, valor, moneda, estado, responsable_id, cierre_estimado, motivo_perdida, notas, orden, etapa_cambiada_at, created_at, contacto:contactos(id, nombre, apellidos, empresa, email, telefono, tipo, etiquetas)';

interface FilaTarjeta {
  id: string;
  pipeline_id: string;
  etapa_id: string;
  nombre: string;
  valor: number | string | null;
  moneda: string | null;
  estado: EstadoOportunidad;
  responsable_id: string | null;
  cierre_estimado: string | null;
  motivo_perdida: string | null;
  notas: string | null;
  orden: number | string;
  etapa_cambiada_at: string;
  created_at: string;
  contacto: (ContactoTarjeta & { etiquetas: string[] | null }) | (ContactoTarjeta & { etiquetas: string[] | null })[] | null;
}

function aTarjeta(f: FilaTarjeta): TarjetaOportunidad {
  const c = Array.isArray(f.contacto) ? (f.contacto[0] ?? null) : f.contacto;
  const etiquetas = c?.etiquetas ?? [];
  return {
    id: f.id,
    pipeline_id: f.pipeline_id,
    etapa_id: f.etapa_id,
    nombre: f.nombre,
    valor: f.valor === null || f.valor === undefined ? null : Number(f.valor),
    moneda: f.moneda || 'USD',
    estado: f.estado,
    responsable_id: f.responsable_id,
    cierre_estimado: f.cierre_estimado,
    motivo_perdida: f.motivo_perdida,
    notas: f.notas,
    orden: Number(f.orden),
    etapa_cambiada_at: f.etapa_cambiada_at,
    created_at: f.created_at,
    contacto: c
      ? { id: c.id, nombre: c.nombre, apellidos: c.apellidos, empresa: c.empresa, email: c.email, telefono: c.telefono, tipo: c.tipo }
      : null,
    etiquetas: etiquetas.slice(0, ETIQUETAS_EN_TARJETA),
    totalEtiquetas: etiquetas.length,
  };
}

/** Los errores de llave foránea de Postgres, en palabras del panel. */
function errorEscritura(accion: string, error: { message: string; code?: string }): Error {
  if (error.code === '23503') return new ErrorCrm('datos', 'El contacto, la etapa o el responsable ya no existe. Recargá la página.');
  return new Error(`No se pudo ${accion} (${error.message})`);
}

// ── Lectura ──────────────────────────────────────────────────────

export async function leerPipelines(db: SupabaseClient): Promise<PipelineTablero[]> {
  const [p, e] = await Promise.all([
    db.from('pipelines').select('id, nombre, descripcion, orden').eq('activo', true).order('orden').order('created_at'),
    db.from('pipeline_etapas').select('id, pipeline_id, nombre, orden, color, tipo').order('orden'),
  ]);
  if (p.error) throw new Error(`No se pudieron leer los pipelines (${p.error.message})`);
  if (e.error) throw new Error(`No se pudieron leer las etapas (${e.error.message})`);
  const etapas = (e.data ?? []) as (EtapaTablero & { pipeline_id: string })[];
  return (p.data ?? []).map((x) => ({
    id: x.id as string,
    nombre: x.nombre as string,
    descripcion: (x.descripcion as string | null) ?? null,
    etapas: etapas
      .filter((et) => et.pipeline_id === x.id)
      .map(({ id, nombre, orden, color, tipo }) => ({ id, nombre, orden, color, tipo })),
  }));
}

async function etapasDe(db: SupabaseClient, pipelineId: string): Promise<EtapaTablero[]> {
  const { data, error } = await db.from('pipeline_etapas').select('id, nombre, orden, color, tipo').eq('pipeline_id', pipelineId).order('orden');
  if (error) throw new Error(`No se pudieron leer las etapas (${error.message})`);
  return (data ?? []) as EtapaTablero[];
}

/** Todas las oportunidades de un pipeline (en páginas de 1.000, el tope de PostgREST). */
export async function leerTarjetas(db: SupabaseClient, pipelineId: string): Promise<TarjetaOportunidad[]> {
  const todas: TarjetaOportunidad[] = [];
  for (let desde = 0; ; desde += 1000) {
    const { data, error } = await db
      .from('oportunidades')
      .select(SELECT_TARJETA)
      .eq('pipeline_id', pipelineId)
      .order('orden')
      .order('id')
      .range(desde, desde + 999);
    if (error) throw new Error(`No se pudieron leer las oportunidades (${error.message})`);
    todas.push(...((data ?? []) as unknown as FilaTarjeta[]).map(aTarjeta));
    if (!data || data.length < 1000) break;
  }
  return todas;
}

async function leerTarjeta(db: SupabaseClient, id: string): Promise<TarjetaOportunidad> {
  const { data, error } = await db.from('oportunidades').select(SELECT_TARJETA).eq('id', id).maybeSingle();
  if (error) throw new Error(`No se pudo leer la oportunidad (${error.message})`);
  if (!data) throw new ErrorCrm('no_encontrado', 'La oportunidad ya no existe.');
  return aTarjeta(data as unknown as FilaTarjeta);
}

export async function leerEquipo(db: SupabaseClient): Promise<PersonaEquipo[]> {
  const { data, error } = await db.from('equipo').select('id, nombre, email, color').eq('activo', true).order('nombre');
  if (error) throw new Error(`No se pudo leer el equipo (${error.message})`);
  return (data ?? []) as PersonaEquipo[];
}

/** Contactos para el buscador de las hojas (oportunidad y tarea). */
export async function buscarContactos(db: SupabaseClient, q: string): Promise<ContactoTarjeta[]> {
  const palabras = normalizarBusqueda(q.replace(/[,()*%\\:"'.]/g, ' ')).split(/\s+/).filter(Boolean);
  if (!palabras.length) return [];
  // La palabra más larga va a la base; el resto se filtra acá (la búsqueda es por
  // columna, y "Ana Mora" no está entera en ninguna).
  const clave = [...palabras].sort((a, b) => b.length - a.length)[0];
  const digitos = clave.replace(/\D/g, '');
  const condiciones = ['nombre', 'apellidos', 'empresa', 'email'].map((c) => `${c}.ilike.%${clave}%`);
  if (digitos.length >= 4) condiciones.push(`telefono.ilike.%${digitos}%`);
  const { data, error } = await db
    .from('contactos')
    .select('id, nombre, apellidos, empresa, email, telefono, tipo')
    .or(condiciones.join(','))
    .order('ultimo_contacto_at', { ascending: false, nullsFirst: false })
    .limit(40);
  if (error) throw new Error(`No se pudieron buscar contactos (${error.message})`);
  return ((data ?? []) as ContactoTarjeta[])
    .filter((c) => {
      const texto = normalizarBusqueda([c.nombre, c.apellidos, c.empresa, c.email, c.telefono].filter(Boolean).join(' '));
      return palabras.every((p) => texto.includes(p) || (/\d{4,}/.test(p) && (c.telefono ?? '').includes(p.replace(/\D/g, ''))));
    })
    .slice(0, 8);
}

// ── Escritura ────────────────────────────────────────────────────

/** El `orden` más chico de una etapa (sin contar una oportunidad), o null si está vacía. */
async function minimoDeEtapa(db: SupabaseClient, etapaId: string, sinId?: string): Promise<number | null> {
  let q = db.from('oportunidades').select('orden').eq('etapa_id', etapaId);
  if (sinId) q = q.neq('id', sinId);
  const { data, error } = await q.order('orden', { ascending: true }).limit(1);
  if (error) throw new Error(`No se pudo leer la etapa (${error.message})`);
  return data?.[0] ? Number(data[0].orden) : null;
}

async function nombrePipeline(db: SupabaseClient, id: string): Promise<string> {
  const { data } = await db.from('pipelines').select('nombre').eq('id', id).maybeSingle();
  return (data?.nombre as string | undefined) ?? 'Pipeline';
}

/** Deja el cambio de etapa en el historial del contacto. Si falla, no deshace el movimiento. */
async function anotarCambio(
  db: SupabaseClient,
  o: { contactoId: string | null; oportunidadId: string; pipelineId: string; de: EtapaTablero | null; a: EtapaTablero; motivo: string | null; autor: string; nombre: string },
): Promise<void> {
  if (!o.contactoId) return;
  try {
    const pipeline = await nombrePipeline(db, o.pipelineId);
    await registrarActividad(db, {
      contacto_id: o.contactoId,
      tipo: 'cambio_etapa',
      contenido: textoCambioEtapa(pipeline, o.de?.nombre ?? null, o.a.nombre, o.motivo),
      autor: o.autor,
      datos: {
        oportunidad_id: o.oportunidadId,
        oportunidad: o.nombre,
        pipeline_id: o.pipelineId,
        pipeline,
        de: o.de ? { id: o.de.id, nombre: o.de.nombre } : null,
        a: { id: o.a.id, nombre: o.a.nombre, tipo: o.a.tipo },
        estado: estadoDeEtapa(o.a.tipo),
        ...(o.motivo ? { motivo_perdida: o.motivo } : {}),
      },
    });
  } catch (e) {
    console.error('pipeline: no se pudo anotar el cambio de etapa', e);
  }
}

export async function crearOportunidad(db: SupabaseClient, d: DatosOportunidad, autor: string): Promise<TarjetaOportunidad> {
  const { data: etapa, error: e1 } = await db.from('pipeline_etapas').select('id, pipeline_id, nombre, orden, color, tipo').eq('id', d.etapa_id).maybeSingle();
  if (e1) throw new Error(`No se pudo leer la etapa (${e1.message})`);
  if (!etapa) throw new ErrorCrm('datos', 'La etapa ya no existe. Recargá la página.');
  const minimo = await minimoDeEtapa(db, etapa.id as string);
  const { data, error } = await db
    .from('oportunidades')
    .insert({
      pipeline_id: etapa.pipeline_id,
      etapa_id: etapa.id,
      contacto_id: d.contacto_id,
      nombre: d.nombre,
      valor: d.valor,
      moneda: d.moneda || 'USD',
      estado: estadoDeEtapa(etapa.tipo as EtapaTablero['tipo']),
      responsable_id: d.responsable_id,
      cierre_estimado: d.cierre_estimado,
      notas: d.notas,
      motivo_perdida: etapa.tipo === 'perdida' ? (d.motivo_perdida ?? null) : null,
      fuente: 'panel',
      orden: ordenEntre(null, null, minimo),
    })
    .select('id')
    .single();
  if (error) throw errorEscritura('crear la oportunidad', error);
  await anotarCambio(db, {
    contactoId: d.contacto_id,
    oportunidadId: data.id as string,
    pipelineId: etapa.pipeline_id as string,
    de: null,
    a: etapa as EtapaTablero,
    motivo: null,
    autor,
    nombre: d.nombre,
  });
  return leerTarjeta(db, data.id as string);
}

interface OportunidadActual {
  id: string;
  pipeline_id: string;
  etapa_id: string;
  estado: EstadoOportunidad;
  motivo_perdida: string | null;
  contacto_id: string | null;
  nombre: string;
}

async function oportunidadActual(db: SupabaseClient, id: string): Promise<OportunidadActual> {
  const { data, error } = await db
    .from('oportunidades')
    .select('id, pipeline_id, etapa_id, estado, motivo_perdida, contacto_id, nombre')
    .eq('id', id)
    .maybeSingle();
  if (error) throw new Error(`No se pudo leer la oportunidad (${error.message})`);
  if (!data) throw new ErrorCrm('no_encontrado', 'La oportunidad ya no existe.');
  return data as OportunidadActual;
}

/**
 * Mueve una oportunidad a una etapa (o la reordena en la suya). La posición sale de
 * sus vecinas en la columna de destino; sin vecinas va arriba de todo.
 */
export async function moverOportunidad(db: SupabaseClient, id: string, mov: DatosMovimiento, autor: string): Promise<TarjetaOportunidad> {
  const op = await oportunidadActual(db, id);
  const etapas = await etapasDe(db, op.pipeline_id);
  const destino = etapas.find((e) => e.id === mov.etapa_id);
  if (!destino) throw new ErrorCrm('datos', 'Esa etapa no es de este pipeline. Recargá la página.');

  let anterior: number | null = null;
  let siguiente: number | null = null;
  const vecinas = [mov.anterior_id, mov.siguiente_id].filter((x): x is string => Boolean(x) && x !== id);
  if (vecinas.length) {
    const { data, error } = await db.from('oportunidades').select('id, orden, etapa_id').in('id', vecinas);
    if (error) throw new Error(`No se pudo leer la columna (${error.message})`);
    for (const v of data ?? []) {
      if (v.etapa_id !== destino.id) continue; // la columna cambió mientras tanto: se ignora esa vecina
      if (v.id === mov.anterior_id) anterior = Number(v.orden);
      if (v.id === mov.siguiente_id) siguiente = Number(v.orden);
    }
    if (anterior !== null && siguiente !== null && anterior > siguiente) [anterior, siguiente] = [siguiente, anterior];
  }
  const minimo = anterior === null && siguiente === null ? await minimoDeEtapa(db, destino.id, id) : null;
  const { cambios, cambioEtapa } = planMovimiento(op, destino, ordenEntre(anterior, siguiente, minimo), { motivoPerdida: mov.motivo_perdida });

  const { error } = await db.from('oportunidades').update(cambios).eq('id', id);
  if (error) throw errorEscritura('mover la oportunidad', error);
  if (cambioEtapa) {
    await anotarCambio(db, {
      contactoId: op.contacto_id,
      oportunidadId: id,
      pipelineId: op.pipeline_id,
      de: etapas.find((e) => e.id === op.etapa_id) ?? null,
      a: destino,
      motivo: cambios.motivo_perdida ?? null,
      autor,
      nombre: op.nombre,
    });
  }
  return leerTarjeta(db, id);
}

/** Edita la oportunidad. Si cambia la etapa, se aplica lo mismo que al moverla (va arriba de la columna). */
export async function actualizarOportunidad(
  db: SupabaseClient,
  id: string,
  d: Partial<DatosOportunidad>,
  autor: string,
): Promise<TarjetaOportunidad> {
  const op = await oportunidadActual(db, id);
  const { etapa_id, motivo_perdida, ...resto } = d;
  const cambios: Record<string, unknown> = { ...resto };
  let movimiento: { de: EtapaTablero | null; a: EtapaTablero; motivo: string | null } | null = null;

  if (etapa_id && etapa_id !== op.etapa_id) {
    const etapas = await etapasDe(db, op.pipeline_id);
    const destino = etapas.find((e) => e.id === etapa_id);
    if (!destino) throw new ErrorCrm('datos', 'Esa etapa no es de este pipeline. Recargá la página.');
    const minimo = await minimoDeEtapa(db, destino.id, id);
    const plan = planMovimiento(op, destino, ordenEntre(null, null, minimo), { motivoPerdida: motivo_perdida });
    Object.assign(cambios, plan.cambios);
    movimiento = { de: etapas.find((e) => e.id === op.etapa_id) ?? null, a: destino, motivo: plan.cambios.motivo_perdida ?? null };
  } else if (motivo_perdida !== undefined && op.estado === 'perdida') {
    cambios.motivo_perdida = motivo_perdida;
  }

  if (Object.keys(cambios).length) {
    const { error } = await db.from('oportunidades').update(cambios).eq('id', id);
    if (error) throw errorEscritura('guardar la oportunidad', error);
  }
  if (movimiento) {
    await anotarCambio(db, {
      contactoId: (d.contacto_id !== undefined ? d.contacto_id : op.contacto_id) ?? null,
      oportunidadId: id,
      pipelineId: op.pipeline_id,
      ...movimiento,
      autor,
      nombre: d.nombre ?? op.nombre,
    });
  }
  return leerTarjeta(db, id);
}

export async function borrarOportunidad(db: SupabaseClient, id: string): Promise<void> {
  const { data, error } = await db.from('oportunidades').delete().eq('id', id).select('id');
  if (error) throw new Error(`No se pudo borrar la oportunidad (${error.message})`);
  if (!data?.length) throw new ErrorCrm('no_encontrado', 'La oportunidad ya no existe.');
}

/** Renombra el pipeline y guarda sus etapas (en el orden recibido). Borra solo etapas vacías. */
export async function guardarAjustes(db: SupabaseClient, pipelineId: string, a: AjustesPipeline): Promise<void> {
  const { data: p, error: e0 } = await db.from('pipelines').select('id').eq('id', pipelineId).maybeSingle();
  if (e0) throw new Error(`No se pudo leer el pipeline (${e0.message})`);
  if (!p) throw new ErrorCrm('no_encontrado', 'El pipeline ya no existe.');

  const actuales = await etapasDe(db, pipelineId);
  const porId = new Map(actuales.map((e) => [e.id, e]));
  for (const e of a.etapas) {
    if (e.id && !porId.has(e.id)) throw new ErrorCrm('datos', `La etapa «${e.nombre}» ya no existe. Recargá la página.`);
  }
  for (const id of a.borrar) {
    const etapa = porId.get(id);
    if (!etapa) continue; // ya no estaba
    const { count, error } = await db.from('oportunidades').select('id', { count: 'exact', head: true }).eq('etapa_id', id);
    if (error) throw new Error(`No se pudo revisar la etapa (${error.message})`);
    if (count) {
      throw new ErrorCrm(
        'ocupado',
        `La etapa «${etapa.nombre}» tiene ${count} ${count === 1 ? 'oportunidad' : 'oportunidades'}. Movelas a otra etapa antes de borrarla.`,
      );
    }
  }
  // Toda etapa que no viene en la lista tiene que venir en `borrar`: así un pedido
  // viejo no deja etapas huérfanas por accidente.
  const faltan = actuales.filter((e) => !a.etapas.some((x) => x.id === e.id) && !a.borrar.includes(e.id));
  if (faltan.length) throw new ErrorCrm('datos', 'Las etapas cambiaron mientras editabas. Recargá la página y probá de nuevo.');

  const borrar = a.borrar.filter((id) => porId.has(id));
  if (borrar.length) {
    const { error } = await db.from('pipeline_etapas').delete().in('id', borrar);
    if (error) throw errorEscritura('borrar la etapa', error);
  }

  const { error: e1 } = await db.from('pipelines').update({ nombre: a.nombre }).eq('id', pipelineId);
  if (e1) throw new Error(`No se pudo renombrar el pipeline (${e1.message})`);

  for (const [orden, e] of a.etapas.entries()) {
    if (e.id) {
      const antes = porId.get(e.id)!;
      if (antes.nombre !== e.nombre || antes.color !== e.color || antes.tipo !== e.tipo || antes.orden !== orden) {
        const { error } = await db.from('pipeline_etapas').update({ nombre: e.nombre, color: e.color, tipo: e.tipo, orden }).eq('id', e.id);
        if (error) throw new Error(`No se pudo guardar la etapa «${e.nombre}» (${error.message})`);
      }
      // El estado de las oportunidades sigue al tipo de su etapa.
      if (antes.tipo !== e.tipo) {
        const { error } = await db.from('oportunidades').update({ estado: estadoDeEtapa(e.tipo) }).eq('etapa_id', e.id);
        if (error) throw new Error(`No se pudo actualizar el estado de las oportunidades de «${e.nombre}» (${error.message})`);
      }
    } else {
      const { error } = await db.from('pipeline_etapas').insert({ pipeline_id: pipelineId, nombre: e.nombre, color: e.color, tipo: e.tipo, orden });
      if (error) throw new Error(`No se pudo crear la etapa «${e.nombre}» (${error.message})`);
    }
  }
}
