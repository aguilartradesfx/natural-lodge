import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { ErrorCrm, buscarExistente, nombreCompleto, obtenerContacto, registrarActividad, registrarLead } from '@/lib/crm/contactos';
import type { Actividad, Contacto, Tarea, TipoContacto } from '@/lib/crm/tipos';
import { TIPOS_CONTACTO } from '@/lib/crm/tipos';
import {
  ETIQUETA_BOT_DESACTIVADO,
  UUID,
  limpiarEtiqueta,
  resumenCambios,
  soloDistintos,
  validarCampo,
  validarDatos,
  type CampoDatos,
} from './cambios';
import { juntarEtiquetas } from './unir';
import { camposPersonalizados } from './lista';

// Lo que el panel cambia en un contacto. Cada cambio que importa deja una línea en el
// historial (tipo 'sistema' o 'tarea', autor = correo de quien lo hizo).

const HORAS_PAUSA_BOT = 12;

export function exigirId(id: string, que = 'El contacto'): string {
  if (!UUID.test(id)) throw new ErrorCrm('no_encontrado', `${que} no existe.`);
  return id;
}

async function contactoOError(db: SupabaseClient, id: string): Promise<Contacto> {
  const c = await obtenerContacto(db, exigirId(id));
  if (!c) throw new ErrorCrm('no_encontrado', 'El contacto ya no existe. Puede que lo hayan borrado o unido con otro.');
  return c;
}

/** Una línea en el historial. Si falla no tumba el cambio (ya se hizo): se avisa en el log. */
async function anotar(db: SupabaseClient, contactoId: string, contenido: string, autor: string, datos: Record<string, unknown> = {}, tipo: Actividad['tipo'] = 'sistema') {
  try {
    await registrarActividad(db, { contacto_id: contactoId, tipo, contenido, autor, datos });
  } catch (e) {
    console.error('contactos: no se pudo anotar en el historial', e);
  }
}

async function idsEquipo(db: SupabaseClient): Promise<Map<string, string>> {
  const { data, error } = await db.from('equipo').select('id, nombre');
  if (error) throw new Error(`No se pudo leer el equipo (${error.message})`);
  return new Map((data ?? []).map((p) => [p.id as string, p.nombre as string]));
}

// ── Alta ─────────────────────────────────────────────────────────

const TIPOS = new Set<string>(TIPOS_CONTACTO.map((t) => t.id));

export interface ResultadoAlta {
  contacto: Contacto;
  nuevo: boolean;
  /** Si ya existía: qué datos vacíos se le completaron con lo escrito. */
  completados: string[];
  coincide: 'correo' | 'telefono' | null;
}

/**
 * "Nuevo contacto" del panel. Pasa por registrarLead (dedupe por correo y teléfono): si
 * ya existe alguien con ese correo o teléfono no se crea otro, se le completan los
 * datos vacíos y se avisa con el enlace a su ficha.
 */
