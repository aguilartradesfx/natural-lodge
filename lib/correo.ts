import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { ErrorCrm, buscarExistente, normalizarEmail, obtenerContacto, registrarActividad } from '@/lib/crm/contactos';
import type { Contacto } from '@/lib/crm/tipos';
import { leerAjuste } from '@/lib/ajustes';
import { cuentasZernio, zernio, zernioConfigurado, type CuentaZernio, type Obj } from '@/lib/zernio/cliente';
import { htmlATexto } from '@/lib/automatizaciones/variables';

// Correo saliente de la plataforma (automatizaciones, secuencia de prospección).
//
//  1. Zernio Email, si hay un buzón (Gmail, Outlook o IMAP) conectado en Zernio. Es lo ideal:
//     el correo sale del buzón del lodge, queda en Enviados y Zernio avisa respuestas y rebotes.
//  2. Resend, si están RESEND_API_KEY y RESEND_FROM (las dos: RESEND_API_KEY sola ya existe
//     para las alertas de errores y no debe mandarle correos a huéspedes desde ese dominio).
//  3. Si no, ErrorCrm('conexion').
//
// Respeta contactos.dnd (no contactar) y deja cada envío en el historial del contacto.

export type ProveedorCorreo =
  | { tipo: 'zernio'; cuentaId: string; direccion: string | null; nombreCuenta: string | null }
  | { tipo: 'resend'; desde: string };

const PLATAFORMAS_CORREO = new Set(['google', 'gmail', 'microsoft', 'outlook', 'imap', 'email']);

/** ¿Esta cuenta de Zernio es un buzón que puede enviar? */
export function esCuentaCorreo(c: Pick<CuentaZernio, 'plataforma' | 'activa' | 'necesitaReconexion' | 'crudo'>): boolean {
  if (!PLATAFORMAS_CORREO.has(c.plataforma) || !c.activa || c.necesitaReconexion) return false;
  const areas = (c.crudo?.grantedAreas ?? c.crudo?.areas ?? c.crudo?.scopes) as unknown;
  if (Array.isArray(areas) && c.plataforma !== 'imap' && c.plataforma !== 'email') {
    return areas.some((a) => String(a).toLowerCase() === 'email' || String(a).toLowerCase().includes('mail'));
  }
  return true;
}

/** El proveedor con el que saldría un correo ahora, o null si no hay ninguno. Nunca lanza. */
export async function correoConectado(db: SupabaseClient): Promise<ProveedorCorreo | null> {
  if (zernioConfigurado()) {
    try {
      const ajuste = await leerAjuste(db, 'correo_saliente');
      const buzones = (await cuentasZernio()).filter(esCuentaCorreo);
      const elegido = (ajuste.cuenta_id && buzones.find((b) => b.id === ajuste.cuenta_id)) || buzones[0];
      if (elegido) return { tipo: 'zernio', cuentaId: elegido.id, direccion: elegido.usuario, nombreCuenta: elegido.nombre };
    } catch (e) {
      console.error('correo: no se pudieron leer las cuentas de Zernio', e);
    }
  }
  const desde = process.env.RESEND_FROM;
  if (process.env.RESEND_API_KEY && desde) return { tipo: 'resend', desde };
  return null;
}

export interface EnvioCorreo {
  db: SupabaseClient;
  para: string;
  nombrePara?: string | null;
  asunto: string;
  html: string;
  texto?: string;
  /** Si no viene, se busca el contacto por el correo. */
  contactoId?: string | null;
  /** Correo de quien envía desde el panel, o 'automatizacion'. */
  autor: string;
  /** Se guarda en la actividad (plantilla, automatización, paso…). */
  datos?: Record<string, unknown>;
  /** Pide a Zernio avisar respuestas (email.thread_replied) y aperturas. */
  rastrear?: boolean;
  /** Pares texto→texto que Zernio devuelve en los webhooks (contactoId, inscripcionId…). */
  metadata?: Record<string, string>;
  /** Enlace de baja (cabecera List-Unsubscribe en Resend). */
  enlaceBaja?: string | null;
}

