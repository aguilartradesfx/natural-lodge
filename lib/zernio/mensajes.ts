import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Obj } from './cliente';
import {
  buscarExistente,
  nombreCompleto,
  normalizarTelefono,
  notificar,
  obtenerContacto,
  partirNombre,
  registrarActividad,
  registrarLead,
} from '@/lib/crm/contactos';
import { CANALES, type Contacto } from '@/lib/crm/tipos';
import { leerAjuste } from '@/lib/ajustes';
import { atenderConBot } from '@/lib/bot/atender';
import { resolveTranscribeConfig, transcribeAudio } from '@/lib/transcribe';
import { pausarAsistente } from '@/lib/bandeja/acciones';
import { BUCKET_ADJUNTOS, guardarAdjunto, type AdjuntoGuardado } from './adjuntos';
import { ENVIADO_POR_APP_AUTOMATICA, esTextoDeAusencia, respuestaAutomaticaDeLaApp } from './respuestas-automaticas';
import { numerosDelEquipo } from '@/lib/bot/avisos';
import {
  autorDeSaliente,
  coincidenciasExactas,
  conversacionYCuenta,
  correoDelEvento,
  escaparLike,
  esEventoCorreo,
  externoDelCanal,
  externoMensaje,
  fechaDelMensaje,
  hayQueAvisar,
  idMensaje,
  motivoPausa,
  origenSaliente,
  participanteDe,
  pausaPorSaliente,
  resumenMensaje,
  stickerDe,
  textoDelMensaje,
  type CanalChat,
  type Participante,
} from './identidad';

// Mensajes de WhatsApp, Instagram y Messenger por Zernio (eventos message.*).
//
// message.received / message.sent → el mensaje queda en el historial del contacto (se crea
// si es nuevo y se enlaza su canal en contacto_canales), los adjuntos se bajan al bucket
// privado, las notas de voz se transcriben, se avisa en la campana y el turno pasa al
// asistente (atenderConBot). Si alguien del equipo escribió desde la app del teléfono o la
// bandeja de Zernio, el asistente se pausa 12 h con esa persona.
// message.delivered / read / failed → el estado de entrega del saliente.
// Un correo (Gmail/Outlook/IMAP) se guarda como actividad 'correo' entrante y nada más.
//
// La sincronización (sincronizar.ts) usa el mismo camino con `sincronizando: true`: sin
// avisos, sin asistente, sin pausar y sin transcribir.

export type ResultadoMensaje = 'procesado' | 'ignorado' | 'duplicado';

export interface OpcionesMensaje {
  /** Importación de historial: no avisa, no llama al asistente, no pausa, no transcribe. */
  sincronizando?: boolean;
  /** Reproceso manual desde Conexiones: guarda todo, pero sin avisos ni asistente. */
  reproceso?: boolean;
  /** Pruebas: no esperar al registro de nuestros propios envíos. */
  sinEspera?: boolean;
}

export async function procesarEventoMensaje(db: SupabaseClient, evento: Obj): Promise<'procesado' | 'ignorado' | 'duplicado'> {
  return procesarMensaje(db, evento);
}

export async function procesarMensaje(db: SupabaseClient, evento: Obj, opts: OpcionesMensaje = {}): Promise<ResultadoMensaje> {
  const tipo = String(evento.event ?? '');
  if (tipo === 'message.delivered' || tipo === 'message.read' || tipo === 'message.failed') return actualizarEntrega(db, evento);
  if (tipo !== 'message.received' && tipo !== 'message.sent') return 'ignorado';
  if (esEventoCorreo(evento)) return tipo === 'message.received' ? guardarCorreo(db, evento) : 'ignorado';
  return guardarMensajeChat(db, evento, opts);
}

// ── Chat (WhatsApp, Instagram, Messenger) ──

async function existeExterno(db: SupabaseClient, externo: string): Promise<boolean> {
  const { data, error } = await db.from('actividades').select('id').eq('externo_id', externo).maybeSingle();
  if (error) throw new Error(`No se pudo revisar el mensaje (${error.message})`);
  return !!data;
}

