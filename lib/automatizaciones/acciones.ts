import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { ErrorCrm, registrarActividad } from '@/lib/crm/contactos';
import type { Oportunidad, PipelineEtapa } from '@/lib/crm/tipos';
import type { PlantillaCorreo } from './armado';

// Acciones sueltas que usan las automatizaciones: leer una plantilla, mover una oportunidad
// de etapa y crear una tarea. Cada una revisa el { error } de Supabase (no lanza solo).

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** La plantilla de correo por id o por nombre (las semillas guardan el nombre). */
export async function cargarPlantillaCorreo(db: SupabaseClient, ref: string): Promise<PlantillaCorreo | null> {
  const columnas = 'id, nombre, asunto, cuerpo, categoria, idioma';
  if (UUID.test(ref)) {
    const { data, error } = await db.from('plantillas').select(columnas).eq('id', ref).maybeSingle();
    if (error) throw new Error(`No se pudo leer la plantilla (${error.message})`);
    if (data) return data as PlantillaCorreo;
  }
  const { data, error } = await db.from('plantillas').select(columnas).eq('canal', 'correo').eq('nombre', ref).limit(1);
  if (error) throw new Error(`No se pudo leer la plantilla (${error.message})`);
  return (data?.[0] as PlantillaCorreo | undefined) ?? null;
}

const sinTildes = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase();

/**
 * Mueve la oportunidad del contacto (la indicada o la abierta más reciente) a la etapa con ese
 * nombre dentro de su pipeline. Devuelve el nombre de la etapa, o null si no tiene oportunidad.
 */
export async function moverOportunidad(
  db: SupabaseClient,
  o: { contactoId: string; oportunidadId?: string | null; etapa: string; autor: string },
): Promise<string | null> {
  let op: Oportunidad | null = null;
  if (o.oportunidadId) {
    const { data, error } = await db.from('oportunidades').select('*').eq('id', o.oportunidadId).maybeSingle();
    if (error) throw new Error(`No se pudo leer la oportunidad (${error.message})`);
    op = (data as Oportunidad | null) ?? null;
  }
  if (!op) {
    const { data, error } = await db
      .from('oportunidades')
      .select('*')
      .eq('contacto_id', o.contactoId)
      .eq('estado', 'abierta')
      .order('updated_at', { ascending: false })
      .limit(1);
    if (error) throw new Error(`No se pudo buscar la oportunidad (${error.message})`);
    op = (data?.[0] as Oportunidad | undefined) ?? null;
  }
  if (!op) return null;

  const { data: etapas, error: errEtapas } = await db.from('pipeline_etapas').select('*').eq('pipeline_id', op.pipeline_id);
  if (errEtapas) throw new Error(`No se pudieron leer las etapas (${errEtapas.message})`);
  const lista = (etapas ?? []) as PipelineEtapa[];
  const destino = lista.find((e) => sinTildes(e.nombre) === sinTildes(o.etapa));
  if (!destino) throw new ErrorCrm('datos', `El pipeline no tiene la etapa «${o.etapa}».`);
  if (op.etapa_id === destino.id) return destino.nombre;
  const anterior = lista.find((e) => e.id === op!.etapa_id)?.nombre ?? null;

  const { error } = await db
    .from('oportunidades')
    .update({
      etapa_id: destino.id,
      etapa_cambiada_at: new Date().toISOString(),
      estado: destino.tipo === 'ganada' ? 'ganada' : destino.tipo === 'perdida' ? 'perdida' : 'abierta',
    })
    .eq('id', op.id);
  if (error) throw new Error(`No se pudo mover la oportunidad (${error.message})`);

  await registrarActividad(db, {
    contacto_id: o.contactoId,
    tipo: 'cambio_etapa',
    contenido: `«${op.nombre}» pasó a «${destino.nombre}»`,
    autor: o.autor,
    datos: { oportunidad_id: op.id, de: anterior, a: destino.nombre },
  });
  return destino.nombre;
}

/** Crea una tarea. Con `externoId` no la repite (columna única). Devuelve el id o null si ya existía. */
export async function crearTarea(
  db: SupabaseClient,
  t: { contactoId: string | null; titulo: string; notas?: string | null; prioridad?: 'baja' | 'normal' | 'alta'; venceAt?: string | null; externoId?: string | null; oportunidadId?: string | null },
): Promise<string | null> {
  const { data, error } = await db
    .from('tareas')
    .insert({
      contacto_id: t.contactoId,
      oportunidad_id: t.oportunidadId ?? null,
      titulo: t.titulo,
      notas: t.notas ?? null,
      prioridad: t.prioridad ?? 'normal',
      vence_at: t.venceAt ?? null,
      creada_por: 'automatizacion',
      externo_id: t.externoId ?? null,
    })
    .select('id')
    .single();
  if (error) {
    if (error.code === '23505') return null;
    throw new Error(`No se pudo crear la tarea (${error.message})`);
  }
  return (data as { id: string }).id;
}