export async function crearContactoManual(db: SupabaseClient, cuerpo: Record<string, unknown>, autor: string): Promise<ResultadoAlta> {
  const equipo = await idsEquipo(db);
  const d = validarDatos(cuerpo, new Set(equipo.keys()));
  if (!d.nombre && !d.email && !d.telefono && !d.empresa) {
    throw new ErrorCrm('datos', 'Escribí al menos el nombre, el teléfono, el correo o la empresa.');
  }
  const tipo = typeof cuerpo.tipo === 'string' && TIPOS.has(cuerpo.tipo) ? (cuerpo.tipo as TipoContacto) : 'prospecto';
  const nota = typeof cuerpo.nota === 'string' ? cuerpo.nota.trim().slice(0, 4000) : '';

  const antes = await buscarExistente(db, { email: d.email as string | null, telefono: d.telefono as string | null });

  const { contacto, nuevo } = await registrarLead(db, {
    nombre: (d.nombre as string | null) ?? null,
    apellidos: (d.apellidos as string | null) ?? null,
    email: (d.email as string | null) ?? null,
    telefono: (d.telefono as string | null) ?? null,
    empresa: (d.empresa as string | null) ?? null,
    pais: (d.pais as string | null) ?? null,
    ciudad: (d.ciudad as string | null) ?? null,
    idioma: (d.idioma as string | null) ?? null,
    tipo,
    origen: 'manual',
  });

  let completados: string[] = [];
  if (!nuevo && antes) {
    const etiquetas: Partial<Record<CampoDatos, string>> = { nombre: 'nombre', apellidos: 'apellidos', email: 'correo', telefono: 'teléfono', empresa: 'empresa', pais: 'país', ciudad: 'ciudad', idioma: 'idioma' };
    completados = (Object.keys(etiquetas) as CampoDatos[]).filter((k) => !antes[k as keyof Contacto] && contacto[k as keyof Contacto]).map((k) => etiquetas[k]!);
  }

  if (d.responsable_id && nuevo) {
    await db.from('contactos').update({ responsable_id: d.responsable_id }).eq('id', contacto.id);
    contacto.responsable_id = d.responsable_id as string;
  }

  if (nuevo) await anotar(db, contacto.id, 'Contacto creado a mano desde el panel.', autor, { accion: 'alta_manual' });
  else if (completados.length) await anotar(db, contacto.id, `Se completaron datos desde "Nuevo contacto": ${completados.join(', ')}.`, autor, { accion: 'alta_manual_existente' });
  if (nota) await registrarActividad(db, { contacto_id: contacto.id, tipo: 'nota', contenido: nota, autor });

  const coincide = !nuevo && antes ? (d.email && antes.email === d.email ? 'correo' : 'telefono') : null;
  return { contacto, nuevo, completados, coincide };
}

// ── Datos de la ficha ────────────────────────────────────────────

export async function actualizarDatos(db: SupabaseClient, id: string, cuerpo: Record<string, unknown>, autor: string): Promise<Contacto> {
  const antes = await contactoOError(db, id);
  const equipo = await idsEquipo(db);
  const cambios = soloDistintos(antes, validarDatos(cuerpo, new Set(equipo.keys())));
  if (!Object.keys(cambios).length) return antes;
  const { data, error } = await db.from('contactos').update(cambios).eq('id', antes.id).select('*').single();
  if (error) throw new Error(`No se pudieron guardar los cambios (${error.message})`);
  await anotar(db, antes.id, resumenCambios(cambios, (rid) => (rid ? (equipo.get(rid) ?? 'otra persona') : '')), autor, {
    accion: 'datos',
    campos: Object.keys(cambios),
    antes: Object.fromEntries(Object.keys(cambios).map((k) => [k, antes[k as keyof Contacto] ?? null])),
  });
  return data as Contacto;
}

/** Guarda valores de campos personalizados ({ clave: valor }); null o '' borra el valor. */
export async function actualizarCampos(db: SupabaseClient, id: string, valores: unknown, autor: string): Promise<Contacto> {
  if (!valores || typeof valores !== 'object' || Array.isArray(valores)) throw new ErrorCrm('datos', 'Faltan los campos.');
  const c = await contactoOError(db, id);
  const defs = await camposPersonalizados(db);
  const porClave = new Map(defs.map((d) => [d.clave, d]));
  const campos = { ...(c.campos ?? {}) };
  const tocados: string[] = [];
  for (const [clave, v] of Object.entries(valores as Record<string, unknown>)) {
    const def = porClave.get(clave);
    if (!def) throw new ErrorCrm('datos', 'Uno de los campos ya no existe. Recargá la página.');
    const valor = validarCampo(def, v);
    const previo = campos[clave] ?? null;
    if (valor === null) delete campos[clave];
    else campos[clave] = valor;
    if ((previo ?? null) !== (valor ?? null) && String(previo ?? '') !== String(valor ?? '')) tocados.push(def.nombre);
  }
  if (!tocados.length) return c;
  const { data, error } = await db.from('contactos').update({ campos }).eq('id', c.id).select('*').single();
  if (error) throw new Error(`No se pudieron guardar los campos (${error.message})`);
  await anotar(db, c.id, `Cambió ${tocados.length === 1 ? `el campo «${tocados[0]}»` : `los campos ${tocados.map((t) => `«${t}»`).join(', ')}`}.`, autor, { accion: 'campos', campos: tocados });
  return data as Contacto;
}

