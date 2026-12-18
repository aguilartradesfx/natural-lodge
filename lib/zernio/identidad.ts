// Lógica pura de los eventos de mensajes de Zernio: quién es la otra persona, qué canal es,
// qué id tiene el mensaje, quién lo mandó (nosotros, una automatización, alguien del equipo
// desde el teléfono) y cuándo hay que avisar. Sin base de datos ni red: se prueba sola
// (identidad.test.ts) y la usan mensajes.ts, sincronizar.ts y enviar.ts.
//
// Formas de los eventos: docs/zernio/llms-full.txt ("Inbox webhooks", "WhatsApp inbox") y lo
// que EcoViva ya vio en producción (api/_lib/crm/zernio.ts):
//  - message.received / message.sent: { id, event, message: { id, conversationId, platform,
//    platformMessageId, direction, text, attachments, sender: { id, name, username,
//    phoneNumber, businessScopedUserId }, sentAt, sentVia, accountId }, conversation: { id,
//    participantId, participantName, participantPicture, participantUsername },
//    account: { accountId, platform, username }, metadata: { standby, email: { subject } } }

import { normalizarEmail, normalizarTelefono } from '@/lib/crm/contactos';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Obj = Record<string, any>;

export type CanalChat = 'whatsapp' | 'instagram' | 'messenger';

const CANAL_POR_PLATAFORMA: Record<string, CanalChat> = {
  whatsapp: 'whatsapp',
  instagram: 'instagram',
  facebook: 'messenger',
  messenger: 'messenger',
};

/** Plataformas de correo de Zernio (Gmail, Outlook, IMAP). */
const PLATAFORMAS_CORREO = new Set(['google', 'gmail', 'microsoft', 'outlook', 'imap', 'email']);

/** "facebook" → "messenger". null si no es una plataforma de chat que atendamos. */
export function canalDePlataforma(plataforma: unknown): CanalChat | null {
  return CANAL_POR_PLATAFORMA[String(plataforma ?? '').toLowerCase()] ?? null;
}

/** Plataforma de Zernio para un canal del CRM (para elegir la cuenta). */
export function plataformaDeCanal(canal: CanalChat): 'whatsapp' | 'instagram' | 'facebook' {
  return canal === 'messenger' ? 'facebook' : canal;
}

export function plataformaDelEvento(evento: Obj): string {
  const m = (evento.message ?? {}) as Obj;
  return String(m.platform ?? evento.conversation?.platform ?? evento.account?.platform ?? '').toLowerCase();
}

/** El mensaje viene de un buzón de correo conectado en Zernio. */
export function esEventoCorreo(evento: Obj): boolean {
  const m = (evento.message ?? {}) as Obj;
  const plataformas = [m.platform, evento.conversation?.platform, evento.account?.platform].map((p) => String(p ?? '').toLowerCase());
  return plataformas.some((p) => PLATAFORMAS_CORREO.has(p)) || !!m.metadata?.email || !!evento.metadata?.email;
}

export interface Participante {
  canal: CanalChat;
  /** Id de la persona en la red: BSUID / número en WhatsApp, IGSID en Instagram, PSID en Messenger. */
  externoId: string;
  telefono: string | null;
  nombre: string | null;
  foto: string | null;
  /** @usuario de Instagram (sin @): une al que comenta con el que escribe por DM. */
  usuario: string | null;
}

const NUMERO = /^\+?\d{8,15}$/;

