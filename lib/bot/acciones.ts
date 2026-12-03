import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Contacto } from '@/lib/crm/tipos';
import { leerAjuste, type AjustesBotConfig } from '@/lib/ajustes';
import { enviarCorreo } from '@/lib/correo';
import { notificar, registrarActividad } from '@/lib/crm/contactos';
import { dispararAutomatizacion } from '@/lib/automatizaciones/motor';
import { logWorkflowError } from '@/lib/error-log';
import { cuentasDe, zernio, type Obj } from '@/lib/zernio/cliente';
import { cuerpoPlantilla, llaveIdempotencia } from '@/lib/zernio/envio-logica';
import { listarPlantillasWhatsApp } from '@/lib/zernio/enviar';
import { MOTIVO_TRASPASO, type IntencionConsulta, type IntencionTraspaso } from './herramientas';
import { NOMBRE_CANAL_BOT, type CanalBot } from './contexto';
import { tareaDelBotAbierta } from './datos';
import { PLANTILLA_AVISO_EQUIPO, destinatariosAviso, parametrosAvisoEquipo, telefonosParaAvisar, type PersonaAviso } from './avisos';

// Lo que pasa cuando el bot le pasa una conversación al equipo, o registra una consulta.
// Solo corre DESPUÉS de que la respuesta al huésped salió (el probador nunca llega acá).
// Cada paso es independiente: si uno falla, los demás siguen y el fallo queda en el log.

const WORKFLOW = 'asistente_ia';

function nombreDe(c: Contacto): string {
  return [c.nombre, c.apellidos].filter(Boolean).join(' ').trim() || c.telefono || c.email || 'Un contacto';
}

export interface ResultadoTraspaso {
  pausadoHasta: string | null;
  tareaId: string | null;
  automatizacion: string;
  repetido?: boolean;
  /** Teléfonos del equipo a los que les salió el WhatsApp de aviso. */
  avisados?: string[];
}

/** URL pública del panel, para los enlaces que salen por WhatsApp. */
export function urlPanel(ruta: string): string {
  const base =
    process.env.NEXT_PUBLIC_SITE_URL ||
    process.env.PANEL_URL_PUBLICA ||
    (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : 'https://natural-lodge.vercel.app');
  return `${base.replace(/\/+$/, '')}${ruta}`;
}

/**
 * WhatsApp al equipo con la plantilla aviso_equipo_asistente, desde la primera línea del
 * lodge. Sin plantilla aprobada no se intenta (Meta lo rechazaría): queda el motivo.
 */
export async function avisarPorWhatsApp(telefonos: string[], parametros: string[]): Promise<{ avisados: string[]; omitido: string | null }> {
  if (!telefonos.length) return { avisados: [], omitido: 'sin_numeros' };
  const cuenta = (await cuentasDe('whatsapp'))[0]?.id;
  if (!cuenta) return { avisados: [], omitido: 'sin_whatsapp' };
  const { plantillas } = await listarPlantillasWhatsApp(cuenta);
  const p = plantillas.find((x) => x.nombre === PLANTILLA_AVISO_EQUIPO.nombre && x.idioma === PLANTILLA_AVISO_EQUIPO.idioma);
  if (!p) return { avisados: [], omitido: 'sin_plantilla' };
  if (p.estado !== 'APPROVED') return { avisados: [], omitido: `plantilla_${p.estado.toLowerCase()}` };
  const avisados: string[] = [];
  for (const telefono of telefonos) {
    try {
      await zernio<Obj>('/inbox/conversations', {
        method: 'POST',
        headers: { 'Idempotency-Key': llaveIdempotencia(['aviso_equipo', cuenta, telefono, ...parametros]) },
        body: JSON.stringify(cuerpoPlantilla({ cuentaId: cuenta, telefono, nombre: p.nombre, idioma: p.idioma, parametros })),
      });
      avisados.push(telefono);
    } catch (e) {
      await logWorkflowError({ workflow: WORKFLOW, node: 'aviso_whatsapp', error: e, context: { telefono } });
    }
  }
  return { avisados, omitido: null };
}

