import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Contacto } from '@/lib/crm/tipos';
import { construirFiltroHuesped, todayCostaRica } from '@/lib/reservas';
import { TIPOS_CONVERSACION, type FilaMensaje } from './rafaga';
import type { DatosContexto, ReservaContexto, CanalBot } from './contexto';
import type { Idioma } from './idioma';
import type { MensajeEquipo } from './historial';

// Lecturas del CRM que necesita el asistente. Ninguna escribe. Las que arman contexto
// nunca lanzan: si algo falla el bot contesta igual, con menos contexto.

/** Días de historial que el bot lee como conversación. */
export const DIAS_HISTORIAL = 30;

/** Mensajes recientes del contacto (todos los canales de chat), del más nuevo al más viejo. */
export async function leerMensajesRecientes(db: SupabaseClient, contactoId: string, limite = 60): Promise<FilaMensaje[]> {
  const desde = new Date(Date.now() - DIAS_HISTORIAL * 86_400_000).toISOString();
  const { data, error } = await db
    .from('actividades')
    .select('id, tipo, direccion, contenido, datos, autor, ocurrio_at, created_at')
    .eq('contacto_id', contactoId)
    .in('tipo', [...TIPOS_CONVERSACION])
    .gte('ocurrio_at', desde)
    .order('ocurrio_at', { ascending: false })
    .limit(limite);
  if (error) throw new Error(`No se pudieron leer los mensajes (${error.message})`);
  return (data ?? []) as FilaMensaje[];
}

/** Estados de Orbe que son una reserva viva: "Book" (nueva), "Commit" (confirmada), "Modify". */
export const ESTADOS_RESERVA_ACTIVA = ['Book', 'Commit', 'Modify'];

interface FilaReserva {
  id_reserva_principal: string;
  check_in: string | null;
  check_out: string | null;
  tipo_habitacion: string | null;
  adultos: number | null;
  ninos: number | null;
  estado: string | null;
}

function aContexto(r: FilaReserva, ahora: number): ReservaContexto {
  const entra = Date.parse(r.check_in ?? '');
  const sale = Date.parse(r.check_out ?? '');
  return {
    id: r.id_reserva_principal,
    check_in: r.check_in,
    check_out: r.check_out,
    habitacion: r.tipo_habitacion,
    adultos: r.adultos,
    ninos: r.ninos,
    estado: r.estado,
    momento: Number.isFinite(entra) && Number.isFinite(sale) && entra <= ahora && ahora <= sale ? 'en_casa' : 'proxima',
  };
}

/**
 * Reserva activa del contacto: primero por el enlace del CRM (reservas_orbe.contacto_id),
 * después por teléfono o correo como antes.
 *
 * Antes solo contaba el estado "Commit". Pero Orbe manda las reservas nuevas como "Book" y
 * muchas se quedan así: al 11 de noviembre había 49 reservas por venir y solo 8 en
 * "Commit". Por eso en tres meses de registros ni una conversación tuvo reserva activa y el
 * agente de Soporte no contestó nunca.
 */
export async function buscarReservaActiva(
  db: SupabaseClient,
  c: Pick<Contacto, 'id' | 'telefono' | 'email'>,
  ahora = Date.now(),
): Promise<ReservaContexto | null> {
  try {
    const hoy = `${todayCostaRica()}T00:00:00-06:00`;
    const columnas = 'id_reserva_principal, check_in, check_out, tipo_habitacion, adultos, ninos, estado';
    const { data } = await db
      .from('reservas_orbe')
      .select(columnas)
      .eq('contacto_id', c.id)
      .in('estado', ESTADOS_RESERVA_ACTIVA)
      .gte('check_out', hoy)
      .order('check_in', { ascending: true })
      .limit(1);
    if (data?.[0]) return aContexto(data[0] as FilaReserva, ahora);

    const filtro = construirFiltroHuesped(c.telefono ?? '', (c.email ?? '').toLowerCase());
    if (!filtro) return null;
    const { data: otra } = await db
      .from('reservas_orbe')
      .select(columnas)
      .in('estado', ESTADOS_RESERVA_ACTIVA)
      .gte('check_out', hoy)
      .or(filtro)
      .order('check_in', { ascending: true })
      .limit(1);
    return otra?.[0] ? aContexto(otra[0] as FilaReserva, ahora) : null;
  } catch (e) {
    console.error('bot: no se pudo buscar la reserva', e);
    return null;
  }
}