/** Quién es la otra persona de la conversación (nunca la cuenta del lodge). */
export function participanteDe(evento: Obj): Participante | null {
  const m = (evento.message ?? {}) as Obj;
  const conv = (evento.conversation ?? {}) as Obj;
  const canal = canalDePlataforma(m.platform ?? conv.platform ?? evento.account?.platform);
  if (!canal) return null;
  const entrante = m.direction === 'incoming';
  // En un saliente el remitente es el lodge: la persona sale de la conversación.
  const s = ((entrante ? m.sender : null) ?? {}) as Obj;
  const participanteNum = NUMERO.test(String(conv.participantId ?? '')) ? String(conv.participantId) : null;
  const telefonoCrudo =
    s.phoneNumber ?? conv.participantPhone ?? conv.phoneNumber ?? (canal === 'whatsapp' ? participanteNum : null);
  const externoId =
    (canal === 'whatsapp' ? (s.businessScopedUserId ?? conv.businessScopedUserId) : null) ??
    (entrante ? s.id : null) ??
    conv.participantId ??
    telefonoCrudo;
  const telefono =
    canal === 'whatsapp'
      ? normalizarTelefono(
          telefonoCrudo
            ? String(telefonoCrudo).startsWith('+')
              ? String(telefonoCrudo)
              : `+${String(telefonoCrudo).replace(/\D/g, '')}`
            : /^\d{8,15}$/.test(String(s.id ?? ''))
              ? `+${s.id}`
              : null,
        )
      : null;
  const usuario = (entrante ? s.username : null) ?? conv.participantUsername ?? conv.instagramProfile?.username ?? null;
  const nombreCrudo = (entrante ? s.name : null) ?? conv.participantName ?? null;
  // WhatsApp a veces manda el número como nombre: no sirve de nombre.
  const nombre = nombreCrudo && !NUMERO.test(String(nombreCrudo).replace(/[\s()-]/g, '')) ? String(nombreCrudo).trim() : null;
  return {
    canal,
    externoId: externoId ? String(externoId) : '',
    telefono,
    nombre: nombre || null,
    foto: conv.participantPicture ?? s.picture ?? s.profilePicture ?? null,
    usuario: usuario ? String(usuario).replace(/^@/, '') : null,
  };
}

/**
 * El id con el que se guarda la fila de contacto_canales. En WhatsApp hay dos líneas (dos
 * cuentas de Zernio) y la misma persona puede escribirle a las dos: una fila por línea, así
 * se responde por la línea correcta. En Instagram y Messenger, el id de la persona.
 */
export function externoDelCanal(p: Pick<Participante, 'canal' | 'externoId'>, cuentaId: string | null): string {
  if (p.canal === 'whatsapp' && cuentaId) return `${cuentaId}:${p.externoId}`;
  return p.externoId;
}

/** La conversación y la cuenta de Zernio del evento. */
export function conversacionYCuenta(evento: Obj): { conversacionId: string | null; cuentaId: string | null } {
  const m = (evento.message ?? {}) as Obj;
  const conversacionId = m.conversationId ?? evento.conversation?.id ?? null;
  const cuentaId = m.accountId ?? evento.account?.accountId ?? evento.account?.id ?? evento.conversation?.accountId ?? null;
  return { conversacionId: conversacionId ? String(conversacionId) : null, cuentaId: cuentaId ? String(cuentaId) : null };
}

/** El id del mensaje en la plataforma (wamid…) o el de Zernio. '' si no trae ninguno. */
export function idMensaje(evento: Obj): string {
  const m = (evento.message ?? {}) as Obj;
  return String(m.platformMessageId ?? m.id ?? '');
}

/** externo_id de la actividad: 'zernio:<id del mensaje>'. */
export function externoMensaje(id: string): string {
  return `zernio:${id}`;
}

export function textoDelMensaje(m: Obj): string | null {
  const t = typeof m.text === 'string' ? m.text : typeof m.message === 'string' ? m.message : null;
  const partes = [t && t.trim() ? t : null, textoCompartido(m)].filter(Boolean);
  return partes.length ? partes.join('\n\n') : null;
}

/**
 * Lo que dice una publicación que la persona compartió por mensaje (Instagram manda
 * attachments[].type "share" con payload.title = el texto del post). Sin esto el asistente
 * solo veía la foto: el 2-dic contestó una nota interna a "Know this bird?".
 */
function textoCompartido(m: Obj): string | null {
  const adjuntos = (Array.isArray(m.attachments) ? m.attachments : []) as Obj[];
  const titulos = adjuntos
    .filter((a) => a?.type === 'share' || /post|reel|share/i.test(String(a?.originalType ?? '')))
    .map((a) => (typeof a?.payload?.title === 'string' ? a.payload.title.trim().slice(0, 1500) : ''))
    .filter(Boolean);
  return titulos.length ? titulos.map((t) => `[Compartió una publicación: «${t}»]`).join('\n\n') : null;
}

