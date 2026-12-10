import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { buscarExistente, nombreCompleto, notificar, obtenerContacto, registrarActividad, registrarLead } from '@/lib/crm/contactos';
import { leerAjuste } from '@/lib/ajustes';
import { esRespuestaAutomatica } from '@/lib/automatizaciones/autorespuesta';
import { detenerInscripcionDe, detenerPorRespuesta } from '@/lib/automatizaciones/secuencia';
import { htmlATexto } from '@/lib/automatizaciones/variables';
import { urlPanel } from '@/lib/bot/acciones';
import { resend } from '@/lib/resend/cliente';
import { registrarRebote } from './eventos';
import { direccionYNombre, esDireccionPropia, etiqueta, htmlDeCopia, sinCitado } from './entrantes';

// Eventos del webhook de Resend (app/api/webhooks/resend):
//
//  - email.received: alguien le escribió a la dirección que recibe Resend (la de "responder a"
//    de nuestros correos). Se guarda en el historial del contacto (lo crea si no existe), sin la
//    parte citada. Si no es un fuera de oficina: detiene la secuencia de prospección (y "La
//    agencia respondió" avisa) o, si no era de la secuencia, avisa en la campana; y le llega una
//    copia al buzón del equipo (ajustes.correo_saliente.copia_respuestas_a) con "responder a" el
//    huésped, para contestarle directo desde ahí.
//  - email.bounced: rebote de un correo nuestro → historial; si es permanente, detiene la
//    secuencia y corre "Correo rebotado".
//  - email.complained: lo marcó como spam → no contactar y fuera de la secuencia.
//
// El contacto de un rebote o queja sale de la etiqueta contactoId del envío, del envío
// guardado en el historial (externo_id correo:resend:<id>) o de la dirección.

type Obj = Record<string, unknown>;
type Resultado = 'procesado' | 'ignorado' | 'duplicado';

const texto = (v: unknown) => (typeof v === 'string' ? v : v === undefined || v === null ? '' : String(v));

// Dominios de correo personal: nunca cuentan como "del lodge" aunque alguien los use de remitente.
const DOMINIOS_PUBLICOS = new Set(['gmail.com', 'googlemail.com', 'hotmail.com', 'outlook.com', 'live.com', 'yahoo.com', 'icloud.com', 'me.com', 'proton.me', 'protonmail.com']);

const dominioDe = (email: string | null | undefined) => (email ?? '').toLowerCase().split('@')[1] ?? '';

/** Las direcciones del lodge y del equipo: lo que mandan ellos no es una respuesta de un huésped. */
async function esDelLodge(db: SupabaseClient, email: string, ajuste: { responder_a: string | null; copia_respuestas_a?: string | null }): Promise<boolean> {
  const dominios = [dominioDe(process.env.RESEND_FROM), dominioDe(ajuste.responder_a)].filter((d) => d && !DOMINIOS_PUBLICOS.has(d));
  if (esDireccionPropia(email, dominios)) return true;
  if (ajuste.copia_respuestas_a && ajuste.copia_respuestas_a.toLowerCase() === email) return true;
  const { data } = await db.from('equipo').select('email');
  return ((data ?? []) as { email: string | null }[]).some((p) => (p.email ?? '').toLowerCase() === email);
}

function cabecerasDe(v: unknown): Record<string, string> {
  if (Array.isArray(v)) return Object.fromEntries(v.map((h) => [texto((h as Obj)?.name), texto((h as Obj)?.value)]));
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v as Obj).map(([k, x]) => [k, texto(x)]));
  return {};
}

// ── Correo recibido ──────────────────────────────────────────────

async function procesarRecibido(db: SupabaseClient, data: Obj): Promise<Resultado> {
  const emailId = texto(data.email_id ?? data.id);
  if (!emailId) return 'ignorado';
  const externo = `correo:resend:in:${emailId}`;
  const { data: ya } = await db.from('actividades').select('id').eq('externo_id', externo).maybeSingle();
  if (ya) return 'duplicado';

  const correo = await resend<Obj>(`/emails/receiving/${emailId}`);
  const remitente = direccionYNombre(correo.from ?? data.from);
  if (!remitente) return 'ignorado';
  const ajuste = await leerAjuste(db, 'correo_saliente');
  if (await esDelLodge(db, remitente.email, ajuste)) return 'ignorado';

  const asunto = texto(correo.subject ?? data.subject).trim() || null;
  const completo = texto(correo.text).trim() || htmlATexto(texto(correo.html));
  const limpio = sinCitado(completo).slice(0, 5000);
  const automatica = esRespuestaAutomatica({ asunto, texto: limpio, de: remitente.email, cabeceras: cabecerasDe(correo.headers) });
  const at = texto(correo.created_at ?? data.created_at) || new Date().toISOString();

  let contacto = await buscarExistente(db, { email: remitente.email });
  if (!contacto) {
    const [nombre, ...resto] = (remitente.nombre ?? '').split(/\s+/).filter(Boolean);
    contacto = (await registrarLead(db, { email: remitente.email, nombre: nombre ?? null, apellidos: resto.join(' ') || null, origen: 'correo' })).contacto;
  }

  try {
    await registrarActividad(db, {
      contacto_id: contacto.id,
      tipo: 'correo',
      direccion: 'entrante',
      contenido: limpio,
      autor: null,
      externo_id: externo,
      ocurrio_at: at,
      datos: { proveedor: 'resend', asunto, de: remitente.email, para: correo.to ?? data.to ?? null, email_id: emailId, mensaje_id: correo.message_id ?? data.message_id ?? null, automatica },
    });
  } catch (e) {
    if (String((e as Error)?.message).includes('duplicate')) return 'duplicado';
    throw e;
  }
  if (automatica) return 'procesado';

  const deLaSecuencia = await detenerPorRespuesta(db, contacto.id, { canal: 'correo', at, asunto, texto: limpio });
  const quien = nombreCompleto(contacto) || remitente.nombre || remitente.email;
  if (!deLaSecuencia) {
    await notificar(db, { tipo: 'correo', titulo: `${quien} respondió por correo`, cuerpo: asunto ?? limpio.slice(0, 140), enlace: `/contactos/${contacto.id}`, contacto_id: contacto.id });
  }

  const copiaA = ajuste.copia_respuestas_a?.trim();
  const desde = process.env.RESEND_FROM?.trim();
  if (copiaA && desde) {
    await copiarAlEquipo({ emailId, correo, remitente, quien, asunto, completo, copiaA, desde, enlace: urlPanel(`/contactos/${contacto.id}`) }).catch((e) =>
      console.error('correo: no se pudo copiar la respuesta al equipo', e),
    );
  }
  return 'procesado';
}

