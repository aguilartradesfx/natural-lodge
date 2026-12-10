import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { ErrorCrm, buscarExistente, normalizarEmail, obtenerContacto, registrarActividad } from '@/lib/crm/contactos';
import type { Contacto } from '@/lib/crm/tipos';
import { leerAjuste } from '@/lib/ajustes';
import { htmlATexto } from '@/lib/automatizaciones/variables';
import { resend } from '@/lib/resend/cliente';

// Correo saliente de la plataforma (automatizaciones, secuencia de prospección, avisos al
// equipo). Todo sale y entra por Resend:
//  - Sale desde RESEND_FROM (dominio verificado en Resend) con RESEND_API_KEY. Hacen falta
//    las dos: RESEND_API_KEY sola también la usan las alertas de errores.
//  - Las respuestas vuelven a la dirección de "responder a" (ajustes.correo_saliente), que
//    recibe Resend y entra por el webhook (app/api/webhooks/resend, lib/correo/resend-eventos).
//  - Rebotes y quejas de spam llegan por el mismo webhook; las etiquetas (tags) del envío
//    dicen de qué contacto y automatización era.
//
// Respeta contactos.dnd (no contactar) y deja cada envío en el historial del contacto.

export type ProveedorCorreo = { tipo: 'resend'; desde: string };

/** El proveedor con el que saldría un correo ahora, o null si falta configurarlo. Nunca lanza. */
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export async function correoConectado(_db?: SupabaseClient): Promise<ProveedorCorreo | null> {
  const desde = process.env.RESEND_FROM?.trim();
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
  /** Sin efecto con Resend (las respuestas entran por la dirección de "responder a"). */
  rastrear?: boolean;
  /** Viajan como etiquetas (tags) de Resend y vuelven en los webhooks (contactoId, automatizacion…). */
  metadata?: Record<string, string>;
  /** Enlace de baja (cabecera List-Unsubscribe). */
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

/** metadata → tags de Resend: solo letras, números, "_" y "-", hasta 256; vacíos fuera. */
export function etiquetasResend(metadata: Record<string, string> | undefined): { name: string; value: string }[] {
  const limpiar = (s: string) => s.replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 256);
  return Object.entries(metadata ?? {})
    .filter(([k, v]) => k && v)
    .map(([k, v]) => ({ name: limpiar(k), value: limpiar(String(v)) }));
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
    throw new ErrorCrm('conexion', 'El correo no está configurado: faltan RESEND_API_KEY y RESEND_FROM en el servidor.');
  }

  const ajuste = await leerAjuste(e.db, 'correo_saliente');
  const texto = e.texto ?? htmlATexto(e.html);
  const tags = etiquetasResend(e.metadata);
  const r = await resend<{ id?: string }>('/emails', {
    method: 'POST',
    body: JSON.stringify({
      from: remitente(ajuste.remitente_nombre || 'Natural Lodge Caño Negro', proveedor.desde),
      to: [para],
      subject: asunto,
      html: e.html,
      text: texto,
      ...(ajuste.responder_a ? { reply_to: ajuste.responder_a } : {}),
      ...(e.enlaceBaja ? { headers: { 'List-Unsubscribe': `<${e.enlaceBaja}>` } } : {}),
      ...(tags.length ? { tags } : {}),
    }),
  });
  const mensajeId = r?.id ? String(r.id) : null;

  let actividadId: string | null = null;
  if (contacto) {
    const a = await registrarActividad(e.db, {
      contacto_id: contacto.id,
      tipo: 'correo',
      direccion: 'saliente',
      contenido: texto.slice(0, 5000),
      autor: e.autor,
      externo_id: mensajeId ? `correo:resend:${mensajeId}` : null,
      datos: {
        ...(e.datos ?? {}),
        asunto,
        para,
        proveedor: proveedor.tipo,
        mensaje_id: mensajeId,
      },
    });
    actividadId = a.id;
  }
  return { actividadId, proveedor: proveedor.tipo, mensajeId, hiloId: null };
}
