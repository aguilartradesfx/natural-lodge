import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import type Anthropic from '@anthropic-ai/sdk';
import type { Contacto } from '@/lib/crm/tipos';
import { leerAjuste, type AjustesBotCanales, type AjustesBotConfig } from '@/lib/ajustes';
import { notificar } from '@/lib/crm/contactos';
import { enviarMensajeZernio } from '@/lib/zernio/enviar';
import { decideRoute, ESCALATION_RESPONSE, type EventAgentConfig } from '@/lib/agent-router';
import { getEventAgent } from '@/lib/event-agent';
import { logWorkflowError } from '@/lib/error-log';
import { CHATBOT_FALLBACK_MESSAGE } from '@/lib/review-constants';
import { decidirRafaga, equipoAtiende, unirPendientes, type FilaMensaje } from './rafaga';
import { armarMensajes, conNotaDeIdioma } from './historial';
import { armarContexto, NOMBRE_CANAL_BOT, type CanalBot, type DatosContexto, type ReservaContexto } from './contexto';
import { idiomaDeRespuesta, type Idioma } from './idioma';
import { motivoSilencio, VENTANA_ANTI_BUCLE_MS, type MotivoSilencio } from './puertas';
import { debePausar, ESCALAMIENTO_EN, prometeTraspaso, type IntencionConsulta, type IntencionTraspaso } from './herramientas';
import { correrAgente, type ResultadoAgente } from './agente';
import { botEncendido, buscarReservaActiva, cargarDatosContexto, leerMensajesRecientes, leerPrompt } from './datos';
import { textoParaElAgente } from './adjuntos';
import { aplicarTraspaso, registrarConsulta } from './acciones';

// Punto de entrada del asistente IA para los mensajes que llegan por Zernio.
// Lo llama lib/zernio/mensajes.ts (paquete 4) después de guardar un mensaje ENTRANTE.
// Puede tardar ~25 s (la espera de la ráfaga) más lo que tarde Claude: hay que llamarlo
// dentro de `after()` o esperarlo, nunca suelto (Vercel congela la función al responder).
//
// El turno, en orden:
//   1. Puertas (puertas.ts): interruptor general, canal encendido, etiqueta, pausa.
//   2. Espera la ráfaga (bot_config.espera_segundos). Si llegó otro mensaje después de
//      este, ese otro contesta todo junto (rafaga.ts). Puertas otra vez: el equipo pudo
//      escribir mientras tanto.
//   3. Fotos y audios → texto (adjuntos.ts). Historial del CRM → mensajes (historial.ts).
//   4. Ruteo con decideRoute: escalamiento → evento → reserva activa → ventas.
//   5. Claude con el prompt del agente + contexto del CRM (agente.ts, contexto.ts).
//   6. Antes de enviar: ¿pausaron al bot o llegó otro mensaje mientras pensaba? Entonces no sale.
//   7. Envía por la misma conversación (enviarMensajeZernio, autor 'bot', paquete 4).
//   8. Registra en chatbot_logs (el ciclo de revisión lo lee) y, si pasó al equipo:
//      pausa, campana, tarea, historial y la automatización aviso_escalamiento (acciones.ts).

export type { CanalBot };

export interface TurnoBot {
  db: SupabaseClient;
  contacto: Contacto;
  canal: CanalBot;
  /** La actividad (mensaje entrante) que disparó el turno. */
  actividadId: string;
  /** Conversación y cuenta de Zernio por las que se contesta. */
  conversacionId: string;
  cuentaId: string;
}

export async function atenderConBot(t: TurnoBot): Promise<void> {
  try {
    await atenderTurno(t, dependenciasReales(t.db));
  } catch (e) {
    await logWorkflowError({ workflow: WORKFLOW, node: 'turno', error: e, context: { contactoId: t.contacto.id, actividadId: t.actividadId } });
  }
}

const WORKFLOW = 'asistente_ia';

// ── Dependencias (inyectables para las pruebas) ─────────────────────────────────────