async function copiarAlEquipo(c: {
  emailId: string;
  correo: Obj;
  remitente: { email: string; nombre: string | null };
  quien: string;
  asunto: string | null;
  completo: string;
  copiaA: string;
  desde: string;
  enlace: string;
}) {
  const declarados = Array.isArray(c.correo.attachments) ? c.correo.attachments.length : 0;
  let adjuntos: { filename: string; path: string }[] = [];
  let sinCopiar = 0;
  if (declarados) {
    try {
      const lista = await resend<{ data?: Obj[] }>(`/emails/receiving/${c.emailId}/attachments`);
      adjuntos = (lista.data ?? []).filter((a) => a.download_url).map((a) => ({ filename: texto(a.filename) || 'adjunto', path: texto(a.download_url) }));
      sinCopiar = Math.max(0, declarados - adjuntos.length);
    } catch (e) {
      console.error('correo: no se pudieron leer los adjuntos', e);
      sinCopiar = declarados;
    }
  }
  const nombreDesde = `${c.quien} vía Natural Lodge`.replace(/["<>]/g, '');
  await resend('/emails', {
    method: 'POST',
    body: JSON.stringify({
      from: `"${nombreDesde}" <${c.desde}>`,
      to: [c.copiaA],
      reply_to: c.remitente.email,
      subject: c.asunto || '(sin asunto)',
      html: htmlDeCopia({ nombre: c.remitente.nombre ?? c.quien, email: c.remitente.email, asunto: c.asunto, enlace: c.enlace, html: texto(c.correo.html) || null, texto: c.completo, adjuntos: sinCopiar }),
      ...(adjuntos.length ? { attachments: adjuntos } : {}),
    }),
  });
}

// ── Rebotes y quejas ─────────────────────────────────────────────

async function contactoDelEnvio(db: SupabaseClient, data: Obj): Promise<string | null> {
  const porEtiqueta = etiqueta(data.tags, 'contactoId');
  if (porEtiqueta) {
    const c = await obtenerContacto(db, porEtiqueta).catch(() => null);
    if (c) return c.id;
  }
  const emailId = texto(data.email_id);
  if (emailId) {
    const { data: envio } = await db.from('actividades').select('contacto_id').eq('externo_id', `correo:resend:${emailId}`).maybeSingle();
    const id = (envio as { contacto_id?: string } | null)?.contacto_id;
    if (id) return id;
  }
  const para = direccionYNombre(data.to)?.email;
  if (!para) return null;
  return (await buscarExistente(db, { email: para }))?.id ?? null;
}

async function procesarRebote(db: SupabaseClient, data: Obj): Promise<Resultado> {
  const contactoId = await contactoDelEnvio(db, data);
  if (!contactoId) return 'ignorado';
  const b = (data.bounce ?? {}) as Obj;
  const tipo = texto(b.type);
  return registrarRebote(db, contactoId, {
    temporal: tipo.toLowerCase() === 'transient',
    tipo: tipo.toLowerCase(),
    accion: texto(b.subType).toLowerCase(),
    estado: texto(b.subType),
    diagnostico: texto(b.message).slice(0, 300),
    mensajeId: texto(data.email_id) || new Date().toISOString(),
    automatizacion: etiqueta(data.tags, 'automatizacion') ?? '',
    autor: 'resend',
  });
}

async function procesarQueja(db: SupabaseClient, data: Obj): Promise<Resultado> {
  const contactoId = await contactoDelEnvio(db, data);
  if (!contactoId) return 'ignorado';
  const { error } = await db.from('contactos').update({ dnd: true }).eq('id', contactoId);
  if (error) throw new Error(`No se pudo marcar no contactar (${error.message})`);
  await registrarActividad(db, {
    contacto_id: contactoId,
    tipo: 'sistema',
    contenido: 'Marcó un correo nuestro como spam: quedó en "no contactar".',
    autor: 'resend',
    datos: { evento: 'email.complained', mensaje_id: texto(data.email_id) || null },
  });
  await detenerInscripcionDe(db, contactoId, 'Marcó el correo como spam');
  return 'procesado';
}

export async function procesarEventoResend(db: SupabaseClient, evento: Obj): Promise<Resultado> {
  const tipo = texto(evento?.type);
  const data = (evento?.data ?? {}) as Obj;
  if (tipo === 'email.received') return procesarRecibido(db, data);
  if (tipo === 'email.bounced') return procesarRebote(db, data);
  if (tipo === 'email.complained') return procesarQueja(db, data);
  return 'ignorado';
}
