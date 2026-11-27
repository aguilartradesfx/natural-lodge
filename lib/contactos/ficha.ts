import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Actividad, CampoPersonalizado, Contacto, ContactoCanal, Equipo, Oportunidad, Pipeline, PipelineEtapa, ReservaOrbe, Tarea } from '@/lib/crm/tipos';
import { POR_PAGINA_HISTORIAL, filtroAntesDe, leerCursor, tiposDeFiltro, type FiltroHistorial } from './historial';
import { camposPersonalizados, opcionesContactos } from './lista';

// Todo lo que muestra la ficha de un contacto (/contactos/[id]) en una sola carga.

export type PersonaFicha = Pick<Equipo, 'id' | 'nombre' | 'email' | 'color' | 'activo'>;

export interface OportunidadFicha extends Oportunidad {
  etapa: Pick<PipelineEtapa, 'id' | 'nombre' | 'orden' | 'tipo' | 'color'> | null;
  pipeline: Pick<Pipeline, 'id' | 'nombre'> | null;
}

export interface PipelineFicha extends Pick<Pipeline, 'id' | 'nombre' | 'orden'> {
  etapas: Pick<PipelineEtapa, 'id' | 'nombre' | 'orden' | 'tipo' | 'color'>[];
}

export type ReservaFicha = Pick<
  ReservaOrbe,
  'id' | 'id_reserva_principal' | 'estado' | 'check_in' | 'check_out' | 'adultos' | 'ninos' | 'tipo_habitacion' | 'cantidad_habitaciones' | 'monto_total' | 'moneda' | 'tipo_canal_venta' | 'agente_origen' | 'fecha_creacion_reserva'
>;

export interface DatosFicha {
  contacto: Contacto;
  equipo: PersonaFicha[];
  campos: CampoPersonalizado[];
  canales: ContactoCanal[];
  oportunidades: OportunidadFicha[];
  pipelines: PipelineFicha[];
  reservas: ReservaFicha[];
  tareas: Tarea[];
  actividades: Actividad[];
  hayMasActividades: boolean;
  totalActividades: number;
  etiquetasSugeridas: string[];
  /** Cuándo se armó la ficha (ms): la hora para "vencida" y "en pausa" al hidratar. */
  generado: number;
}

function fallar(que: string, error: { message: string }): never {
  throw new Error(`No se pudo leer ${que} (${error.message})`);
}

export async function cargarFicha(db: SupabaseClient, id: string): Promise<DatosFicha | null> {
  const { data: contacto, error } = await db.from('contactos').select('*').eq('id', id).maybeSingle();
  if (error) fallar('el contacto', error);
  if (!contacto) return null;

  const [equipo, campos, canales, oportunidades, pipelines, etapas, reservas, tareas, historial, opciones] = await Promise.all([
    db.from('equipo').select('id, nombre, email, color, activo').order('nombre'),
    camposPersonalizados(db),
    db.from('contacto_canales').select('*').eq('contacto_id', id).order('updated_at', { ascending: false }),
    db.from('oportunidades').select('*').eq('contacto_id', id).order('created_at', { ascending: false }),
    db.from('pipelines').select('id, nombre, orden').eq('activo', true).order('orden'),
    db.from('pipeline_etapas').select('id, pipeline_id, nombre, orden, tipo, color').order('orden'),
    db
      .from('reservas_orbe')
      .select('id, id_reserva_principal, estado, check_in, check_out, adultos, ninos, tipo_habitacion, cantidad_habitaciones, monto_total, moneda, tipo_canal_venta, agente_origen, fecha_creacion_reserva')
      .eq('contacto_id', id)
      .order('check_in', { ascending: false, nullsFirst: false }),
    db.from('tareas').select('*').eq('contacto_id', id).order('hecha').order('vence_at', { ascending: true, nullsFirst: false }),
    listarActividades(db, id, { filtro: 'todo' }),
    opcionesContactos(db).catch(() => ({ etiquetas: [], origenes: [] })),
  ]);
  if (equipo.error) fallar('el equipo', equipo.error);
  if (canales.error) fallar('los canales', canales.error);
  if (oportunidades.error) fallar('las oportunidades', oportunidades.error);
  if (pipelines.error) fallar('los pipelines', pipelines.error);
  if (etapas.error) fallar('las etapas', etapas.error);
  if (reservas.error) fallar('las reservas', reservas.error);
  if (tareas.error) fallar('las tareas', tareas.error);

  const todasEtapas = (etapas.data ?? []) as (PipelineEtapa & { pipeline_id: string })[];
  const todosPipelines = (pipelines.data ?? []) as Pick<Pipeline, 'id' | 'nombre' | 'orden'>[];
  const pipelinePorId = new Map(todosPipelines.map((p) => [p.id, p]));
  const etapaPorId = new Map(todasEtapas.map((e) => [e.id, e]));

  return {
    contacto: contacto as Contacto,
    equipo: (equipo.data ?? []) as PersonaFicha[],
    campos,
    canales: (canales.data ?? []) as ContactoCanal[],
    oportunidades: ((oportunidades.data ?? []) as Oportunidad[]).map((o) => {
      const e = etapaPorId.get(o.etapa_id);
      const p = pipelinePorId.get(o.pipeline_id);
      return {
        ...o,
        valor: o.valor === null ? null : Number(o.valor),
        etapa: e ? { id: e.id, nombre: e.nombre, orden: e.orden, tipo: e.tipo, color: e.color } : null,
        pipeline: p ? { id: p.id, nombre: p.nombre } : null,
      };
    }),
    pipelines: todosPipelines.map((p) => ({
      ...p,
      etapas: todasEtapas.filter((e) => e.pipeline_id === p.id).map((e) => ({ id: e.id, nombre: e.nombre, orden: e.orden, tipo: e.tipo, color: e.color })),
    })),
    reservas: ((reservas.data ?? []) as ReservaFicha[]).map((r) => ({ ...r, monto_total: r.monto_total === null ? null : Number(r.monto_total) })),
    tareas: (tareas.data ?? []) as Tarea[],
    actividades: historial.actividades,
    hayMasActividades: historial.hayMas,
    totalActividades: historial.total ?? historial.actividades.length,
    etiquetasSugeridas: opciones.etiquetas.map((e) => e.etiqueta).slice(0, 200),
    generado: Math.floor(Date.now() / 60_000) * 60_000,
  };
}

/** Una página del historial, de lo más nuevo a lo más viejo. `antes` = cursor (fecha|id). */
export async function listarActividades(
  db: SupabaseClient,
  contactoId: string,
  o: { filtro: FiltroHistorial; antes?: string | null; limite?: number },
): Promise<{ actividades: Actividad[]; hayMas: boolean; total: number | null }> {
  const limite = Math.min(Math.max(o.limite ?? POR_PAGINA_HISTORIAL, 1), 100);
  const cursor = leerCursor(o.antes);
  let q = db
    .from('actividades')
    .select('*', cursor ? undefined : { count: 'exact' })
    .eq('contacto_id', contactoId)
    .order('ocurrio_at', { ascending: false })
    .order('id', { ascending: false });
  const tipos = tiposDeFiltro(o.filtro);
  if (tipos) q = q.in('tipo', tipos);
  if (cursor) q = q.or(filtroAntesDe(cursor));
  const { data, error, count } = await q.limit(limite + 1);
  if (error) fallar('el historial', error);
  const filas = (data ?? []) as Actividad[];
  return { actividades: filas.slice(0, limite), hayMas: filas.length > limite, total: cursor ? null : (count ?? null) };
}