export function fechaDelMensaje(evento: Obj, ahora = Date.now()): string {
  const m = (evento.message ?? {}) as Obj;
  const crudo = m.sentAt ?? m.createdAt ?? evento.timestamp;
  const t = crudo ? Date.parse(String(crudo)) : NaN;
  return new Date(Number.isFinite(t) ? t : ahora).toISOString();
}

// ── Quién mandó un saliente ──
// Zernio lo dice en message.sentVia: "api" somos nosotros (panel, asistente, automatizaciones
// del CRM); broadcast, sequence, workflow, comment_automation y bulk-api son automatizaciones
// de Zernio; "human" es alguien en la bandeja de Zernio, y null, la app del teléfono (WhatsApp
// Business, Instagram) o Meta Business Suite. En WhatsApp, source "meta_business_agent" es
// la IA de Meta.

const ENVIOS_AUTOMATICOS = new Set(['broadcast', 'sequence', 'workflow', 'comment_automation', 'bulk-api', 'bulk_api']);

export type OrigenSaliente = 'api' | 'automatizacion' | 'meta_ia' | 'zernio' | 'app';

export function origenSaliente(m: Obj): OrigenSaliente {
  if (m.source === 'meta_business_agent') return 'meta_ia';
  const via = String(m.sentVia ?? '').toLowerCase();
  if (via === 'api') return 'api';
  if (ENVIOS_AUTOMATICOS.has(via)) return 'automatizacion';
  if (via === 'human') return 'zernio';
  return 'app';
}

/** Lo escribió una persona del equipo fuera del panel (app del teléfono o bandeja de Zernio). */
export function escritoPorPersona(m: Obj): boolean {
  const o = origenSaliente(m);
  return o === 'zernio' || o === 'app';
}

/** El autor que queda en la actividad de un saliente que llegó por el webhook. */
export function autorDeSaliente(m: Obj): string {
  const o = origenSaliente(m);
  if (o === 'automatizacion') return 'automatizacion';
  if (o === 'api') return 'sistema';
  if (o === 'meta_ia') return 'meta_ia';
  return 'zernio';
}

/** bot_pausado_por cuando alguien escribió desde afuera: 'app:whatsapp' o 'zernio:instagram'. */
export function motivoPausa(m: Obj, canal: CanalChat): string {
  return `${origenSaliente(m) === 'zernio' ? 'zernio' : 'app'}:${canal}`;
}

/** El asistente se pausa 12 horas cuando alguien del equipo toma la conversación. */
export const PAUSA_BOT_MS = 12 * 3600_000;

/**
 * Un saliente escrito por una persona pausa al asistente solo si es reciente: el historial
 * viejo (reintentos de Zernio de hace horas) no tiene que pausar a nadie.
 */
export function pausaPorSaliente(m: Obj, ocurrio: string, ahora = Date.now()): boolean {
  return m.direction !== 'incoming' && escritoPorPersona(m) && ahora - Date.parse(ocurrio) < PAUSA_BOT_MS;
}

// ── Avisos ──

/** Avisar si es un contacto nuevo o si hacía más de 30 minutos que no escribía. */
export function hayQueAvisar(o: { nuevo: boolean; anteriorEntrante: string | null; ocurrio: string }): boolean {
  if (o.nuevo || !o.anteriorEntrante) return true;
  return Date.parse(o.ocurrio) - Date.parse(o.anteriorEntrante) > 30 * 60_000;
}

/** Texto corto para el aviso y la vista previa ("🎤 nota de voz", "📎 adjunto"). */
export function resumenMensaje(texto: string | null, adjuntos: { tipo: string }[], transcripcion: string | null): string {
  if (texto) return recortar(texto, 160);
  if (transcripcion) return `🎤 ${recortar(transcripcion, 150)}`;
  const t = adjuntos[0]?.tipo ?? '';
  if (t.startsWith('audio')) return '🎤 Nota de voz';
  if (t.startsWith('image')) return '📷 Foto';
  if (t.startsWith('video')) return '🎥 Video';
  if (adjuntos.length) return '📎 Adjunto';
  return 'Mensaje sin texto';
}