export interface FilaLog {
  phone: string;
  contact_id: string;
  conversation_id: string;
  message_in: string;
  message_out: string;
  enviado: boolean;
  canal: CanalBot;
  has_reservation: boolean;
  agente_usado: string;
  transferir_a_ventas: boolean;
  detalle: Record<string, unknown>;
}

export interface Dependencias {
  ahora: () => number;
  dormir: (ms: number) => Promise<void>;
  botEncendido: () => Promise<boolean>;
  canales: () => Promise<AjustesBotCanales>;
  config: () => Promise<AjustesBotConfig>;
  /** El contacto como está AHORA (la pausa o las etiquetas pueden haber cambiado). */
  contacto: (id: string) => Promise<Contacto | null>;
  mensajes: (contactoId: string) => Promise<FilaMensaje[]>;
  respuestasRecientes: (contactoId: string, desde: string) => Promise<number>;
  /** Reclama el turno (idempotencia): false si otra ejecución ya lo tomó. */
  reclamar: (clave: string, contactoId: string) => Promise<boolean>;
  textoDe: (fila: FilaMensaje) => Promise<string>;
  reserva: (c: Contacto) => Promise<ReservaContexto | null>;
  evento: () => Promise<EventAgentConfig | null>;
  prompt: (agentKey: string) => Promise<string | null>;
  datosContexto: (
    c: Contacto,
    o: { canal: CanalBot; idioma: Idioma | null; primeraVez: boolean; delEquipo: DatosContexto['delEquipo']; reserva: ReservaContexto | null },
  ) => Promise<DatosContexto>;
  agente: (e: { promptAgente: string; contexto: string; mensajes: Anthropic.MessageParam[] }) => Promise<ResultadoAgente>;
  /** enviarMensajeZernio con autor 'bot'. */
  enviar: (e: { contactoId: string; canal: CanalBot; texto: string; conversacionId: string; cuentaId: string }) => Promise<{ actividadId: string }>;
  registrarLog: (fila: FilaLog) => Promise<void>;
  traspaso: (o: { contacto: Contacto; canal: CanalBot; intencion: IntencionTraspaso; pausar: boolean; config: AjustesBotConfig; ultimoMensaje: string; claveUnica: string }) => Promise<unknown>;
  consulta: (o: { contacto: Contacto; canal: CanalBot; consulta: IntencionConsulta }) => Promise<unknown>;
  avisarFallo: (c: Contacto, canal: CanalBot, detalle: string) => Promise<void>;
  /** El bot no contestó porque es algo para el equipo (no_responder con nota). */
  avisarSinRespuesta: (c: Contacto, canal: CanalBot, nota: string) => Promise<void>;
  error: (nodo: string, err: unknown, ctx?: Record<string, unknown>) => Promise<void>;
}