/** A quién avisar: personas de Usuarios con "Recibe los avisos" y los números de Sistema → Avisos. */
export async function leerDestinatariosAviso(db: SupabaseClient): Promise<{ telefonos: string[]; correos: string[] }> {
  const [{ data, error }, avisos] = await Promise.all([db.from('equipo').select('telefono, email, activo, recibe_avisos'), leerAjuste(db, 'avisos_equipo')]);
  if (error) throw new Error(`No se pudo leer el equipo (${error.message})`);
  return destinatariosAviso((data ?? []) as PersonaAviso[], avisos.numeros ?? []);
}

/**
 * Aviso de prueba desde Sistema → Avisos, para que el equipo vea que a ese número le llega.
 * Lleva la hora: cada prueba es un mensaje distinto (la llave de idempotencia sale del texto).
 */
export async function enviarAvisoDePrueba(telefono: string, quien: string): Promise<{ avisados: string[]; omitido: string | null }> {
  const hora = new Intl.DateTimeFormat('es-CR', { timeZone: 'America/Costa_Rica', dateStyle: 'short', timeStyle: 'short' }).format(new Date());
  return avisarPorWhatsApp(
    [telefono],
    parametrosAvisoEquipo({
      nombre: 'PRUEBA (no es un huésped)',
      telefono: null,
      canal: 'WhatsApp',
      motivo: 'Aviso de prueba enviado desde el panel',
      resumen: `Si le llegó a ${quien}, los avisos del asistente llegan a este número. Enviado el ${hora}.`,
      urgente: false,
      enlace: urlPanel('/avisos'),
    }),
  );
}

/**
 * Pausa al bot con esta persona (si corresponde), avisa en la campana del panel (con enlace a
 * la bandeja), le manda un WhatsApp a quien esté marcado en Sistema → Avisos, deja una tarea
 * "Contestar a …" y lo anota en el historial. Correo, si está encendido.
 */