async function guardarMensajeChat(db: SupabaseClient, evento: Obj, opts: OpcionesMensaje): Promise<ResultadoMensaje> {
  const m = (evento.message ?? {}) as Obj;
  if (m.isDeleted) return 'ignorado';
  const p = participanteDe(evento);
  if (!p) return 'ignorado';
  const id = idMensaje(evento);
  if (!id) return 'ignorado';
  const externo = externoMensaje(id);
  if (await existeExterno(db, externo)) return 'duplicado';

  const entrante = m.direction === 'incoming';
  // El WhatsApp de alguien del equipo (coordinación, respuestas a los avisos): la conversación
  // se guarda igual (el equipo también la sigue en la bandeja), pero sin avisos ni asistente.
  const delEquipo = p.canal === 'whatsapp' && entrante && (await esDelEquipo(db, p.telefono));

  // Algo que mandamos nosotros por el API (panel, asistente, automatizaciones): el envío lo
  // registra enviar.ts. Se le da un momento para que lo haga y no quede repetido.
  if (!entrante && origenSaliente(m) === 'api' && !opts.sincronizando && !opts.sinEspera) {
    await new Promise((ok) => setTimeout(ok, 4000));
    if (await existeExterno(db, externo)) return 'duplicado';
  }

  const encontrado = await contactoDelParticipante(db, p, evento, { crear: entrante || !!p.telefono });
  if (!encontrado) return 'ignorado';
  const { contacto, nuevo, canalId } = encontrado;
  const { conversacionId, cuentaId } = conversacionYCuenta(evento);
  const ocurrio = fechaDelMensaje(evento);
  const texto = textoDelMensaje(m);
  const standby = evento.metadata?.standby === true;

  // El eco de lo que mandamos (en Instagram y Messenger el id del eco no siempre coincide con
  // el que devolvió el envío) o, al sincronizar, un mensaje que ya vino de GHL con otro id.
  if (texto && (!entrante || opts.sincronizando)) {
    const igual = await mismoMensaje(db, contacto.id, p.canal, entrante ? 'entrante' : 'saliente', texto, ocurrio, entrante ? 2 * 60_000 : 5 * 60_000);
    if (igual) {
      if (!igual.externo_id) await db.from('actividades').update({ externo_id: externo }).eq('id', igual.id);
      return 'duplicado';
    }
  }

  const origen = entrante ? null : origenSaliente(m);
  // El mensaje de ausencia o de bienvenida que manda sola la app del teléfono no lo escribió
  // nadie del equipo: ni pausa al asistente ni cuenta como que el equipo atiende.
  const automaticaApp = origen === 'app' && (await salioSoloDeLaApp(db, contacto.id, texto, ocurrio));
  const sticker = entrante ? stickerDe(m.attachments) : null;
  let actividad;
  try {
    actividad = await registrarActividad(db, {
      contacto_id: contacto.id,
      tipo: p.canal,
      direccion: entrante ? 'entrante' : 'saliente',
      contenido: texto,
      datos: {
        proveedor: 'zernio',
        conversacion: conversacionId,
        cuenta: cuentaId,
        ...(m.id && m.id !== id ? { zernio_id: String(m.id) } : {}),
        ...(origen ? { enviado_por: automaticaApp ? ENVIADO_POR_APP_AUTOMATICA : origen } : {}),
        ...(standby ? { standby: true } : {}),
        ...(m.isStoryMention ? { mencion_historia: true } : {}),
        ...(sticker ? { sticker } : {}),
        ...(opts.sincronizando ? { sincronizado: true } : {}),
      },
      autor: entrante ? null : automaticaApp ? 'automatizacion' : autorDeSaliente(m),
      externo_id: externo,
      ocurrio_at: ocurrio,
    });
  } catch (e) {
    // Dos entregas del mismo evento casi juntas: la otra ya lo guardó.
    if (String((e as Error).message).includes('duplicate')) return 'duplicado';
    throw e;
  }

  // Los adjuntos se bajan después de guardar el mensaje: si tardan o fallan, el mensaje ya quedó.
  const { adjuntos, transcripcion } = await bajarAdjuntos(db, m, p.canal, entrante && !opts.sincronizando);
  if (adjuntos.privados.length || adjuntos.externos.length || transcripcion) {
    const { error } = await db
      .from('actividades')
      .update({
        datos: {
          ...(actividad.datos ?? {}),
          ...(adjuntos.privados.length ? { adjuntos_privados: adjuntos.privados } : {}),
          ...(adjuntos.externos.length ? { adjuntos: adjuntos.externos } : {}),
          ...(transcripcion ? { transcripcion } : {}),
        },
        ...(transcripcion && !texto ? { contenido: `🎤 ${transcripcion}` } : {}),
      })
      .eq('id', actividad.id);
    if (error) console.error('zernio: no se pudieron guardar los adjuntos en la actividad', error);
  }

  // Alguien del equipo le escribió desde la app del teléfono o desde la bandeja de Zernio:
  // el asistente se pausa 12 h con esta persona. La sincronización no pausa a nadie.
  if (!entrante && !opts.sincronizando && !automaticaApp && pausaPorSaliente(m, ocurrio)) {
    await pausarAsistente(db, contacto.id, motivoPausa(m, p.canal)).catch((e) => console.error('zernio: no se pudo pausar al asistente', e));
  }

  if (!entrante) return 'procesado';

  await db
    .from('contacto_canales')
    .update({ ultimo_entrante_at: ocurrio })
    .eq('id', canalId)
    .or(`ultimo_entrante_at.is.null,ultimo_entrante_at.lt."${ocurrio}"`);

  if (opts.sincronizando || opts.reproceso || delEquipo) return 'procesado';

  if (nuevo || hayQueAvisar({ nuevo, anteriorEntrante: await entranteAnterior(db, contacto.id, ocurrio, actividad.id), ocurrio })) {
    const nombre = nombreCompleto(contacto);
    const resumen = resumenMensaje(texto, adjuntos.privados, transcripcion);
    await notificar(db, {
      tipo: 'mensaje',
      titulo: nuevo ? `Nuevo contacto por ${CANALES[p.canal]}: ${nombre}` : `${nombre} escribió por ${CANALES[p.canal]}`,
      cuerpo: resumen,
      enlace: `/bandeja/${contacto.id}`,
      contacto_id: contacto.id,
    });
  }

  // El turno pasa al asistente (paquete 5 decide si contesta). Un hilo en standby lo atiende
  // otra app (Meta Business Agent, ManyChat…): no se le pasa.
  const conAlgo = !!texto || !!transcripcion || (Array.isArray(m.attachments) && m.attachments.length > 0);
  if (!standby && conAlgo && conversacionId && cuentaId) {
    try {
      const fresco = (await obtenerContacto(db, contacto.id)) ?? contacto;
      await atenderConBot({ db, contacto: fresco, canal: p.canal, actividadId: actividad.id, conversacionId, cuentaId });
    } catch (e) {
      console.error('zernio: el asistente no pudo atender el mensaje', e);
    }
  }
  return 'procesado';
}

