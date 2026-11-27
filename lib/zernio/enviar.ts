import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { ErrorCrm, obtenerContacto, registrarActividad } from '@/lib/crm/contactos';
import { CANALES } from '@/lib/crm/tipos';
import { pausarAsistente } from '@/lib/bandeja/acciones';
import { cuentasDe, ErrorZernio, zernio, zernioConfigurado, type Obj } from './cliente';
import {
  cuerpoPlantilla,
  cuerposMensaje,
  errorDeEnvio,
  errorDePlantilla,
  fueraDeVentanaWhatsapp,
  idEnviado,
  LARGO_MAXIMO,
  llaveIdempotencia,
  MENSAJE_PLANTILLA,
} from './envio-logica';
import { externoMensaje } from './identidad';
import { leerPlantilla, ordenarPlantillas, textoConVariables, type PlantillaWhatsapp } from './plantillas-whatsapp';

// Envío de mensajes por la bandeja de Zernio (WhatsApp, Instagram, Messenger).
// Dueño: paquete 4 (Bandeja). Lo usan la bandeja del panel, el asistente IA (paquete 5) y
// las automatizaciones (paquete 6). Registra la actividad saliente en el historial y, si
// escribe una persona del equipo (autor = correo), pausa al asistente 12 h con ese contacto.
//
// Zernio: POST /v1/inbox/conversations/{id}/messages (texto y adjuntos dentro de la ventana)
// y POST /v1/inbox/conversations con templateName (plantillas de WhatsApp: abren la
// conversación o siguen la que ya existe).

export type CanalMensaje = 'whatsapp' | 'instagram' | 'messenger';

export interface EnvioMensaje {
  db: SupabaseClient;
  contactoId: string;
  canal: CanalMensaje;
  texto: string;
  /** Correo de quien escribe desde el panel, 'bot' o 'automatizacion'. */
  autor: string;
  /** Si no viene, se usa la conversación más reciente del contacto en ese canal. */
  conversacionId?: string;
  cuentaId?: string;
  /** URLs públicas (https) de archivos para adjuntar. */
  adjuntos?: string[];
}

interface FilaCanal {
  id: string;
  conversacion_id: string | null;
  cuenta_id: string | null;
  ultimo_entrante_at: string | null;
}

const esPersona = (autor: string) => autor.includes('@');

async function canalDelContacto(db: SupabaseClient, e: Pick<EnvioMensaje, 'contactoId' | 'canal' | 'conversacionId' | 'cuentaId'>): Promise<FilaCanal | null> {
  let q = db
    .from('contacto_canales')
    .select('id, conversacion_id, cuenta_id, ultimo_entrante_at')
    .eq('contacto_id', e.contactoId)
    .eq('proveedor', 'zernio')
    .eq('canal', e.canal)
    .not('conversacion_id', 'is', null);
  if (e.conversacionId) q = q.eq('conversacion_id', e.conversacionId);
  else if (e.cuentaId) q = q.eq('cuenta_id', e.cuentaId);
  const { data, error } = await q.order('ultimo_entrante_at', { ascending: false, nullsFirst: false }).order('updated_at', { ascending: false }).limit(1);
  if (error) throw new Error(`No se pudo leer el canal del contacto (${error.message})`);
  return (data?.[0] as FilaCanal | undefined) ?? null;
}

/**
 * Deja el saliente en el historial. Si el webhook de Zernio (message.sent) llegó primero y ya
 * lo guardó con el mismo id, esa fila se completa con el autor real en vez de duplicarla.
 */
async function registrarSaliente(
  db: SupabaseClient,
  a: { contactoId: string; canal: CanalMensaje; contenido: string | null; datos: Record<string, unknown>; autor: string; mensajeId: string | null },
): Promise<string> {
  const externo = a.mensajeId ? externoMensaje(a.mensajeId) : null;
  try {
    const act = await registrarActividad(db, {
      contacto_id: a.contactoId,
      tipo: a.canal,
      direccion: 'saliente',
      contenido: a.contenido,
      datos: { proveedor: 'zernio', ...a.datos },
      autor: a.autor,
      externo_id: externo,
    });
    return act.id;
  } catch (err) {
    if (!externo || !String((err as Error).message).includes('duplicate')) throw err;
    const { data, error } = await db.from('actividades').select('id, datos').eq('externo_id', externo).maybeSingle();
    if (error || !data) throw err;
    await db
      .from('actividades')
      .update({ autor: a.autor, contenido: a.contenido, datos: { ...(data.datos ?? {}), proveedor: 'zernio', ...a.datos } })
      .eq('id', data.id);
    return data.id as string;
  }
}