export interface CorreoEnviado {
  actividadId: string | null;
  proveedor: ProveedorCorreo['tipo'];
  mensajeId: string | null;
  hiloId: string | null;
}

function remitente(nombre: string, desde: string): string {
  return desde.includes('<') ? desde : `${nombre} <${desde}>`;
}

export async function enviarCorreo(e: EnvioCorreo): Promise<CorreoEnviado> {
  const para = normalizarEmail(e.para);
  if (!para) throw new ErrorCrm('datos', 'El correo de destino no es válido.');
  const asunto = e.asunto?.trim();
  if (!asunto) throw new ErrorCrm('datos', 'Un correo sin asunto no se envía.');
  if (!e.html?.trim()) throw new ErrorCrm('datos', 'El correo está vacío.');

  let contacto: Contacto | null = null;
  if (e.contactoId) contacto = await obtenerContacto(e.db, e.contactoId);
  if (!contacto) contacto = await buscarExistente(e.db, { email: para });
  if (contacto?.dnd) throw new ErrorCrm('datos', 'Este contacto pidió no recibir mensajes (no contactar).');

  const proveedor = await correoConectado(e.db);
  if (!proveedor) {
    throw new ErrorCrm('conexion', 'No hay un correo conectado para enviar. Conectá el buzón del lodge en Conexiones.');
  }

  const ajuste = await leerAjuste(e.db, 'correo_saliente');
  const texto = e.texto ?? htmlATexto(e.html);
  let mensajeId: string | null = null;
  let hiloId: string | null = null;
  let rastreoId: string | null = null;

  if (proveedor.tipo === 'zernio') {
    const r = await zernio<Obj>('/email/messages', {
      method: 'POST',
      body: JSON.stringify({
        accountId: proveedor.cuentaId,
        to: [{ email: para, ...(e.nombrePara ? { name: e.nombrePara } : {}) }],
        subject: asunto,
        html: e.html,
        text: texto,
        fromName: ajuste.remitente_nombre || undefined,
        ...(ajuste.responder_a ? { replyTo: [{ email: ajuste.responder_a }] } : {}),
        ...(e.rastrear ? { trackReplies: true, trackOpens: true } : {}),
        ...(e.metadata && Object.keys(e.metadata).length ? { metadata: e.metadata } : {}),
      }),
    });
    const d = (r?.data ?? r ?? {}) as Obj;
    mensajeId = d.id ? String(d.id) : null;
    hiloId = d.threadId ? String(d.threadId) : null;
    rastreoId = d.trackingId ? String(d.trackingId) : null;
  } else {
    const resp = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: remitente(ajuste.remitente_nombre || 'Natural Lodge Caño Negro', proveedor.desde),
        to: [para],
        subject: asunto,
        html: e.html,
        text: texto,
        ...(ajuste.responder_a ? { reply_to: ajuste.responder_a } : {}),
        ...(e.enlaceBaja ? { headers: { 'List-Unsubscribe': `<${e.enlaceBaja}>` } } : {}),
      }),
    });
    const j = (await resp.json().catch(() => null)) as Obj | null;
    if (!resp.ok) throw new Error(`Resend ${resp.status}: ${j?.message ?? j?.error ?? resp.statusText}`);
    mensajeId = j?.id ? String(j.id) : null;
  }

  let actividadId: string | null = null;
  if (contacto) {
    const a = await registrarActividad(e.db, {
      contacto_id: contacto.id,
      tipo: 'correo',
      direccion: 'saliente',
      contenido: texto.slice(0, 5000),
      autor: e.autor,
      externo_id: mensajeId ? `correo:${proveedor.tipo}:${mensajeId}` : null,
      datos: {
        ...(e.datos ?? {}),
        asunto,
        para,
        proveedor: proveedor.tipo,
        mensaje_id: mensajeId,
        hilo_id: hiloId,
        rastreo_id: rastreoId,
      },
    });
    actividadId = a.id;
  }
  return { actividadId, proveedor: proveedor.tipo, mensajeId, hiloId };
}