export async function aplicarTraspaso(
  db: SupabaseClient,
  o: { contacto: Contacto; canal: CanalBot; intencion: IntencionTraspaso; pausar: boolean; config: AjustesBotConfig; ultimoMensaje: string; claveUnica: string },
): Promise<ResultadoTraspaso> {
  const { contacto: c, intencion: t } = o;
  // Una promesa repetida ("sigo pendiente con el Departamento…") con la tarea todavía
  // abierta no vuelve a sonar la campana: el equipo ya está avisado.
  const tareaAbierta = await tareaDelBotAbierta(db, c.id).catch(() => null);
  if (tareaAbierta && t.via === 'promesa') return { pausadoHasta: null, tareaId: tareaAbierta, automatizacion: 'omitida', repetido: true };

  const nombre = nombreDe(c);
  const canal = NOMBRE_CANAL_BOT[o.canal];
  const motivo = MOTIVO_TRASPASO[t.motivo] ?? MOTIVO_TRASPASO[t.via] ?? MOTIVO_TRASPASO.otro;
  const resumen = t.resumen || `Último mensaje: «${o.ultimoMensaje.slice(0, 280)}»`;
  const horas = Math.max(1, Number(o.config.pausa_horas_traspaso) || 12);
  const pausadoHasta = o.pausar ? new Date(Date.now() + horas * 3_600_000).toISOString() : null;

  if (pausadoHasta) {
    const { error: errPausa } = await db
      .from('contactos')
      .update({ bot_pausado_hasta: pausadoHasta, bot_pausado_por: 'asistente' })
      .eq('id', c.id);
    if (errPausa) await logWorkflowError({ workflow: WORKFLOW, node: 'pausar', error: new Error(errPausa.message), context: { contactoId: c.id } });
  }

  await notificar(db, {
    tipo: 'escalamiento',
    titulo: `${nombre} necesita al equipo · ${canal}`,
    cuerpo: `${motivo}${t.urgente ? ' (urgente)' : ''}. ${resumen}`,
    enlace: `/bandeja/${c.id}`,
    contacto_id: c.id,
  });

  // WhatsApp al equipo. Una vez por tema: con la tarea del bot todavía abierta, el equipo ya
  // está avisado de esta persona y no se le vuelve a escribir.
  let avisados: string[] = [];
  let avisoOmitido: string | null = tareaAbierta ? 'ya_avisado' : null;
  if (!tareaAbierta) {
    try {
      const destinatarios = await leerDestinatariosAviso(db);
      const telefonos = telefonosParaAvisar(destinatarios.telefonos, c.telefono);
      const r = await avisarPorWhatsApp(
        telefonos,
        parametrosAvisoEquipo({ nombre, telefono: c.telefono, canal, motivo, resumen, urgente: t.urgente, enlace: urlPanel(`/bandeja/${c.id}`) }),
      );
      avisados = r.avisados;
      avisoOmitido = r.omitido;
    } catch (e) {
      avisoOmitido = 'error';
      await logWorkflowError({ workflow: WORKFLOW, node: 'aviso_whatsapp', error: e, context: { contactoId: c.id } });
    }
  }

  let tareaId: string | null = null;
  if (o.config.crear_tarea) {
    try {
      tareaId = tareaAbierta;
      if (!tareaId) {
        const vence = new Date(Date.now() + (t.urgente || t.via === 'escalamiento' ? 30 : 120) * 60_000).toISOString();
        const { data, error } = await db
          .from('tareas')
          .insert({
            contacto_id: c.id,
            titulo: `Contestar a ${nombre} por ${canal}`,
            notas: `${motivo}. ${resumen}\n\n${pausadoHasta ? `El asistente le dijo que el equipo lo contacta y dejó de contestarle por ${horas} h.` : 'El asistente le dijo que lo consulta con el equipo y sigue conversando con la persona.'}`,
            vence_at: vence,
            prioridad: t.urgente || t.via === 'escalamiento' ? 'alta' : 'normal',
            creada_por: 'bot',
          })
          .select('id')
          .single();
        if (error) throw new Error(error.message);
        tareaId = (data as { id: string }).id;
      }
    } catch (e) {
      await logWorkflowError({ workflow: WORKFLOW, node: 'tarea_traspaso', error: e, context: { contactoId: c.id } });
    }
  }

  try {
    await registrarActividad(db, {
      contacto_id: c.id,
      tipo: 'sistema',
      contenido: `El asistente pasó la conversación al equipo (${motivo.toLowerCase()}): ${resumen}`,
      datos: {
        asistente: {
          accion: 'traspaso',
          via: t.via,
          motivo: t.motivo,
          urgente: t.urgente,
          pausado_hasta: pausadoHasta,
          tarea_id: tareaId,
          avisados_whatsapp: avisados,
          ...(avisoOmitido ? { aviso_omitido: avisoOmitido } : {}),
        },
      },
      autor: 'bot',
    });
  } catch (e) {
    await logWorkflowError({ workflow: WORKFLOW, node: 'actividad_traspaso', error: e, context: { contactoId: c.id } });
  }

  // Correo al equipo: solo si está encendido en los ajustes del asistente (apagado de fábrica).
  if (o.config.avisos_por_correo) {
    try {
      const { correos } = await leerDestinatariosAviso(db);
      for (const para of correos) {
        await enviarCorreo({
          db,
          para,
          asunto: `${nombre} necesita al equipo (${canal})`,
          html: htmlAviso({ nombre, canal, motivo, resumen, urgente: t.urgente, ultimoMensaje: o.ultimoMensaje, enlace: `/bandeja/${c.id}` }),
          autor: 'bot',
          datos: { asistente: 'aviso_traspaso', contacto_aviso: c.id },
        }).catch((e) => logWorkflowError({ workflow: WORKFLOW, node: 'aviso_correo', error: e, context: { contactoId: c.id, para } }));
      }
    } catch (e) {
      await logWorkflowError({ workflow: WORKFLOW, node: 'aviso_correo', error: e, context: { contactoId: c.id } });
    }
  }

  // Registro en Automatizaciones ("Avisar al equipo cuando el bot escala", la maneja /bot).
  let automatizacion = 'omitida';
  try {
    const r = await dispararAutomatizacion(db, 'aviso_escalamiento', {
      contactoId: c.id,
      claveUnica: o.claveUnica,
      datos: { canal: o.canal, motivo: t.motivo, via: t.via, resumen, urgente: t.urgente, enlace: `/bandeja/${c.id}` },
    });
    automatizacion = r.estado;
    if (t.motivo === 'sin_informacion') {
      await dispararAutomatizacion(db, 'captura_preguntas', {
        contactoId: c.id,
        claveUnica: `captura_preguntas:${o.claveUnica}`,
        datos: { pregunta: o.ultimoMensaje.slice(0, 500), resumen },
      });
    }
  } catch (e) {
    await logWorkflowError({ workflow: WORKFLOW, node: 'aviso_escalamiento', error: e, context: { contactoId: c.id } });
  }

  return { pausadoHasta, tareaId, automatizacion, avisados };
}