export function recortar(t: string, n: number): string {
  const s = t.replace(/\s+/g, ' ').trim();
  return s.length > n ? `${s.slice(0, n - 1)}…` : s;
}

// ── Coincidencias por nombre (Instagram y Messenger no traen teléfono) ──

/** "José Pérez" y "jose_perez" comparan igual. */
export function claveNombre(t: string | null | undefined): string {
  return String(t ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]/g, '');
}

/** Escapa un texto para usarlo dentro de un patrón ILIKE. */
export function escaparLike(t: string): string {
  return t.replace(/[\\%_]/g, (c) => `\\${c}`);
}

/**
 * De los candidatos (contactos con nombre parecido), los que son exactamente esa persona:
 * nombre completo o @usuario iguales sin tildes ni signos. Si queda más de uno, no se adivina.
 */
export function coincidenciasExactas<T extends { nombre: string | null; apellidos: string | null }>(
  candidatos: T[],
  p: Pick<Participante, 'nombre' | 'usuario'>,
): T[] {
  const objetivos = [p.nombre, p.usuario].map(claveNombre).filter((x) => x.length >= 3);
  if (!objetivos.length) return [];
  const vistos = new Set<unknown>();
  return candidatos.filter((c) => {
    const id = (c as { id?: unknown }).id ?? c;
    if (vistos.has(id)) return false;
    vistos.add(id);
    return objetivos.includes(claveNombre(`${c.nombre ?? ''}${c.apellidos ?? ''}`));
  });
}

export function coincidenciaUnica<T extends { nombre: string | null; apellidos: string | null }>(
  candidatos: T[],
  p: Pick<Participante, 'nombre' | 'usuario'>,
): T | null {
  const iguales = coincidenciasExactas(candidatos, p);
  return iguales.length === 1 ? iguales[0] : null;
}

// ── Correo entrante ──

export interface CorreoEntrante {
  email: string | null;
  nombre: string | null;
  asunto: string | null;
}

/** "Ana Mora <ana@x.com>" → { email, nombre }. */
export function partirRemitente(t: unknown): { email: string | null; nombre: string | null } {
  const s = String(t ?? '').trim();
  const m = /^(.*?)<([^>]+)>\s*$/.exec(s);
  if (m) return { email: normalizarEmail(m[2]), nombre: m[1].replace(/^["'\s]+|["'\s]+$/g, '') || null };
  return { email: normalizarEmail(s), nombre: null };
}

export function correoDelEvento(evento: Obj): CorreoEntrante {
  const m = (evento.message ?? {}) as Obj;
  const meta = (m.metadata?.email ?? evento.metadata?.email ?? {}) as Obj;
  const s = (m.sender ?? {}) as Obj;
  const desde = partirRemitente(meta.from ?? s.email ?? s.id ?? s.username);
  return {
    email: normalizarEmail(s.email) ?? desde.email,
    nombre: (s.name && !String(s.name).includes('@') ? String(s.name) : null) ?? desde.nombre,
    asunto: meta.subject ?? m.subject ?? null,
  };
}

// El "me gusta" de Messenger llega como sticker con uno de estos ids (chico, mediano, grande).
const LIKES_MESSENGER = new Set(['369239263222822', '369239343222814', '369239383222810']);

/**
 * "like" si mandó el pulgar de Messenger, "otro" si es otro sticker (WhatsApp, Instagram),
 * null si no hay sticker. El asistente no describe ni contesta un sticker suelto
 * (lib/bot/rafaga.ts). Igual que en EcoViva (api/_lib/crm/rafaga.ts).
 */
export function stickerDe(adjuntos: unknown): 'like' | 'otro' | null {
  if (!Array.isArray(adjuntos)) return null;
  let hay = false;
  for (const a of adjuntos as Array<{ type?: string; mimeType?: string; payload?: { sticker_id?: unknown } }>) {
    const id = a?.payload?.sticker_id;
    if (id != null && LIKES_MESSENGER.has(String(id))) return 'like';
    if (id != null || a?.type === 'sticker') hay = true;
  }
  return hay ? 'otro' : null;
}