/** Envía el mensaje y devuelve el id de la actividad registrada. Lanza ErrorCrm con un mensaje claro. */
export async function enviarMensajeZernio(e: EnvioMensaje): Promise<{ actividadId: string }> {
  const texto = String(e.texto ?? '').trim();
  const adjuntos = (e.adjuntos ?? []).filter(Boolean);
  if (!texto && !adjuntos.length) throw new ErrorCrm('datos', 'Escribí el mensaje.');
  if (!(e.canal in LARGO_MAXIMO)) throw new ErrorCrm('datos', 'Canal inválido.');
  if (texto.length > LARGO_MAXIMO[e.canal]) {
    throw new ErrorCrm('datos', `El mensaje es muy largo para ${CANALES[e.canal]} (máximo ${LARGO_MAXIMO[e.canal]} caracteres).`);
  }
  if (!zernioConfigurado()) throw new ErrorCrm('conexion', 'Zernio no está configurado en el servidor (falta ZERNIO_API_KEY).');

  const fila = await canalDelContacto(e.db, e);
  const conversacionId = e.conversacionId ?? fila?.conversacion_id ?? null;
  const cuentaId = e.cuentaId ?? fila?.cuenta_id ?? null;
  if (!conversacionId || !cuentaId) {
    throw new ErrorCrm(
      'datos',
      e.canal === 'whatsapp'
        ? 'Este contacto todavía no tiene una conversación de WhatsApp. Para escribirle primero, enviá una plantilla aprobada.'
        : `Esta persona todavía no ha escrito por ${CANALES[e.canal]}: ahí solo se le puede responder a quien escribió primero.`,
    );
  }
  // WhatsApp: fuera de la ventana de 24 h ni se intenta (Meta lo rechaza igual).
  if (e.canal === 'whatsapp' && fila?.ultimo_entrante_at && fueraDeVentanaWhatsapp(fila.ultimo_entrante_at)) {
    throw new ErrorCrm('datos', MENSAJE_PLANTILLA);
  }

  const cuerpos = cuerposMensaje({ cuentaId, canal: e.canal, texto, adjuntos });
  let actividadId: string | null = null;
  for (const [i, cuerpo] of cuerpos.entries()) {
    let r: Obj;
    try {
      r = await zernio<Obj>(`/inbox/conversations/${encodeURIComponent(conversacionId)}/messages`, {
        method: 'POST',
        headers: { 'Idempotency-Key': llaveIdempotencia([e.contactoId, e.canal, conversacionId, JSON.stringify(cuerpo)]) },
        body: JSON.stringify(cuerpo),
      });
    } catch (err) {
      if (err instanceof ErrorZernio) {
        // Si ya salió el primero (el texto), el error del adjunto no tiene que esconderlo.
        if (actividadId) throw new ErrorCrm('datos', `El mensaje salió, pero un adjunto no: ${errorDeEnvio(err.estado, err.cuerpo, err.message, e.canal).message}`);
        throw errorDeEnvio(err.estado, err.cuerpo, err.message, e.canal);
      }
      throw err;
    }
    const id = await registrarSaliente(e.db, {
      contactoId: e.contactoId,
      canal: e.canal,
      contenido: (cuerpo.message as string | undefined) ?? null,
      datos: {
        conversacion: conversacionId,
        cuenta: cuentaId,
        entrega: 'enviado',
        ...(cuerpo.attachmentUrl ? { adjuntos: [cuerpo.attachmentUrl] } : {}),
      },
      autor: e.autor,
      mensajeId: idEnviado(r),
    });
    if (i === 0) actividadId = id;
  }

  // Alguien del equipo tomó la conversación: el asistente se pausa 12 h con esta persona.
  if (esPersona(e.autor)) await pausarAsistente(e.db, e.contactoId, e.autor).catch((err) => console.error('enviar: no se pudo pausar al asistente', err));
  return { actividadId: actividadId! };
}

// ── Plantillas de WhatsApp ──

/** Las plantillas de la línea de WhatsApp (aprobadas primero). Lanza ErrorCrm si no hay WhatsApp. */
export async function listarPlantillasWhatsApp(cuentaId?: string): Promise<{ cuentaId: string; plantillas: PlantillaWhatsapp[] }> {
  const cuenta = await cuentaWhatsapp(cuentaId);
  try {
    const r = await zernio<Obj>(`/whatsapp/templates?accountId=${encodeURIComponent(cuenta)}`);
    const lista: Obj[] = r?.templates ?? r?.data ?? [];
    return { cuentaId: cuenta, plantillas: ordenarPlantillas(lista.map(leerPlantilla)) };
  } catch (err) {
    if (err instanceof ErrorZernio) throw errorDePlantilla(err.estado, err.cuerpo, err.message);
    throw err;
  }
}

async function cuentaWhatsapp(cuentaId?: string | null): Promise<string> {
  if (!zernioConfigurado()) throw new ErrorCrm('conexion', 'Zernio no está configurado en el servidor (falta ZERNIO_API_KEY).');
  const cuentas = await cuentasDe('whatsapp');
  if (!cuentas.length) throw new ErrorCrm('conexion', 'WhatsApp todavía no está conectado en Zernio.');
  if (cuentaId) {
    if (!cuentas.some((c) => c.id === cuentaId)) throw new ErrorCrm('datos', 'Esa línea de WhatsApp ya no está conectada.');
    return cuentaId;
  }
  return cuentas[0].id;
}