const escapar = (t: string) => t.replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch] ?? ch);

/** Correo corto para el equipo. El enlace es relativo al panel (NEXT_PUBLIC_SITE_URL si existe). */
export function htmlAviso(a: { nombre: string; canal: string; motivo: string; resumen: string; urgente: boolean; ultimoMensaje: string; enlace: string }): string {
  const base = (process.env.NEXT_PUBLIC_SITE_URL || '').replace(/\/+$/, '');
  const url = `${base}${a.enlace}`;
  return [
    `<p><b>${escapar(a.nombre)}</b> escribió por ${escapar(a.canal)} y el asistente pasó la conversación al equipo${a.urgente ? ' <b>(urgente)</b>' : ''}.</p>`,
    `<p><b>Motivo:</b> ${escapar(a.motivo)}<br><b>Resumen:</b> ${escapar(a.resumen)}</p>`,
    `<p><b>Último mensaje:</b> «${escapar(a.ultimoMensaje.slice(0, 500))}»</p>`,
    base ? `<p><a href="${escapar(url)}">Abrir la conversación en el panel</a></p>` : `<p>Abrila en el panel: Bandeja.</p>`,
  ].join('');
}

/**
 * Deja la consulta en el pipeline "Ventas directas (huéspedes)", etapa inicial, si la
 * persona no tiene ya una oportunidad abierta ahí. Las agencias no: van por el pipeline B2B.
 */
export async function registrarConsulta(
  db: SupabaseClient,
  o: { contacto: Contacto; canal: CanalBot; consulta: IntencionConsulta },
): Promise<{ oportunidadId: string | null; estado: 'creada' | 'existente' | 'omitida'; detalle?: string }> {
  const { contacto: c, consulta: q } = o;
  if (c.tipo === 'agencia' || c.tipo === 'proveedor') return { oportunidadId: null, estado: 'omitida', detalle: 'agencia o proveedor' };
  try {
    const { data: p } = await db.from('pipelines').select('id').ilike('nombre', 'Ventas directas%').eq('activo', true).limit(1);
    const pipelineId = (p?.[0] as { id: string } | undefined)?.id;
    if (!pipelineId) return { oportunidadId: null, estado: 'omitida', detalle: 'no existe el pipeline Ventas directas' };

    const { data: ya } = await db
      .from('oportunidades')
      .select('id')
      .eq('contacto_id', c.id)
      .eq('pipeline_id', pipelineId)
      .eq('estado', 'abierta')
      .limit(1);
    if (ya?.[0]) return { oportunidadId: (ya[0] as { id: string }).id, estado: 'existente' };

    const { data: e } = await db.from('pipeline_etapas').select('id').eq('pipeline_id', pipelineId).eq('tipo', 'abierta').order('orden').limit(1);
    const etapaId = (e?.[0] as { id: string } | undefined)?.id;
    if (!etapaId) return { oportunidadId: null, estado: 'omitida', detalle: 'el pipeline no tiene etapas' };

    const detalle = [q.fechas, q.personas].filter(Boolean).join(' · ') || q.interes || 'Consulta';
    const { data: nueva, error } = await db
      .from('oportunidades')
      .insert({
        pipeline_id: pipelineId,
        etapa_id: etapaId,
        contacto_id: c.id,
        nombre: `${nombreDe(c)} · ${detalle}`.slice(0, 140),
        estado: 'abierta',
        fuente: o.canal,
      })
      .select('id')
      .single();
    if (error) throw new Error(error.message);
    const id = (nueva as { id: string }).id;

    await registrarActividad(db, {
      contacto_id: c.id,
      tipo: 'sistema',
      contenido: `El asistente registró una consulta en Ventas directas: ${[q.interes, q.fechas, q.personas].filter(Boolean).join(' · ')}`,
      datos: { asistente: { accion: 'consulta', oportunidad_id: id, ...q } },
      autor: 'bot',
    }).catch(() => undefined);
    return { oportunidadId: id, estado: 'creada' };
  } catch (e) {
    await logWorkflowError({ workflow: WORKFLOW, node: 'registrar_consulta', error: e, context: { contactoId: c.id } });
    return { oportunidadId: null, estado: 'omitida', detalle: e instanceof Error ? e.message : String(e) };
  }
}