// ── Etiquetas ────────────────────────────────────────────────────

export async function cambiarEtiqueta(db: SupabaseClient, id: string, accion: 'agregar' | 'quitar', etiquetaCruda: unknown, autor: string): Promise<Contacto> {
  const etiqueta = limpiarEtiqueta(etiquetaCruda);
  const c = await contactoOError(db, id);
  const actuales = c.etiquetas ?? [];
  const tiene = actuales.some((t) => t.toLowerCase() === etiqueta.toLowerCase());
  if ((accion === 'agregar' && tiene) || (accion === 'quitar' && !tiene)) return c;
  const etiquetas = accion === 'agregar' ? juntarEtiquetas(actuales, [etiqueta]) : actuales.filter((t) => t.toLowerCase() !== etiqueta.toLowerCase());
  const { data, error } = await db.from('contactos').update({ etiquetas }).eq('id', c.id).select('*').single();
  if (error) throw new Error(`No se pudieron guardar las etiquetas (${error.message})`);
  await anotar(db, c.id, accion === 'agregar' ? `Etiqueta «${etiqueta}» agregada.` : `Etiqueta «${etiqueta}» quitada.`, autor, { accion: `etiqueta_${accion}`, etiqueta });
  return data as Contacto;
}

// ── Asistente IA ─────────────────────────────────────────────────

export type AccionBot = 'pausar' | 'reanudar' | 'silenciar' | 'activar';

/**
 * Pausar: el bot no le contesta por 12 h (igual que cuando alguien del equipo escribe en
 * la bandeja). Silenciar: la etiqueta 'bot desactivado' (heredada de GHL), sin fecha.
 */
export async function accionBot(db: SupabaseClient, id: string, accion: AccionBot, autor: string, ahora = new Date()): Promise<Contacto> {
  const c = await contactoOError(db, id);
  let cambios: Partial<Contacto> = {};
  let texto = '';
  if (accion === 'pausar') {
    const hasta = new Date(ahora.getTime() + HORAS_PAUSA_BOT * 3_600_000).toISOString();
    cambios = { bot_pausado_hasta: hasta, bot_pausado_por: autor };
    texto = `Asistente IA en pausa por ${HORAS_PAUSA_BOT} h.`;
  } else if (accion === 'reanudar') {
    cambios = { bot_pausado_hasta: null, bot_pausado_por: null };
    texto = 'Asistente IA reanudado: vuelve a contestar.';
  } else if (accion === 'silenciar' || accion === 'activar') {
    const actuales = c.etiquetas ?? [];
    const etiquetas =
      accion === 'silenciar' ? juntarEtiquetas(actuales, [ETIQUETA_BOT_DESACTIVADO]) : actuales.filter((t) => t.toLowerCase() !== ETIQUETA_BOT_DESACTIVADO);
    if (etiquetas.length === actuales.length) return c;
    cambios = { etiquetas };
    texto = accion === 'silenciar' ? 'Asistente IA silenciado para esta persona.' : 'Asistente IA activado otra vez para esta persona.';
  } else {
    throw new ErrorCrm('datos', 'Acción del asistente no válida.');
  }
  const { data, error } = await db.from('contactos').update(cambios).eq('id', c.id).select('*').single();
  if (error) throw new Error(`No se pudo cambiar el asistente (${error.message})`);
  await anotar(db, c.id, texto, autor, { accion: `bot_${accion}` });
  return data as Contacto;
}

// ── Notas y llamadas ─────────────────────────────────────────────