export function dependenciasReales(db: SupabaseClient): Dependencias {
  return {
    ahora: () => Date.now(),
    dormir: (ms) => new Promise((ok) => setTimeout(ok, ms)),
    botEncendido: () => botEncendido(db),
    canales: () => leerAjuste(db, 'bot_canales'),
    config: () => leerAjuste(db, 'bot_config'),
    contacto: async (id) => {
      const { data, error } = await db.from('contactos').select('*').eq('id', id).maybeSingle();
      if (error) throw new Error(`No se pudo leer el contacto (${error.message})`);
      return (data as Contacto | null) ?? null;
    },
    mensajes: (id) => leerMensajesRecientes(db, id),
    respuestasRecientes: async (id, desde) => {
      const { count } = await db
        .from('chatbot_logs')
        .select('id', { count: 'exact', head: true })
        .eq('contact_id', id)
        .eq('enviado', true)
        .gte('created_at', desde);
      return count ?? 0;
    },
    reclamar: async (clave, contactoId) => {
      const { error } = await db.from('chatbot_mensajes_atendidos').insert({ ghl_message_id: clave, contact_id: contactoId });
      if (!error) return true;
      if (error.code === '23505') return false;
      // Si la tabla falla por otra razón, mejor contestar que callar.
      await logWorkflowError({ workflow: WORKFLOW, node: 'idempotencia', error: new Error(error.message) });
      return true;
    },
    textoDe: (fila) => textoParaElAgente(db, fila, (nodo, err) => logWorkflowError({ workflow: WORKFLOW, node: nodo, error: err })),
    reserva: (c) => buscarReservaActiva(db, c),
    evento: () => getEventAgent(),
    prompt: (k) => leerPrompt(db, k),
    datosContexto: (c, o) => cargarDatosContexto(db, c, o),
    agente: (e) => correrAgente(e),
    enviar: async (e) =>
      enviarMensajeZernio({ db, contactoId: e.contactoId, canal: e.canal, texto: e.texto, autor: 'bot', conversacionId: e.conversacionId, cuentaId: e.cuentaId }),
    registrarLog: async (fila) => {
      const { error } = await db.from('chatbot_logs').insert(fila);
      if (error) await logWorkflowError({ workflow: WORKFLOW, node: 'chatbot_logs', error: new Error(error.message), context: { contactoId: fila.contact_id } });
    },
    traspaso: (o) => aplicarTraspaso(db, o),
    consulta: (o) => registrarConsulta(db, o),
    avisarSinRespuesta: (c, canal, nota) =>
      notificar(db, {
        tipo: 'bot_sin_respuesta',
        titulo: `${[c.nombre, c.apellidos].filter(Boolean).join(' ') || 'Un contacto'} escribió algo para el equipo · ${NOMBRE_CANAL_BOT[canal]}`,
        cuerpo: `${nota}. El asistente no contestó.`,
        enlace: `/bandeja/${c.id}`,
        contacto_id: c.id,
      }),
    avisarFallo: (c, canal, detalle) =>
      notificar(db, {
        tipo: 'error',
        titulo: `El asistente no pudo contestarle a ${[c.nombre, c.apellidos].filter(Boolean).join(' ') || 'un contacto'} · ${NOMBRE_CANAL_BOT[canal]}`,
        cuerpo: `${detalle}. Contestale desde la bandeja.`,
        enlace: `/bandeja/${c.id}`,
        contacto_id: c.id,
      }),
    error: (nodo, err, ctx) => logWorkflowError({ workflow: WORKFLOW, node: nodo, error: err, context: ctx }),
  };
}

// ── El turno ─────────────────────────────────────────────────────────────────────────

export type ResultadoTurno =
  | { estado: 'silencio'; motivo: MotivoSilencio | 'sin_contacto' }
  | { estado: 'no_toca'; motivo: 'llego_otro' | 'sin_pendientes' | 'solo_reaccion' | 'ya_atendido' | 'superado' | 'equipo_atiende' | 'no_requiere' }
  | { estado: 'contestado'; enviado: boolean; agente: string; texto: string; traspaso: IntencionTraspaso | null };

/**
 * Lo que escribió (o dijo) la persona en este turno, sin las notas del sistema: la
 * descripción de una foto está en español aunque el huésped escriba en inglés.
 */
export function palabrasDelHuesped(pendientes: FilaMensaje[], textos: string[]): string {
  return pendientes
    .map((f, i) => {
      const d = (f.datos ?? {}) as Record<string, unknown>;
      const transcrita = typeof d.transcripcion === 'string' ? d.transcripcion : /Transcripci[oó]n\]:\s*([\s\S]*)/i.exec(textos[i] ?? '')?.[1];
      return [f.contenido, transcrita].filter((x) => typeof x === 'string' && x.trim()).join('\n');
    })
    .join('\n');
}

const PROMPT_POR_DEFECTO = 'Eres el asistente de Natural Lodge Caño Negro, un lodge en Costa Rica. Respondé breve y con amabilidad.';