/**
 * Teléfonos del equipo (tabla equipo y avisos por WhatsApp): sus mensajes no son de clientes y
 * el bot no les contesta. Salvo los marcados "para probar" en /bot → Ajustes.
 */
async function esDelEquipo(db: SupabaseClient, telefono: string | null): Promise<boolean> {
  if (!telefono) return false;
  const [{ data }, avisos, config] = await Promise.all([
    db.from('equipo').select('telefono').not('telefono', 'is', null),
    leerAjuste(db, 'avisos_equipo'),
    leerAjuste(db, 'bot_config'),
  ]);
  const equipo = ((data ?? []) as { telefono: string | null }[]).map((e) => e.telefono);
  // Los números sueltos de Sistema → Avisos (Recepción…) también son internos, aunque estén apagados.
  const numeros = (avisos.numeros ?? []).map((n) => n.telefono);
  return numerosDelEquipo(equipo, numeros, config.telefonos_prueba ?? []).has(normalizarTelefono(telefono) ?? telefono);
}

async function mismoMensaje(
  db: SupabaseClient,
  contactoId: string,
  canal: CanalChat,
  direccion: 'entrante' | 'saliente',
  texto: string,
  ocurrio: string,
  ventanaMs: number,
): Promise<{ id: string; externo_id: string | null } | null> {
  const t = Date.parse(ocurrio);
  const { data, error } = await db
    .from('actividades')
    .select('id, externo_id')
    .eq('contacto_id', contactoId)
    .eq('tipo', canal)
    .eq('direccion', direccion)
    .eq('contenido', texto)
    .gte('ocurrio_at', new Date(t - ventanaMs).toISOString())
    .lte('ocurrio_at', new Date(t + ventanaMs).toISOString())
    .limit(1);
  if (error) throw new Error(`No se pudo revisar el eco (${error.message})`);
  return (data?.[0] as { id: string; externo_id: string | null } | undefined) ?? null;
}

const NINGUN_ID = '00000000-0000-0000-0000-000000000000';

