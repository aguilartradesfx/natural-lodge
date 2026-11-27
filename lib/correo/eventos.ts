import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Obj } from '@/lib/zernio/cliente';
import { buscarExistente, normalizarEmail, obtenerContacto, registrarActividad } from '@/lib/crm/contactos';
import { esRespuestaAutomatica } from '@/lib/automatizaciones/autorespuesta';
import { dispararAutomatizacion } from '@/lib/automatizaciones/motor';
import { detenerInscripcionDe, detenerPorRespuesta } from '@/lib/automatizaciones/secuencia';

// Eventos de correo de Zernio (email.thread_replied, email.bounced; email.sent/opened… se
// ignoran: el envío ya quedó en el historial). Dueño: paquete 6.
//
//  - Respuesta (no automática) → se detiene la secuencia de prospección y corre "La agencia
//    respondió" (oportunidad a «Respondió», aviso). El texto de la respuesta llega además como
//    message.received y lo guarda la bandeja: acá no se duplica.
//  - Rebote → se anota en el historial; si no es temporal, se detiene la secuencia y corre
//    "Correo rebotado" (etiqueta, oportunidad a «Por actualizar», aviso).
//
// Al enviar, el motor manda `metadata.contactoId` a Zernio, que la devuelve en cada evento. Si
// no viene, se busca el contacto por la dirección.

/** Primer valor no vacío entre varias rutas ("a.b.c"), mirando también dentro de `data`. */
function campo(evento: Obj, ...rutas: string[]): unknown {
  for (const base of [evento, evento?.data]) {
    if (!base || typeof base !== 'object') continue;
    for (const ruta of rutas) {
      let v: unknown = base;
      for (const k of ruta.split('.')) v = v && typeof v === 'object' ? (v as Obj)[k] : undefined;
      if (v !== undefined && v !== null && v !== '') return v;
    }
  }
  return undefined;
}

const texto = (v: unknown) => (typeof v === 'string' ? v : v === undefined || v === null ? '' : String(v));

function direccion(v: unknown): string | null {
  if (!v) return null;
  if (typeof v === 'string') return normalizarEmail(v.replace(/^.*<([^>]+)>.*$/, '$1'));
  if (Array.isArray(v)) return direccion(v[0]);
  if (typeof v === 'object') return direccion((v as Obj).email ?? (v as Obj).address);
  return null;
}

async function contactoDelEvento(db: SupabaseClient, evento: Obj, rutasCorreo: string[]): Promise<string | null> {
  const id = texto(campo(evento, 'metadata.contactoId', 'email.metadata.contactoId', 'message.metadata.contactoId', 'bounce.metadata.contactoId'));
  if (id) {
    const c = await obtenerContacto(db, id).catch(() => null);
    if (c) return c.id;
  }
  const email = direccion(campo(evento, ...rutasCorreo));
  if (!email) return null;
  return (await buscarExistente(db, { email }))?.id ?? null;
}

async function procesarRespuesta(db: SupabaseClient, evento: Obj): Promise<'procesado' | 'ignorado'> {
  const contactoId = await contactoDelEvento(db, evento, ['reply.from', 'from', 'message.from', 'sender', 'email.from']);
  if (!contactoId) return 'ignorado';
  const asunto = texto(campo(evento, 'reply.subject', 'subject', 'message.subject', 'email.subject')) || null;
  const cuerpo = texto(campo(evento, 'reply.clean.text', 'reply.text', 'reply.snippet', 'text', 'snippet', 'message.text', 'message.snippet')) || null;
  const de = direccion(campo(evento, 'reply.from', 'from', 'message.from'));
  const cabeceras = (campo(evento, 'reply.headers', 'headers', 'message.headers') as Record<string, string> | undefined) ?? null;
  if (esRespuestaAutomatica({ asunto, texto: cuerpo, de, cabeceras })) return 'ignorado';
  const at = texto(campo(evento, 'reply.receivedAt', 'repliedAt', 'receivedAt', 'timestamp', 'createdAt')) || new Date().toISOString();
  return (await detenerPorRespuesta(db, contactoId, { canal: 'correo', at, asunto, texto: cuerpo })) ? 'procesado' : 'ignorado';
}

async function procesarRebote(db: SupabaseClient, evento: Obj): Promise<'procesado' | 'ignorado'> {
  const contactoId = await contactoDelEvento(db, evento, ['bounce.recipient', 'recipient', 'bounce.email', 'email.to', 'to']);
  if (!contactoId) return 'ignorado';
  const tipo = texto(campo(evento, 'bounce.type', 'type')).toLowerCase();
  const accion = texto(campo(evento, 'bounce.recommendedAction', 'recommendedAction')).toLowerCase();
  const diagnostico = texto(campo(evento, 'bounce.diagnostic', 'diagnostic', 'bounce.reason', 'reason')).slice(0, 300);
  const estado = texto(campo(evento, 'bounce.status', 'status'));
  const mensajeId = texto(campo(evento, 'email.messageId', 'messageId', 'bounce.messageId')) || texto(evento.id) || new Date().toISOString();
  const temporal = tipo === 'soft' && accion === 'retry';

  await registrarActividad(db, {
    contacto_id: contactoId,
    tipo: 'sistema',
    contenido: temporal
      ? `Un correo rebotó temporalmente${diagnostico ? `: ${diagnostico}` : ''}.`
      : `El correo rebotó${diagnostico ? `: ${diagnostico}` : ''}. Revisá la dirección.`,
    autor: 'zernio',
    datos: { evento: 'email.bounced', tipo, accion, estado, diagnostico, mensaje_id: mensajeId },
  }).catch((e) => console.error('correo: no se pudo anotar el rebote', e));
  if (temporal) return 'procesado';

  const insc = await detenerInscripcionDe(db, contactoId, `El correo rebotó${estado ? ` (${estado})` : ''}`);
  const deLaSecuencia = !!insc || texto(campo(evento, 'metadata.automatizacion', 'email.metadata.automatizacion')) === 'prospeccion_secuencia';
  if (deLaSecuencia) {
    await dispararAutomatizacion(db, 'prospeccion_rebotes', {
      contactoId,
      oportunidadId: insc?.oportunidad_id ?? null,
      claveUnica: `prospeccion_rebotes:${contactoId}:${mensajeId}`,
      datos: { diagnostico, tipo, accion, inscripcion_id: insc?.id ?? null },
    });
  }
  return 'procesado';
}

export async function procesarEventoCorreo(db: SupabaseClient, evento: Obj): Promise<'procesado' | 'ignorado' | 'duplicado'> {
  const tipo = String(evento?.event ?? evento?.type ?? '');
  if (tipo === 'email.thread_replied') return procesarRespuesta(db, evento);
  if (tipo === 'email.bounced') return procesarRebote(db, evento);
  return 'ignorado';
}
