import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { registrarActividad } from '@/lib/crm/contactos';
import type { Automatizacion, Contacto } from '@/lib/crm/tipos';
import { correoConectado } from '@/lib/correo';
import { pideBaja } from './autorespuesta';
import { buscarPlantilla, configEfectiva } from './catalogo';
import { dispararAutomatizacion } from './motor';
import {
  configSecuencia,
  decidirPaso,
  pasoInicialPorHistorial,
  primerEnvio,
  primeraRespuesta,
  puedeInscribirse,
  siguienteProgramacion,
  type ConfigSecuencia,
  type MensajeHistorial,
} from './secuencia-reglas';

// La secuencia de prospección por correo (la de GHL: 4 correos a 0/7/7/7 días, se detiene si
// la agencia responde o el correo rebota). Corre en la revisión diaria:
//   1. detecta respuestas (siempre, aunque esté apagada: detenerse nunca hace daño),
//   2. inscribe a los contactos con la etiqueta (solo encendida),
//   3. envía los pasos que tocan (solo encendida y con correo conectado; nunca un paso sin asunto).
// Las reglas puras están en secuencia-reglas.ts.

const CLAVE = 'prospeccion_secuencia';
const TIPOS_MENSAJE = ['correo', 'whatsapp', 'instagram', 'messenger', 'sms'];

export interface ResumenSecuencia {
  activa: boolean;
  inscritos: number;
  enviados: number;
  respuestas: number;
  detenidas: number;
  completadas: number;
  errores: number;
  /** Lo que impide enviar (sin correo conectado, pasos sin asunto). */
  bloqueos: string[];
}

interface Inscripcion {
  id: string;
  contacto_id: string;
  oportunidad_id: string | null;
  paso: number;
  proximo_at: string | null;
  estado: string;
  motivo: string | null;
  created_at: string;
}

function trozos<T>(xs: T[], n = 150): T[][] {
  const r: T[][] = [];
  for (let i = 0; i < xs.length; i += n) r.push(xs.slice(i, i + n));
  return r;
}

async function leerSecuencia(db: SupabaseClient): Promise<{ auto: Automatizacion; cfg: ConfigSecuencia } | null> {
  const { data, error } = await db.from('automatizaciones').select('*').eq('clave', CLAVE).maybeSingle();
  if (error) throw new Error(`No se pudo leer la secuencia (${error.message})`);
  if (!data) return null;
  const auto = data as Automatizacion;
  return { auto, cfg: configSecuencia(configEfectiva(CLAVE, auto.config)) };
}

async function activas(db: SupabaseClient, autoId: string): Promise<Inscripcion[]> {
  const { data, error } = await db
    .from('automatizacion_inscripciones')
    .select('id, contacto_id, oportunidad_id, paso, proximo_at, estado, motivo, created_at')
    .eq('automatizacion_id', autoId)
    .eq('estado', 'activa')
    .order('proximo_at', { ascending: true, nullsFirst: true })
    .limit(2000);
  if (error) throw new Error(`No se pudieron leer las inscripciones (${error.message})`);
  return (data ?? []) as Inscripcion[];
}

async function actualizarInscripcion(db: SupabaseClient, id: string, cambios: Record<string, unknown>): Promise<void> {
  const { error } = await db.from('automatizacion_inscripciones').update(cambios).eq('id', id);
  if (error) throw new Error(`No se pudo actualizar la inscripción (${error.message})`);
}

// ── Detener ──────────────────────────────────────────────────────

/** Detiene la inscripción activa del contacto (si la hay). Devuelve la inscripción detenida. */
export async function detenerInscripcionDe(
  db: SupabaseClient,
  contactoId: string,
  motivo: string,
): Promise<Inscripcion | null> {
  const sec = await leerSecuencia(db);
  if (!sec) return null;
  const { data, error } = await db
    .from('automatizacion_inscripciones')
    .select('id, contacto_id, oportunidad_id, paso, proximo_at, estado, motivo, created_at')
    .eq('automatizacion_id', sec.auto.id)
    .eq('contacto_id', contactoId)
    .eq('estado', 'activa')
    .maybeSingle();
  if (error) throw new Error(`No se pudo buscar la inscripción (${error.message})`);
  if (!data) return null;
  await actualizarInscripcion(db, data.id, { estado: 'detenida', motivo, proximo_at: null });
  return data as Inscripcion;
}

