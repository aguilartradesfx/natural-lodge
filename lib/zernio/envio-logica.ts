// Lógica pura del envío por Zernio: el cuerpo de cada llamada, la llave de idempotencia y la
// traducción de los errores del API a mensajes claros en español. Sin red: se prueba sola
// (envio-logica.test.ts). La usa enviar.ts.

import { createHash } from 'node:crypto';
import { ErrorCrm } from '@/lib/crm/contactos';
import { CANALES } from '@/lib/crm/tipos';
import { nombreDeUrl, tipoEnvio } from './adjuntos-tipos';
import type { CanalChat } from './identidad';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Obj = Record<string, any>;

/** Largo máximo de un mensaje por canal (Instagram corta en 1000). */
export const LARGO_MAXIMO: Record<CanalChat, number> = { whatsapp: 4096, instagram: 1000, messenger: 2000 };

export const VENTANA_WHATSAPP_MS = 24 * 3600_000;

/**
 * Cuerpos de POST /inbox/conversations/{id}/messages. Un mensaje lleva texto y, como mucho,
 * un adjunto: con varios adjuntos se manda uno por mensaje (el texto va con el primero).
 */
export function cuerposMensaje(o: { cuentaId: string; canal: CanalChat; texto: string; adjuntos?: string[] }): Obj[] {
  const texto = o.texto.trim();
  const adjuntos = (o.adjuntos ?? []).filter((u) => /^https:\/\//i.test(u));
  if (!adjuntos.length) return [{ accountId: o.cuentaId, message: texto }];
  return adjuntos.map((url, i) => {
    const tipo = tipoEnvio(url);
    return {
      accountId: o.cuentaId,
      ...(i === 0 && texto ? { message: texto } : {}),
      attachmentUrl: url,
      attachmentType: tipo,
      ...(o.canal === 'whatsapp' && tipo === 'file' ? { attachmentName: nombreDeUrl(url) } : {}),
    };
  });
}

/** POST /inbox/conversations: abre (o retoma) la conversación de WhatsApp con una plantilla. */
export function cuerpoPlantilla(o: { cuentaId: string; telefono: string; nombre: string; idioma: string; parametros: string[] }): Obj {
  return {
    accountId: o.cuentaId,
    // Dígitos con código de país, sin "+".
    participantId: o.telefono.replace(/\D/g, ''),
    templateName: o.nombre,
    templateLanguage: o.idioma,
    ...(o.parametros.length ? { templateParams: o.parametros } : {}),
  };
}

/**
 * Misma llave para el mismo mensaje en el mismo minuto: un doble clic o un reintento no lo
 * manda dos veces (Zernio devuelve la primera respuesta).
 */
export function llaveIdempotencia(partes: (string | number | null | undefined)[], ahora = Date.now()): string {
  return createHash('sha256')
    .update([...partes.map((x) => String(x ?? '')), Math.floor(ahora / 60_000)].join('|'))
    .digest('hex');
}

/** El id del mensaje enviado según la respuesta de Zernio. */
export function idEnviado(r: Obj | null | undefined): string | null {
  const d = (r?.data ?? r ?? {}) as Obj;
  const id = d.messageId ?? d.messageIds?.[0] ?? d.id ?? null;
  return id ? String(id) : null;
}

/** WhatsApp: ¿pasaron más de 24 h desde el último mensaje de la persona? */
export function fueraDeVentanaWhatsapp(ultimoEntrante: string | null | undefined, ahora = Date.now()): boolean {
  if (!ultimoEntrante) return true;
  return ahora - Date.parse(ultimoEntrante) > VENTANA_WHATSAPP_MS;
}

export const MENSAJE_PLANTILLA =
  'Pasaron más de 24 horas desde el último mensaje de esta persona: WhatsApp solo deja escribirle con una plantilla aprobada. Usá "Enviar plantilla".';

function textoDelError(cuerpo: unknown, mensaje: string): { codigo: string; texto: string } {
  const c = (cuerpo ?? {}) as Obj;
  const err = (typeof c.error === 'object' && c.error) || {};
  const codigo = String(c.code ?? err.code ?? c.errorCode ?? c.platformError?.code ?? '').toUpperCase();
  const texto = [mensaje, typeof c.error === 'string' ? c.error : err.message, c.message, c.platformError?.message, c.details]
    .filter((x) => typeof x === 'string')
    .join(' · ');
  return { codigo, texto };
}

/**
 * Traduce un error de Zernio al enviar. `estado`: el HTTP de Zernio (0 = no llegó a
 * responder). Devuelve el ErrorCrm que hay que lanzar.
 */
export function errorDeEnvio(estado: number, cuerpo: unknown, mensaje: string, canal: CanalChat): ErrorCrm {
  const { codigo, texto } = textoDelError(cuerpo, mensaje);
  const t = texto.toLowerCase();
  const red = CANALES[canal];

  if (estado === 0 && /zernio_api_key/i.test(texto)) return new ErrorCrm('conexion', 'Zernio no está configurado en el servidor (falta ZERNIO_API_KEY).');
  if (
    codigo === 'TEMPLATE_REQUIRED' ||
    /131047|re-?engagement|24[- ]hour|outside (of )?(the )?(allowed |customer service )?window/.test(t) ||
    (canal === 'whatsapp' && estado === 403 && !/allowance/.test(t))
  ) {
    if (canal === 'whatsapp') return new ErrorCrm('datos', MENSAJE_PLANTILLA);
    return new ErrorCrm('datos', `${red} ya no deja responder esta conversación: pasó demasiado tiempo desde el último mensaje de la persona. Escribile desde la app de ${red}.`);
  }
  if (estado === 409 || codigo === 'NOT_THREAD_OWNER' || /not_thread_owner|thread owner|handover/.test(t)) {
    return new ErrorCrm('ocupado', 'Otra app tiene el control de esta conversación (por ejemplo, la bandeja de Meta). Pasale el control a Zernio o respondé desde esa app.');
  }
  if (/message_allowance_exceeded|allowance/.test(t) || codigo === 'MESSAGE_ALLOWANCE_EXCEEDED') {
    return new ErrorCrm('conexion', 'Se acabó el cupo de mensajes del mes en Zernio: hay que agregar un método de pago en Zernio.');
  }
  if (estado === 404 || /conversation not found|no encontrad/.test(t)) {
    return new ErrorCrm('no_encontrado', 'Zernio ya no encuentra esta conversación. Probá "Sincronizar conversaciones" en Conexiones o esperá a que la persona vuelva a escribir.');
  }
  if (estado === 401) return new ErrorCrm('conexion', 'La llave de Zernio no es válida o venció.');
  if (/reconnect|token (has )?expired|session has been invalidated|needs_reconnection/.test(t)) {
    return new ErrorCrm('conexion', `La cuenta de ${red} necesita reconectarse en Zernio (Conexiones).`);
  }
  if (estado === 429) return new ErrorCrm('ocupado', 'Zernio está recibiendo demasiados envíos. Esperá unos segundos y probá de nuevo.');
  if (codigo === 'PLATFORM_LIMITATION') return new ErrorCrm('datos', `${red} no acepta ese mensaje así (por ejemplo, texto y archivo juntos). Mandalos por separado.`);
  if (/131026|not a valid whatsapp|recipient.*(not|isn).*whatsapp/.test(t)) {
    return new ErrorCrm('datos', 'Ese número no tiene WhatsApp o no puede recibir mensajes.');
  }
  if (estado >= 400 && estado < 500) {
    return new ErrorCrm('datos', `${red} no aceptó el mensaje: ${texto.replace(/^Zernio \d+:\s*/, '').slice(0, 240) || `error ${estado}`}`);
  }
  return new ErrorCrm('conexion', `No se pudo enviar por ${red} (Zernio ${estado || 'sin respuesta'}). Probá de nuevo en un momento.`);
}

/** Errores al enviar o leer plantillas de WhatsApp. */
export function errorDePlantilla(estado: number, cuerpo: unknown, mensaje: string): ErrorCrm {
  const { texto } = textoDelError(cuerpo, mensaje);
  const t = texto.toLowerCase();
  if (/template.*(not found|not approved|does not exist)|template_lookup|132001/.test(t)) {
    return new ErrorCrm('datos', 'Esa plantilla todavía no está aprobada por Meta (o cambió de nombre o de idioma).');
  }
  if (/invalid_template_params|132000|parameter/.test(t)) return new ErrorCrm('datos', 'Faltan o sobran datos para llenar la plantilla.');
  return errorDeEnvio(estado, cuerpo, mensaje, 'whatsapp');
}