export interface EnvioPlantilla {
  db: SupabaseClient;
  contactoId: string;
  /** Nombre e idioma de la plantilla aprobada en Meta. */
  nombre: string;
  idioma: string;
  /** Un valor por variable, en orden ({{1}}, {{2}}…). */
  parametros: string[];
  autor: string;
  /** Línea de WhatsApp (cuenta de Zernio). Por defecto, la de su conversación o la primera. */
  cuentaId?: string;
}

/**
 * Envía una plantilla aprobada de WhatsApp. Abre la conversación si no existía (o sigue la
 * que ya hay) y la enlaza al contacto: cuando conteste, su mensaje cae acá mismo.
 */
export async function enviarPlantillaWhatsApp(e: EnvioPlantilla): Promise<{ actividadId: string; conversacionId: string | null }> {
  const contacto = await obtenerContacto(e.db, e.contactoId);
  if (!contacto) throw new ErrorCrm('no_encontrado', 'Ese contacto no existe.');
  const numero = (contacto.telefono ?? '').replace(/\D/g, '');
  if (numero.length < 8) throw new ErrorCrm('datos', 'Este contacto no tiene un teléfono válido para WhatsApp.');

  const fila = e.cuentaId ? null : await canalDelContacto(e.db, { contactoId: e.contactoId, canal: 'whatsapp' });
  const cuenta = await cuentaWhatsapp(e.cuentaId ?? fila?.cuenta_id ?? null);

  // Se vuelve a leer la plantilla: tiene que estar aprobada y con los datos completos.
  const { plantillas } = await listarPlantillasWhatsApp(cuenta);
  const plantilla = plantillas.find((p) => p.nombre === e.nombre && p.idioma === e.idioma);
  if (!plantilla) throw new ErrorCrm('datos', 'Esa plantilla ya no existe en esta línea de WhatsApp.');
  if (plantilla.estado !== 'APPROVED') throw new ErrorCrm('datos', 'Esa plantilla todavía no está aprobada por Meta.');
  const parametros = (e.parametros ?? []).slice(0, plantilla.variables).map((x) => String(x ?? '').trim());
  if (parametros.length < plantilla.variables || parametros.some((x) => !x)) throw new ErrorCrm('datos', 'Llená todos los datos de la plantilla.');

  let r: Obj;
  try {
    r = await zernio<Obj>('/inbox/conversations', {
      method: 'POST',
      headers: { 'Idempotency-Key': llaveIdempotencia([e.contactoId, cuenta, plantilla.nombre, plantilla.idioma, ...parametros]) },
      body: JSON.stringify(cuerpoPlantilla({ cuentaId: cuenta, telefono: numero, nombre: plantilla.nombre, idioma: plantilla.idioma, parametros })),
    });
  } catch (err) {
    if (err instanceof ErrorZernio) throw errorDePlantilla(err.estado, err.cuerpo, err.message);
    throw err;
  }
  const datos = (r?.data ?? r ?? {}) as Obj;
  const conversacionId = datos.conversationId ? String(datos.conversationId) : null;

  if (conversacionId) {
    const { data: ya } = await e.db
      .from('contacto_canales')
      .select('id')
      .eq('proveedor', 'zernio')
      .eq('canal', 'whatsapp')
      .eq('contacto_id', contacto.id)
      .eq('cuenta_id', cuenta)
      .limit(1);
    const { error } = ya?.[0]
      ? await e.db.from('contacto_canales').update({ conversacion_id: conversacionId }).eq('id', ya[0].id)
      : await e.db.from('contacto_canales').upsert(
          {
            contacto_id: contacto.id,
            canal: 'whatsapp',
            proveedor: 'zernio',
            externo_id: `${cuenta}:${numero}`,
            conversacion_id: conversacionId,
            cuenta_id: cuenta,
            nombre: [contacto.nombre, contacto.apellidos].filter(Boolean).join(' ') || null,
          },
          { onConflict: 'proveedor,canal,externo_id' },
        );
    if (error) console.error('enviar: no se pudo enlazar la conversación de WhatsApp', error);
  }

  const actividadId = await registrarSaliente(e.db, {
    contactoId: contacto.id,
    canal: 'whatsapp',
    contenido: textoConVariables(plantilla, parametros),
    datos: { conversacion: conversacionId, cuenta, entrega: 'enviado', plantilla: { nombre: plantilla.nombre, idioma: plantilla.idioma } },
    autor: e.autor,
    mensajeId: idEnviado(r),
  });
  if (esPersona(e.autor)) await pausarAsistente(e.db, contacto.id, e.autor).catch((err) => console.error('enviar: no se pudo pausar al asistente', err));
  return { actividadId, conversacionId };
}