/** Respondió: detiene, respeta un pedido de baja y dispara "La agencia respondió". */
export async function detenerPorRespuesta(
  db: SupabaseClient,
  contactoId: string,
  info: { canal: string; at: string; asunto?: string | null; texto?: string | null },
): Promise<boolean> {
  const fecha = new Intl.DateTimeFormat('es-CR', { timeZone: 'America/Costa_Rica', day: 'numeric', month: 'short' }).format(new Date(info.at));
  const baja = pideBaja({ asunto: info.asunto, texto: info.texto });
  const insc = await detenerInscripcionDe(db, contactoId, baja ? `Pidió no recibir más correos (${fecha})` : `Respondió por ${info.canal} el ${fecha}`);
  if (!insc) return false;
  if (baja) {
    const { error } = await db.from('contactos').update({ dnd: true }).eq('id', contactoId);
    if (error) console.error('secuencia: no se pudo marcar no contactar', error);
    await registrarActividad(db, { contacto_id: contactoId, tipo: 'sistema', contenido: 'Pidió no recibir más correos: quedó en "no contactar".', autor: 'automatizacion' }).catch(() => {});
  }
  await dispararAutomatizacion(db, 'prospeccion_respuesta', {
    contactoId,
    oportunidadId: insc.oportunidad_id,
    claveUnica: `prospeccion_respuesta:${insc.id}`,
    datos: { inscripcion_id: insc.id, canal: info.canal, asunto: info.asunto ?? null, resumen: (info.texto ?? '').slice(0, 200) },
  });
  return true;
}

/** Revisa los mensajes entrantes de los inscritos y detiene a quien respondió. */
async function detectarRespuestas(db: SupabaseClient, lista: Inscripcion[]): Promise<number> {
  if (!lista.length) return 0;
  const desde = lista.reduce((m, i) => (i.created_at < m ? i.created_at : m), lista[0].created_at);
  const porContacto = new Map<string, MensajeHistorial[]>();
  for (const ids of trozos([...new Set(lista.map((i) => i.contacto_id))])) {
    const { data, error } = await db
      .from('actividades')
      .select('id, contacto_id, tipo, direccion, ocurrio_at, contenido, datos')
      .in('contacto_id', ids)
      .in('tipo', TIPOS_MENSAJE)
      .eq('direccion', 'entrante')
      .gte('ocurrio_at', desde);
    if (error) throw new Error(`No se pudieron leer las respuestas (${error.message})`);
    for (const a of data ?? []) {
      const m: MensajeHistorial = {
        id: a.id,
        tipo: a.tipo,
        direccion: a.direccion,
        ocurrio_at: a.ocurrio_at,
        asunto: (a.datos as Record<string, unknown> | null)?.asunto as string | null,
        texto: a.contenido,
      };
      porContacto.set(a.contacto_id, [...(porContacto.get(a.contacto_id) ?? []), m]);
    }
  }
  let n = 0;
  for (const i of lista) {
    const r = primeraRespuesta(i.created_at, porContacto.get(i.contacto_id) ?? []);
    if (!r) continue;
    if (await detenerPorRespuesta(db, i.contacto_id, { canal: r.tipo === 'correo' ? 'correo' : r.tipo, at: r.ocurrio_at, asunto: r.asunto, texto: r.texto })) n++;
  }
  return n;
}

// ── Inscribir ────────────────────────────────────────────────────

async function inscribirEtiquetados(db: SupabaseClient, auto: Automatizacion, cfg: ConfigSecuencia, asuntos: (string | null)[], ahora: Date): Promise<number> {
  const { data, error } = await db
    .from('contactos')
    .select('id, email, dnd, etiquetas')
    .contains('etiquetas', [cfg.etiqueta])
    .eq('dnd', false)
    .not('email', 'is', null)
    .limit(1000);
  if (error) throw new Error(`No se pudieron leer los contactos etiquetados (${error.message})`);
  const candidatos = ((data ?? []) as Pick<Contacto, 'id' | 'email' | 'dnd' | 'etiquetas'>[]).filter((c) => puedeInscribirse(c, cfg).ok);
  if (!candidatos.length) return 0;

  // Quien ya estuvo (activa, completada o detenida) no vuelve a entrar solo.
  const ya = new Set<string>();
  for (const ids of trozos(candidatos.map((c) => c.id))) {
    const { data: filas, error: e2 } = await db.from('automatizacion_inscripciones').select('contacto_id').eq('automatizacion_id', auto.id).in('contacto_id', ids);
    if (e2) throw new Error(`No se pudieron leer las inscripciones (${e2.message})`);
    for (const f of filas ?? []) ya.add(f.contacto_id);
  }
  const nuevos = candidatos.filter((c) => !ya.has(c.id));
  let n = 0;
  for (const c of nuevos) {
    // Lo que ya le llegó de esta secuencia (por GHL) no se repite.
    const { data: enviados, error: e3 } = await db
      .from('actividades')
      .select('ocurrio_at, datos')
      .eq('contacto_id', c.id)
      .eq('tipo', 'correo')
      .eq('direccion', 'saliente')
      .limit(200);
    if (e3) throw new Error(`No se pudo leer el historial (${e3.message})`);
    const historial = (enviados ?? []).map((a) => ({ asunto: ((a.datos as Record<string, unknown>)?.asunto as string) ?? null, at: a.ocurrio_at as string }));
    const { paso, ultimoEnvio } = pasoInicialPorHistorial(asuntos, historial);

    const { data: op } = await db.from('oportunidades').select('id').eq('contacto_id', c.id).eq('estado', 'abierta').order('updated_at', { ascending: false }).limit(1);
    const completa = paso >= cfg.pasos.length;
    const { error: e4 } = await db.from('automatizacion_inscripciones').insert({
      automatizacion_id: auto.id,
      contacto_id: c.id,
      oportunidad_id: op?.[0]?.id ?? null,
      paso,
      estado: completa ? 'completada' : 'activa',
      proximo_at: completa ? null : primerEnvio(paso, ultimoEnvio, cfg, ahora).toISOString(),
      motivo: paso > 0 ? `Ya había recibido ${paso} ${paso === 1 ? 'correo' : 'correos'} por GHL` : null,
    });
    if (e4) {
      if (e4.code === '23505') continue;
      throw new Error(`No se pudo inscribir al contacto (${e4.message})`);
    }
    if (!completa) n++;
  }
  return n;
}