/**
 * ¿Este saliente de la app del teléfono lo mandó la app sola? (respuestas-automaticas.ts).
 * Los dos eventos (el mensaje de la persona y la respuesta automática, 1 a 4 s después) llegan
 * casi juntos: si el de la persona todavía no quedó guardado, se espera un momento y se vuelve
 * a mirar una vez.
 */
async function salioSoloDeLaApp(db: SupabaseClient, contactoId: string, texto: string | null, ocurrio: string): Promise<boolean> {
  if (esTextoDeAusencia(texto)) return true;
  const mirar = async () => {
    const ultimo = await entranteAnterior(db, contactoId, ocurrio, NINGUN_ID);
    return respuestaAutomaticaDeLaApp(texto, ultimo ? Date.parse(ocurrio) - Date.parse(ultimo) : null);
  };
  if (await mirar()) return true;
  if (Date.now() - Date.parse(ocurrio) > 60_000) return false;
  await new Promise((ok) => setTimeout(ok, 3000));
  return mirar();
}

async function entranteAnterior(db: SupabaseClient, contactoId: string, antesDe: string, sinId: string): Promise<string | null> {
  const { data } = await db
    .from('actividades')
    .select('ocurrio_at')
    .eq('contacto_id', contactoId)
    .eq('direccion', 'entrante')
    .neq('id', sinId)
    .lte('ocurrio_at', antesDe)
    .order('ocurrio_at', { ascending: false })
    .limit(1);
  return (data?.[0]?.ocurrio_at as string | undefined) ?? null;
}