async function estadiasAnteriores(db: SupabaseClient, contactoId: string): Promise<{ n: number; ultima: string | null }> {
  const { data } = await db
    .from('reservas_orbe')
    .select('check_out')
    .eq('contacto_id', contactoId)
    .in('estado', ESTADOS_RESERVA_ACTIVA)
    .lt('check_out', new Date().toISOString())
    .order('check_out', { ascending: false })
    .limit(20);
  const filas = (data ?? []) as { check_out: string | null }[];
  return { n: filas.length, ultima: filas[0]?.check_out ?? null };
}

async function oportunidadAbierta(db: SupabaseClient, contactoId: string): Promise<DatosContexto['oportunidad']> {
  const { data } = await db
    .from('oportunidades')
    .select('nombre, pipelines(nombre), pipeline_etapas(nombre)')
    .eq('contacto_id', contactoId)
    .eq('estado', 'abierta')
    .order('updated_at', { ascending: false })
    .limit(1);
  const o = data?.[0] as { nombre: string; pipelines: { nombre: string } | null; pipeline_etapas: { nombre: string } | null } | undefined;
  if (!o) return null;
  return { nombre: o.nombre, pipeline: o.pipelines?.nombre ?? 'pipeline', etapa: o.pipeline_etapas?.nombre ?? '—' };
}

async function notasDelEquipo(db: SupabaseClient, contactoId: string): Promise<string[]> {
  const { data } = await db
    .from('actividades')
    .select('contenido')
    .eq('contacto_id', contactoId)
    .eq('tipo', 'nota')
    .order('ocurrio_at', { ascending: false })
    .limit(3);
  return ((data ?? []) as { contenido: string | null }[])
    .map((n) => (n.contenido ?? '').replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .map((n) => (n.length > 220 ? `${n.slice(0, 220)}…` : n));
}

/** ¿Ya hay una tarea abierta que dejó el bot para que el equipo le conteste? */
export async function tareaDelBotAbierta(db: SupabaseClient, contactoId: string): Promise<string | null> {
  const { data } = await db
    .from('tareas')
    .select('id')
    .eq('contacto_id', contactoId)
    .eq('creada_por', 'bot')
    .eq('hecha', false)
    .limit(1);
  return (data?.[0] as { id: string } | undefined)?.id ?? null;
}

/** Todo lo que el contexto necesita, leído en paralelo. Nunca lanza. */
export async function cargarDatosContexto(
  db: SupabaseClient,
  c: Contacto,
  o: { canal: CanalBot; idioma: Idioma | null; primeraVez: boolean; delEquipo: MensajeEquipo[]; reserva: ReservaContexto | null; ahora?: Date },
): Promise<DatosContexto> {
  const base: DatosContexto = {
    ahora: o.ahora ?? new Date(),
    canal: o.canal,
    nombre: [c.nombre, c.apellidos].filter(Boolean).join(' ').trim() || null,
    tipo: c.tipo ?? null,
    empresa: c.empresa ?? null,
    pais: c.pais ?? null,
    etiquetas: c.etiquetas ?? [],
    idioma: o.idioma,
    primeraVez: o.primeraVez,
    reserva: o.reserva,
    estadiasAnteriores: 0,
    ultimaEstadia: null,
    oportunidad: null,
    notas: [],
    delEquipo: o.delEquipo,
    tareaPendiente: false,
  };
  const [estadias, oportunidad, notas, tarea] = await Promise.allSettled([
    estadiasAnteriores(db, c.id),
    oportunidadAbierta(db, c.id),
    notasDelEquipo(db, c.id),
    tareaDelBotAbierta(db, c.id),
  ]);
  if (estadias.status === 'fulfilled') {
    base.estadiasAnteriores = estadias.value.n;
    base.ultimaEstadia = estadias.value.ultima;
  }
  if (oportunidad.status === 'fulfilled') base.oportunidad = oportunidad.value;
  if (notas.status === 'fulfilled') base.notas = notas.value;
  if (tarea.status === 'fulfilled') base.tareaPendiente = !!tarea.value;
  return base;
}

/** El prompt vivo de un agente (ya trae las reglas aprendidas que se aplicaron). */
export async function leerPrompt(db: SupabaseClient, agentKey: string): Promise<string | null> {
  const { data } = await db.from('nlcn_agent_prompts').select('system_prompt').eq('agent_key', agentKey).maybeSingle();
  return (data?.system_prompt as string | undefined) || null;
}

/** El interruptor general. Si la lectura falla se asume encendido (como siempre): los canales siguen mandando. */
export async function botEncendido(db: SupabaseClient): Promise<boolean> {
  try {
    const { data } = await db.from('nlcn_bot_state').select('is_enabled').eq('id', 1).maybeSingle();
    return data ? data.is_enabled !== false : true;
  } catch {
    return true;
  }
}