// ── Enviar ───────────────────────────────────────────────────────

export async function correrSecuencia(db: SupabaseClient, ahora = new Date()): Promise<ResumenSecuencia> {
  const resumen: ResumenSecuencia = { activa: false, inscritos: 0, enviados: 0, respuestas: 0, detenidas: 0, completadas: 0, errores: 0, bloqueos: [] };
  const sec = await leerSecuencia(db);
  if (!sec) return resumen;
  const { auto, cfg } = sec;
  resumen.activa = auto.activa;

  // 1. Respuestas: siempre.
  resumen.respuestas = await detectarRespuestas(db, await activas(db, auto.id));
  if (!auto.activa) return resumen;

  // Asuntos de cada paso (para el historial y para no enviar pasos sin asunto).
  const { data: plantillas, error } = await db.from('plantillas').select('id, nombre, asunto').eq('canal', 'correo');
  if (error) throw new Error(`No se pudieron leer las plantillas (${error.message})`);
  const lista = (plantillas ?? []) as { id: string; nombre: string; asunto: string | null }[];
  const asuntos = cfg.pasos.map((p) => buscarPlantilla(lista, p.plantilla)?.asunto ?? null);

  // 2. Inscribir.
  resumen.inscritos = await inscribirEtiquetados(db, auto, cfg, asuntos, ahora);

  // 3. Enviar lo que toca.
  if (!(await correoConectado(db))) {
    resumen.bloqueos.push('No hay correo conectado: no se envió ningún paso.');
    return resumen;
  }
  asuntos.forEach((a, i) => {
    if (!a?.trim()) resumen.bloqueos.push(`El Correo ${i + 1} no tiene asunto: quien llegue a ese paso espera.`);
  });

  const pendientes = await activas(db, auto.id);
  const contactos = new Map<string, Pick<Contacto, 'id' | 'email' | 'dnd' | 'etiquetas'>>();
  for (const ids of trozos([...new Set(pendientes.map((i) => i.contacto_id))])) {
    const { data, error: e } = await db.from('contactos').select('id, email, dnd, etiquetas').in('id', ids);
    if (e) throw new Error(`No se pudieron leer los contactos (${e.message})`);
    for (const c of data ?? []) contactos.set(c.id, c as Pick<Contacto, 'id' | 'email' | 'dnd' | 'etiquetas'>);
  }

  for (const i of pendientes) {
    const decision = decidirPaso(i, cfg, ahora);
    if (decision === 'esperar') continue;
    if (decision === 'completar') {
      await actualizarInscripcion(db, i.id, { estado: 'completada', proximo_at: null, motivo: null });
      resumen.completadas++;
      continue;
    }
    if (resumen.enviados >= cfg.max_por_dia) break;

    const c = contactos.get(i.contacto_id);
    const apto = c ? puedeInscribirse(c, cfg) : ({ ok: false, motivo: 'El contacto ya no existe' } as const);
    if (!apto.ok) {
      await actualizarInscripcion(db, i.id, { estado: 'detenida', proximo_at: null, motivo: apto.motivo });
      resumen.detenidas++;
      continue;
    }
    if (!asuntos[i.paso]?.trim()) {
      const motivo = `Esperando: el Correo ${i.paso + 1} no tiene asunto`;
      if (i.motivo !== motivo) await actualizarInscripcion(db, i.id, { motivo });
      continue;
    }

    const r = await dispararAutomatizacion(db, CLAVE, {
      contactoId: i.contacto_id,
      oportunidadId: i.oportunidad_id,
      claveUnica: `${CLAVE}:${i.id}:${i.paso}`,
      datos: { paso: i.paso, inscripcion_id: i.id },
    });
    // "Ya se había ejecutado": salió en una corrida anterior que no alcanzó a avanzar el paso.
    if (r.estado === 'ok' || r.detalle === 'Ya se había ejecutado') {
      const sig = siguienteProgramacion(i.paso, ahora, cfg);
      await actualizarInscripcion(db, i.id, { paso: sig.paso, proximo_at: sig.proximoAt.toISOString(), motivo: null });
      if (r.estado === 'ok') resumen.enviados++;
    } else {
      if (r.estado === 'error') resumen.errores++;
      const motivo = (r.detalle ?? 'No se pudo enviar').slice(0, 300);
      if (i.motivo !== motivo) await actualizarInscripcion(db, i.id, { motivo });
    }
  }
  return resumen;
}