async function bajarAdjuntos(
  db: SupabaseClient,
  m: Obj,
  canal: CanalChat,
  transcribir: boolean,
): Promise<{ adjuntos: { privados: AdjuntoGuardado[]; externos: string[] }; transcripcion: string | null }> {
  const privados: AdjuntoGuardado[] = [];
  const externos: string[] = [];
  let transcripcion: string | null = null;
  for (const a of (Array.isArray(m.attachments) ? m.attachments : []) as Obj[]) {
    const g = await guardarAdjunto(db, a, canal);
    if (!g) {
      // No se pudo bajar: queda el enlace original mientras dure.
      const url = a.url ?? a.payload?.url;
      if (typeof url === 'string' && /^https?:\/\//.test(url)) externos.push(url);
      continue;
    }
    privados.push(g.info);
    if (transcribir && !transcripcion && g.info.tipo.startsWith('audio/') && resolveTranscribeConfig()) {
      transcripcion = await transcribirGuardado(db, g.info.path);
    }
  }
  return { adjuntos: { privados, externos }, transcripcion };
}

/** Nota de voz → texto, con lib/transcribe.ts y un enlace firmado de 5 minutos. Nunca lanza. */
async function transcribirGuardado(db: SupabaseClient, path: string): Promise<string | null> {
  try {
    const { data, error } = await db.storage.from(BUCKET_ADJUNTOS).createSignedUrl(path, 300);
    if (error || !data?.signedUrl) return null;
    const t = await transcribeAudio(data.signedUrl);
    return t && t !== 'No se pudo transcribir el audio' ? t : null;
  } catch (e) {
    console.error('zernio: no se pudo transcribir la nota de voz', e);
    return null;
  }
}

// ── Quién es la persona ──

interface Encontrado {
  contacto: Contacto;
  nuevo: boolean;
  canalId: string;
}

async function filaCanal(db: SupabaseClient, filtro: (q: ReturnType<typeof consultaCanal>) => ReturnType<typeof consultaCanal>) {
  const { data, error } = await filtro(consultaCanal(db)).order('updated_at', { ascending: false }).limit(1);
  if (error) throw new Error(`No se pudo buscar el canal (${error.message})`);
  return (data?.[0] as { id: string; contacto_id: string } | undefined) ?? null;
}

function consultaCanal(db: SupabaseClient) {
  return db.from('contacto_canales').select('id, contacto_id').eq('proveedor', 'zernio');
}

/**
 * El contacto de la persona que escribe, con su canal enlazado. Orden: la conversación ya
 * conocida (así un saliente nunca cae en otro contacto) → el id de la persona en ese canal →
 * su número (WhatsApp) o su @usuario / nombre exacto entre los importados de GHL (Instagram y
 * Messenger) → contacto nuevo con origen = canal. Exportada para la sincronización.
 */
export async function contactoDelParticipante(
  db: SupabaseClient,
  p: Participante,
  evento: Obj,
  o: { crear: boolean },
): Promise<Encontrado | null> {
  const { conversacionId, cuentaId } = conversacionYCuenta(evento);
  const externo = externoDelCanal(p, cuentaId);

  let fila = conversacionId ? await filaCanal(db, (q) => q.eq('canal', p.canal).eq('conversacion_id', conversacionId)) : null;
  if (!fila && p.externoId) fila = await filaCanal(db, (q) => q.eq('canal', p.canal).eq('externo_id', externo));

  if (fila) {
    const contacto = await obtenerContacto(db, fila.contacto_id);
    if (contacto) {
      await db
        .from('contacto_canales')
        .update({
          ...(conversacionId ? { conversacion_id: conversacionId } : {}),
          ...(cuentaId ? { cuenta_id: cuentaId } : {}),
          ...(p.nombre ? { nombre: p.nombre } : {}),
          ...(p.foto ? { foto: p.foto } : {}),
          ...(p.usuario ? { usuario: p.usuario } : {}),
        })
        .eq('id', fila.id);
      return { contacto, nuevo: false, canalId: fila.id };
    }
  }
  if (!p.externoId) return null;

  let contacto: Contacto | null = null;
  let nuevo = false;
  const { nombre, apellidos } = partirNombre(p.nombre ?? p.usuario);

  if (p.canal === 'whatsapp') {
    // La misma persona escribiendo a la otra línea.
    const otraLinea = await filaCanal(db, (q) => q.eq('canal', 'whatsapp').like('externo_id', `%:${escaparLike(p.externoId)}`));
    if (otraLinea) contacto = await obtenerContacto(db, otraLinea.contacto_id);
    if (!contacto && p.telefono) {
      if (o.crear) ({ contacto, nuevo } = await registrarLead(db, { nombre, apellidos, telefono: p.telefono, origen: 'whatsapp' }));
      else contacto = await buscarExistente(db, { telefono: p.telefono });
    }
  } else {
    contacto = await porUsuarioONombre(db, p);
    if (!contacto && o.crear) ({ contacto, nuevo } = await registrarLead(db, { nombre, apellidos, origen: p.canal }));
  }
  if (!contacto) return null;

  // Si dos mensajes llegan juntos, los dos pueden llegar hasta acá: el canal se inserta sin
  // pisar, gana el primero y el contacto que sobró (recién creado y sin historial) se borra.
  const { error: e1 } = await db.from('contacto_canales').upsert(
    {
      contacto_id: contacto.id,
      canal: p.canal,
      proveedor: 'zernio',
      externo_id: externo,
      conversacion_id: conversacionId,
      cuenta_id: cuentaId,
      nombre: p.nombre,
      usuario: p.usuario,
      foto: p.foto,
    },
    { onConflict: 'proveedor,canal,externo_id', ignoreDuplicates: true },
  );
  if (e1) throw new Error(`No se pudo enlazar el canal (${e1.message})`);
  const ganador = await filaCanal(db, (q) => q.eq('canal', p.canal).eq('externo_id', externo));
  if (!ganador) throw new Error('No se pudo leer el canal recién enlazado');
  if (ganador.contacto_id !== contacto.id) {
    if (nuevo) await db.from('contactos').delete().eq('id', contacto.id);
    const otro = await obtenerContacto(db, ganador.contacto_id);
    if (!otro) throw new Error('El contacto del canal desapareció');
    return { contacto: otro, nuevo: false, canalId: ganador.id };
  }
  return { contacto, nuevo, canalId: ganador.id };
}

/**
 * Instagram y Messenger no traen teléfono. Es la misma persona si: (1) ya tenemos ese
 * @usuario en ese canal (quien comentó y ahora escribe por DM), o (2) hay exactamente UN
 * contacto importado de GHL con ese nombre (o con el @usuario como nombre), con historial en
 * ese canal y sin otro canal de Zernio enlazado ahí. Si hay dudas, no se adivina.
 */
async function porUsuarioONombre(db: SupabaseClient, p: Participante): Promise<Contacto | null> {
  if (p.usuario) {
    const { data } = await db
      .from('contacto_canales')
      .select('contacto_id')
      .eq('canal', p.canal)
      .ilike('usuario', escaparLike(p.usuario))
      .limit(1);
    if (data?.[0]) {
      const c = await obtenerContacto(db, data[0].contacto_id as string);
      if (c) return c;
    }
  }
  const prefijos = [...new Set([p.nombre, p.usuario].map((x) => String(x ?? '').trim().split(/\s+/)[0]).filter((x) => x.length >= 2))];
  if (!prefijos.length) return null;
  const candidatos: Contacto[] = [];
  for (const pre of prefijos) {
    const { data, error } = await db.from('contactos').select('*').not('ghl_id', 'is', null).ilike('nombre', `${escaparLike(pre)}%`).limit(40);
    if (error) throw new Error(`No se pudo buscar por nombre (${error.message})`);
    candidatos.push(...((data ?? []) as Contacto[]));
  }
  const iguales = coincidenciasExactas(candidatos, p);
  if (!iguales.length) return null;
  const conHistorial: Contacto[] = [];
  for (const c of iguales.slice(0, 5)) {
    const [{ data: hist }, { data: ya }] = await Promise.all([
      db.from('actividades').select('id').eq('contacto_id', c.id).eq('tipo', p.canal).limit(1),
      db.from('contacto_canales').select('id').eq('contacto_id', c.id).eq('canal', p.canal).eq('proveedor', 'zernio').limit(1),
    ]);
    if (hist?.length && !ya?.length) conHistorial.push(c);
  }
  return conHistorial.length === 1 ? conHistorial[0] : null;
}

// ── Estado de entrega de lo que mandamos ──

const ORDEN_ENTREGA: Record<string, number> = { enviado: 0, entregado: 1, leido: 2, fallido: 3 };

async function actualizarEntrega(db: SupabaseClient, evento: Obj): Promise<ResultadoMensaje> {
  const m = (evento.message ?? {}) as Obj;
  const ids = [m.platformMessageId, m.id, evento.messageId].filter(Boolean).map((x) => externoMensaje(String(x)));
  if (!ids.length) return 'ignorado';
  const { data, error } = await db.from('actividades').select('id, datos').in('externo_id', ids).limit(1);
  if (error) throw new Error(`No se pudo buscar el mensaje (${error.message})`);
  const fila = data?.[0] as { id: string; datos: Record<string, unknown> } | undefined;
  if (!fila) return 'ignorado';
  const estado = evento.event === 'message.failed' ? 'fallido' : evento.event === 'message.read' ? 'leido' : 'entregado';
  const actual = String(fila.datos?.entrega ?? 'enviado');
  if (estado !== 'fallido' && (ORDEN_ENTREGA[actual] ?? 0) >= ORDEN_ENTREGA[estado]) return 'duplicado';
  const motivo = m.error?.message ?? m.deliveryError?.message ?? m.errorMessage ?? evento.error?.message ?? (typeof m.error === 'string' ? m.error : null);
  const { error: e2 } = await db
    .from('actividades')
    .update({ datos: { ...(fila.datos ?? {}), entrega: estado, ...(estado === 'fallido' && motivo ? { error_entrega: String(motivo).slice(0, 500) } : {}) } })
    .eq('id', fila.id);
  if (e2) throw new Error(`No se pudo guardar la entrega (${e2.message})`);
  return 'procesado';
}

// ── Correo entrante (buzón conectado en Zernio) ──

async function guardarCorreo(db: SupabaseClient, evento: Obj): Promise<ResultadoMensaje> {
  const m = (evento.message ?? {}) as Obj;
  const id = idMensaje(evento);
  if (!id) return 'ignorado';
  const externo = externoMensaje(id);
  if (await existeExterno(db, externo)) return 'duplicado';
  const c = correoDelEvento(evento);
  if (!c.email) return 'ignorado';
  const { nombre, apellidos } = partirNombre(c.nombre);
  const { contacto } = await registrarLead(db, { email: c.email, nombre, apellidos, origen: 'correo' });
  const { conversacionId, cuentaId } = conversacionYCuenta(evento);
  try {
    await registrarActividad(db, {
      contacto_id: contacto.id,
      tipo: 'correo',
      direccion: 'entrante',
      contenido: textoDelMensaje(m),
      datos: { proveedor: 'zernio', asunto: c.asunto, conversacion: conversacionId, cuenta: cuentaId, de: c.email },
      autor: null,
      externo_id: externo,
      ocurrio_at: fechaDelMensaje(evento),
    });
  } catch (e) {
    if (String((e as Error).message).includes('duplicate')) return 'duplicado';
    throw e;
  }
  return 'procesado';
}