export async function atenderTurno(t: TurnoBot, d: Dependencias): Promise<ResultadoTurno> {
  const contactoId = t.contacto.id;

  // 1. Puertas, antes de esperar (lo barato primero).
  const puertas = async (c: Contacto): Promise<MotivoSilencio | null> => {
    const [encendido, canales] = await Promise.all([d.botEncendido(), d.canales()]);
    const desde = new Date(d.ahora() - VENTANA_ANTI_BUCLE_MS).toISOString();
    const recientes = encendido && canales[t.canal] ? await d.respuestasRecientes(contactoId, desde) : 0;
    return motivoSilencio({
      botEncendido: encendido,
      canales,
      canal: t.canal,
      etiquetas: c.etiquetas,
      pausadoHasta: c.bot_pausado_hasta,
      respuestasRecientes: recientes,
      ahora: d.ahora(),
    });
  };

  const primero = await puertas(t.contacto);
  if (primero) return { estado: 'silencio', motivo: primero };

  // 2. Ráfaga: esperar y ver si este mensaje es el último.
  const config = await d.config();
  const espera = Math.max(0, Math.min(120, Number(config.espera_segundos) || 0)) * 1000;
  if (espera > 0) await d.dormir(espera);

  const contacto = await d.contacto(contactoId);
  if (!contacto) return { estado: 'silencio', motivo: 'sin_contacto' };
  const segundo = await puertas(contacto);
  if (segundo) return { estado: 'silencio', motivo: segundo };

  const filas = await d.mensajes(contactoId);
  const rafaga = decidirRafaga(filas, t.actividadId, d.ahora());
  if (!rafaga.responder) return { estado: 'no_toca', motivo: rafaga.motivo };
  // Una persona del equipo le escribió hace poco: la conversación es suya (rafaga.ts).
  if (equipoAtiende(filas, d.ahora(), Number(config.silencio_tras_equipo_horas ?? 12))) return { estado: 'no_toca', motivo: 'equipo_atiende' };
  if (!(await d.reclamar(`zernio:${t.actividadId}`, contactoId))) return { estado: 'no_toca', motivo: 'ya_atendido' };

  // 3. El turno en texto y la memoria.
  const textos = await Promise.all(rafaga.pendientes.map((f) => d.textoDe(f)));
  const turno = unirPendientes(textos);
  const idsPendientes = new Set(rafaga.pendientes.map((f) => f.id));
  const anteriores = filas.filter((f) => !idsPendientes.has(f.id));
  const historial = armarMensajes(anteriores, turno, t.canal);
  const idioma = idiomaDeRespuesta(palabrasDelHuesped(rafaga.pendientes, textos), contacto.idioma);

  // 4. Ruteo.
  const [reserva, evento] = await Promise.all([d.reserva(contacto), d.evento()]);
  const decision = decideRoute({ message: turno, hasReservation: !!reserva, eventAgent: evento });

  // 5. Respuesta.
  let agente: string;
  let texto: string;
  let traspaso: IntencionTraspaso | null = null;
  let consulta: IntencionConsulta | null = null;
  let resultado: ResultadoAgente | null = null;

  if (decision.kind === 'escalation') {
    agente = 'escalamiento';
    texto = idioma === 'en' ? ESCALAMIENTO_EN : ESCALATION_RESPONSE;
    traspaso = { motivo: 'pidio_persona', resumen: '', urgente: false, via: 'escalamiento' };
  } else {
    agente = decision.agent;
    let prompt = await d.prompt(agente);
    if (!prompt) {
      await d.error('cargar_prompt', new Error(`Sin system_prompt para el agente "${agente}"`));
      prompt = PROMPT_POR_DEFECTO;
    }
    const datos = await d.datosContexto(contacto, {
      canal: t.canal,
      idioma,
      primeraVez: anteriores.length === 0,
      delEquipo: historial.delEquipo,
      reserva,
    });
    resultado = await d.agente({ promptAgente: prompt, contexto: armarContexto(datos), mensajes: conNotaDeIdioma(historial.mensajes, idioma) });
    if (resultado.error || !resultado.texto) {
      if (resultado.error) await d.error(`agente_${agente}`, new Error(resultado.error), { contactoId });
      texto = idioma === 'en' ? 'Sorry, I am having trouble answering right now. Could you try again in a moment?' : CHATBOT_FALLBACK_MESSAGE;
    } else {
      texto = resultado.texto;
      traspaso = resultado.traspaso;
      consulta = resultado.consulta;
      // Red de seguridad: prometió que el equipo lo contacta pero no llamó a la herramienta.
      if (!traspaso && prometeTraspaso(texto)) traspaso = { motivo: 'otro', resumen: '', urgente: false, via: 'promesa' };
    }
  }

  // 5b. El agente decidió no contestar (no_responder): nada sale. Queda en el registro para
  //     la revisión y, si es algo para el equipo, un aviso en la campana.
  if (resultado?.silencio) {
    await d.registrarLog({
      phone: contacto.telefono || `contacto:${contacto.id}`,
      contact_id: contacto.id,
      conversation_id: t.conversacionId,
      message_in: turno,
      message_out: '',
      enviado: false,
      canal: t.canal,
      has_reservation: !!reserva,
      agente_usado: 'sin_respuesta',
      transferir_a_ventas: false,
      detalle: { origen: 'zernio', actividad_entrada: t.actividadId, silencio: resultado.silencio, agente, idioma, uso: resultado.uso },
    });
    const { motivo, nota } = resultado.silencio;
    if (motivo === 'conversacion_del_equipo' || motivo === 'no_es_para_el_lodge') {
      await d.avisarSinRespuesta(contacto, t.canal, nota || `Escribió: ${turno.slice(0, 200)}`);
    }
    if (resultado.consulta && config.registrar_consultas) await d.consulta({ contacto, canal: t.canal, consulta: resultado.consulta });
    return { estado: 'no_toca', motivo: 'no_requiere' };
  }

  // 6. Mientras pensaba: ¿el equipo tomó la conversación, o la persona escribió otra vez?
  const ahoraContacto = await d.contacto(contactoId);
  if (!ahoraContacto || (await puertas(ahoraContacto))) return { estado: 'no_toca', motivo: 'superado' };
  const otra = decidirRafaga(await d.mensajes(contactoId), t.actividadId, d.ahora());
  if (!otra.responder && otra.motivo === 'llego_otro') return { estado: 'no_toca', motivo: 'superado' };

  // 7. Enviar.
  let enviado = false;
  let errorEnvio: string | null = null;
  let salidaId: string | null = null;
  try {
    const r = await d.enviar({ contactoId, canal: t.canal, texto, conversacionId: t.conversacionId, cuentaId: t.cuentaId });
    enviado = true;
    salidaId = r.actividadId;
  } catch (e) {
    errorEnvio = e instanceof Error ? e.message : String(e);
    await d.error('enviar', e, { contactoId, canal: t.canal });
  }

  // 8. Registro y acciones.
  await d.registrarLog({
    phone: contacto.telefono || `contacto:${contacto.id}`,
    contact_id: contacto.id,
    conversation_id: t.conversacionId,
    message_in: turno,
    message_out: texto,
    enviado,
    canal: t.canal,
    has_reservation: !!reserva,
    agente_usado: agente,
    transferir_a_ventas: !!traspaso && traspaso.via !== 'escalamiento',
    detalle: {
      origen: 'zernio',
      actividad_entrada: t.actividadId,
      actividad_salida: salidaId,
      mensajes_juntos: rafaga.pendientes.length,
      idioma,
      reserva: reserva?.id ?? null,
      traspaso,
      consulta,
      herramientas: resultado?.herramientas ?? [],
      uso: resultado?.uso ?? null,
      error_agente: resultado?.error ?? null,
      error_envio: errorEnvio,
      ...(resultado?.notas?.length ? { notas_quitadas: resultado.notas } : {}),
    },
  });

  if (!enviado) {
    await d.avisarFallo(contacto, t.canal, errorEnvio ? `No se pudo enviar (${errorEnvio})` : 'No se pudo enviar');
  } else {
    if (traspaso) {
      await d.traspaso({ contacto, canal: t.canal, intencion: traspaso, pausar: debePausar(traspaso, texto), config, ultimoMensaje: turno, claveUnica: `traspaso:${t.actividadId}` });
    }
    if (consulta && config.registrar_consultas) await d.consulta({ contacto, canal: t.canal, consulta });
    if (resultado?.error) await d.avisarFallo(contacto, t.canal, 'Claude falló y se le mandó el mensaje de disculpa');
  }

  return { estado: 'contestado', enviado, agente, texto, traspaso };
}