export async function registrarNota(db: SupabaseClient, id: string, tipo: unknown, contenido: unknown, autor: string): Promise<Actividad> {
  if (tipo !== 'nota' && tipo !== 'llamada') throw new ErrorCrm('datos', 'Solo se pueden anotar notas y llamadas.');
  const texto = typeof contenido === 'string' ? contenido.trim() : '';
  if (!texto) throw new ErrorCrm('datos', tipo === 'nota' ? 'Escribí la nota.' : 'Escribí de qué se habló en la llamada.');
  const c = await contactoOError(db, id);
  return registrarActividad(db, { contacto_id: c.id, tipo, contenido: texto.slice(0, 8000), autor });
}

// ── Tareas ───────────────────────────────────────────────────────

export async function crearTarea(db: SupabaseClient, id: string, cuerpo: Record<string, unknown>, autor: string): Promise<Tarea> {
  const c = await contactoOError(db, id);
  const titulo = typeof cuerpo.titulo === 'string' ? cuerpo.titulo.trim().slice(0, 300) : '';
  if (!titulo) throw new ErrorCrm('datos', 'Escribí qué hay que hacer.');
  let vence_at: string | null = null;
  if (cuerpo.vence_at !== undefined && cuerpo.vence_at !== null && cuerpo.vence_at !== '') {
    if (typeof cuerpo.vence_at !== 'string' || Number.isNaN(Date.parse(cuerpo.vence_at))) throw new ErrorCrm('datos', 'La fecha de la tarea no es válida.');
    vence_at = new Date(cuerpo.vence_at).toISOString();
  }
  const prioridad = cuerpo.prioridad === 'alta' || cuerpo.prioridad === 'baja' ? cuerpo.prioridad : 'normal';
  let responsable_id: string | null = null;
  if (typeof cuerpo.responsable_id === 'string' && cuerpo.responsable_id) {
    const equipo = await idsEquipo(db);
    if (!equipo.has(cuerpo.responsable_id)) throw new ErrorCrm('datos', 'Esa persona no está en el equipo.');
    responsable_id = cuerpo.responsable_id;
  }
  const { data, error } = await db
    .from('tareas')
    .insert({ contacto_id: c.id, titulo, vence_at, prioridad, responsable_id, creada_por: autor })
    .select('*')
    .single();
  if (error) throw new Error(`No se pudo crear la tarea (${error.message})`);
  await anotar(db, c.id, `Tarea creada: ${titulo}`, autor, { accion: 'tarea_creada', tarea_id: data.id }, 'tarea');
  return data as Tarea;
}

export async function marcarTarea(db: SupabaseClient, contactoId: string, tareaId: string, hecha: unknown, autor: string): Promise<Tarea> {
  if (typeof hecha !== 'boolean') throw new ErrorCrm('datos', 'Falta si la tarea está hecha.');
  exigirId(tareaId, 'La tarea');
  const { data: t, error: e1 } = await db.from('tareas').select('*').eq('id', tareaId).eq('contacto_id', exigirId(contactoId)).maybeSingle();
  if (e1) throw new Error(`No se pudo leer la tarea (${e1.message})`);
  if (!t) throw new ErrorCrm('no_encontrado', 'La tarea ya no existe.');
  if (t.hecha === hecha) return t as Tarea;
  const { data, error } = await db
    .from('tareas')
    .update({ hecha, hecha_at: hecha ? new Date().toISOString() : null })
    .eq('id', tareaId)
    .select('*')
    .single();
  if (error) throw new Error(`No se pudo actualizar la tarea (${error.message})`);
  await anotar(db, contactoId, hecha ? `Tarea hecha: ${t.titulo}` : `Tarea reabierta: ${t.titulo}`, autor, { accion: hecha ? 'tarea_hecha' : 'tarea_reabierta', tarea_id: tareaId }, 'tarea');
  return data as Tarea;
}

// ── Borrar ───────────────────────────────────────────────────────

/** Borra el contacto con su historial, tareas, oportunidades y canales (cascada). Las reservas quedan sin contacto. */
export async function borrarContacto(db: SupabaseClient, id: string): Promise<{ nombre: string }> {
  const c = await contactoOError(db, id);
  const { error } = await db.from('contactos').delete().eq('id', c.id);
  if (error) throw new Error(`No se pudo borrar el contacto (${error.message})`);
  return { nombre: nombreCompleto(c) };
}
