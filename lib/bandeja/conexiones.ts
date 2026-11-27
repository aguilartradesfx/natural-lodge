import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { ErrorCrm } from '@/lib/crm/contactos';
import { cuentasZernio, ErrorZernio, zernio, zernioConfigurado, type CuentaZernio, type Obj } from '@/lib/zernio/cliente';
import { procesarMensaje } from '@/lib/zernio/mensajes';
import { procesarEventoCuenta } from '@/lib/zernio/cuentas';
import { procesarEventoComentario } from '@/lib/redes/comentarios';
import { procesarEventoResena } from '@/lib/resenas/eventos';
import { procesarEventoPublicacion } from '@/lib/redes/publicaciones';
import { procesarEventoCorreo } from '@/lib/correo/eventos';

// Página Conexiones: qué cuentas hay en Zernio y en qué estado, si el webhook está
// registrado y apunta a este sitio, los últimos eventos recibidos (para depurar) y el
// reproceso de un evento que falló.
//
// Registrar el webhook (POST /v1/webhooks/settings) hace que Zernio mande el tráfico real
// (mensajes de huéspedes) a este sitio: solo con el botón del panel, nunca solo.

/** Eventos a los que se suscribe el webhook del panel. */
export const EVENTOS_WEBHOOK = [
  'message.received',
  'message.sent',
  'message.delivered',
  'message.read',
  'message.failed',
  'comment.received',
  'review.new',
  'review.updated',
  'post.published',
  'post.failed',
  'post.partial',
  'account.disconnected',
  'account.connected',
  'email.bounced',
  'email.thread_replied',
] as const;

export const NOMBRE_WEBHOOK = 'Natural Lodge · panel';

/** URL pública del webhook (producción). */
export function urlWebhook(): string {
  const base =
    process.env.PANEL_URL_PUBLICA ??
    (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : 'https://natural-lodge.vercel.app');
  return `${base.replace(/\/+$/, '')}/api/webhooks/zernio`;
}

export interface WebhookZernio {
  id: string;
  nombre: string | null;
  url: string;
  eventos: string[];
  activo: boolean;
}

export interface EstadoWebhook {
  /** ZERNIO_WEBHOOK_SECRET está puesto en el servidor. */
  secreto: boolean;
  url: string;
  /** El webhook de Zernio que apunta a nuestra URL, si existe. */
  registrado: WebhookZernio | null;
  /** Eventos de EVENTOS_WEBHOOK que le faltan al registrado. */
  faltan: string[];
  otros: WebhookZernio[];
  error: string | null;
}

function leerWebhook(w: Obj): WebhookZernio {
  return {
    id: String(w._id ?? w.id ?? ''),
    nombre: w.name ?? null,
    url: String(w.url ?? ''),
    eventos: Array.isArray(w.events) ? w.events.map(String) : [],
    activo: w.isActive !== false,
  };
}

export async function estadoWebhook(): Promise<EstadoWebhook> {
  const url = urlWebhook();
  const base: EstadoWebhook = { secreto: !!process.env.ZERNIO_WEBHOOK_SECRET, url, registrado: null, faltan: [...EVENTOS_WEBHOOK], otros: [], error: null };
  if (!zernioConfigurado()) return { ...base, error: 'Falta ZERNIO_API_KEY en el servidor.' };
  try {
    const r = await zernio<Obj>('/webhooks/settings');
    const lista: WebhookZernio[] = ((r?.webhooks ?? r?.data ?? []) as Obj[]).map(leerWebhook);
    const nuestro = lista.find((w) => w.url.replace(/\/+$/, '') === url) ?? null;
    return {
      ...base,
      registrado: nuestro,
      faltan: nuestro ? EVENTOS_WEBHOOK.filter((e) => !nuestro.eventos.includes(e)) : [...EVENTOS_WEBHOOK],
      otros: lista.filter((w) => w !== nuestro),
    };
  } catch (e) {
    return { ...base, error: e instanceof Error ? e.message : String(e) };
  }
}

/**
 * Registra (o actualiza) el webhook en Zernio apuntando a este sitio. EFECTO REAL: desde ese
 * momento Zernio manda los mensajes de los huéspedes acá. Solo lo llama el botón del panel.
 */
export async function registrarWebhook(): Promise<WebhookZernio> {
  const secreto = process.env.ZERNIO_WEBHOOK_SECRET;
  if (!secreto) throw new ErrorCrm('datos', 'Primero hay que poner ZERNIO_WEBHOOK_SECRET en las variables del servidor (Vercel) y volver a desplegar.');
  if (!zernioConfigurado()) throw new ErrorCrm('conexion', 'Falta ZERNIO_API_KEY en el servidor.');
  const url = urlWebhook();
  if (/localhost|127\.0\.0\.1/.test(url)) throw new ErrorCrm('datos', 'La URL del webhook apunta a esta computadora: solo se registra desde el panel en producción.');
  const estado = await estadoWebhook();
  const cuerpo = { name: NOMBRE_WEBHOOK, url, secret: secreto, events: [...EVENTOS_WEBHOOK] };
  try {
    const r = estado.registrado
      ? // Update webhook settings: PUT con el _id en el cuerpo (docs: /webhooks/update-webhook-settings).
        await zernio<Obj>('/webhooks/settings', { method: 'PUT', body: JSON.stringify({ _id: estado.registrado.id, ...cuerpo, isActive: true }) })
      : await zernio<Obj>('/webhooks/settings', { method: 'POST', body: JSON.stringify(cuerpo) });
    return leerWebhook((r?.webhook ?? r?.data ?? r ?? {}) as Obj);
  } catch (e) {
    if (e instanceof ErrorZernio) {
      if (e.estado === 403) throw new ErrorCrm('conexion', `Zernio no dejó registrar el webhook: ${e.message.replace(/^Zernio \d+:\s*/, '')}`);
      throw new ErrorCrm('conexion', `No se pudo registrar el webhook (${e.message}).`);
    }
    throw e;
  }
}

export interface CuentaVista {
  id: string;
  plataforma: string;
  usuario: string | null;
  nombre: string | null;
  foto: string | null;
  url: string | null;
  activa: boolean;
  necesitaReconexion: boolean;
  seguidores: number | null;
  telefono: string | null;
}

export interface EventoVista {
  id: string;
  tipo: string | null;
  estado: string;
  error: string | null;
  recibido_at: string;
  procesado_at: string | null;
  resumen: string | null;
}

function resumenEvento(p: Obj): string | null {
  const m = p.message ?? {};
  const quien = m.sender?.name ?? p.conversation?.participantName ?? p.comment?.author?.name ?? p.review?.reviewer?.name ?? p.account?.username ?? null;
  const texto = m.text ?? p.comment?.text ?? p.review?.comment ?? null;
  const red = m.platform ?? p.account?.platform ?? null;
  const partes = [red, quien, typeof texto === 'string' ? `“${texto.replace(/\s+/g, ' ').slice(0, 80)}”` : null].filter(Boolean);
  return partes.length ? partes.join(' · ') : null;
}

export async function leerConexiones(db: SupabaseClient): Promise<{
  configurado: boolean;
  cuentas: CuentaVista[];
  errorCuentas: string | null;
  webhook: EstadoWebhook;
  eventos: EventoVista[];
  conteoEventos: Record<string, number>;
}> {
  const configurado = zernioConfigurado();
  let cuentas: CuentaZernio[] = [];
  let errorCuentas: string | null = null;
  if (configurado) {
    try {
      cuentas = await cuentasZernio({ fresco: true });
    } catch (e) {
      errorCuentas = e instanceof Error ? e.message : String(e);
    }
  } else errorCuentas = 'Falta ZERNIO_API_KEY en el servidor.';

  const [webhook, eventos, errores] = await Promise.all([
    estadoWebhook(),
    db.from('zernio_eventos').select('id, tipo, estado, error, recibido_at, procesado_at, payload').order('recibido_at', { ascending: false }).limit(30),
    db.from('zernio_eventos').select('estado').gte('recibido_at', new Date(Date.now() - 7 * 86_400_000).toISOString()).limit(5000),
  ]);
  const conteoEventos: Record<string, number> = {};
  for (const f of (errores.data ?? []) as { estado: string }[]) conteoEventos[f.estado] = (conteoEventos[f.estado] ?? 0) + 1;

  return {
    configurado,
    cuentas: cuentas.map((c) => ({
      id: c.id,
      plataforma: c.plataforma,
      usuario: c.usuario,
      nombre: c.nombre,
      foto: c.foto,
      url: c.url,
      activa: c.activa,
      necesitaReconexion: c.necesitaReconexion,
      seguidores: c.seguidores,
      telefono: c.telefono,
    })),
    errorCuentas,
    webhook,
    eventos: ((eventos.data ?? []) as { id: string; tipo: string | null; estado: string; error: string | null; recibido_at: string; procesado_at: string | null; payload: Obj }[]).map((e) => ({
      id: e.id,
      tipo: e.tipo,
      estado: e.estado,
      error: e.error,
      recibido_at: e.recibido_at,
      procesado_at: e.procesado_at,
      resumen: resumenEvento(e.payload ?? {}),
    })),
    conteoEventos,
  };
}

type Handler = (db: SupabaseClient, evento: Obj) => Promise<'procesado' | 'ignorado' | 'duplicado'>;

/** El mismo reparto que app/api/webhooks/zernio/route.ts (allá no se puede exportar), salvo los mensajes. */
function handlerDe(tipo: string): Handler | null {
  // Un mensaje reprocesado se guarda sin avisar ni pasarle el turno al asistente (llegaría tarde).
  if (tipo.startsWith('message.')) return (db, evento) => procesarMensaje(db, evento, { reproceso: true });
  if (tipo === 'comment.received') return procesarEventoComentario;
  if (tipo.startsWith('review.')) return procesarEventoResena;
  if (tipo.startsWith('post.')) return procesarEventoPublicacion;
  if (tipo.startsWith('email.')) return procesarEventoCorreo;
  if (tipo.startsWith('account.') || tipo.startsWith('whatsapp.')) return procesarEventoCuenta;
  return null;
}

/** Vuelve a correr un evento guardado (p. ej. uno que quedó en error). */
export async function reprocesarEvento(db: SupabaseClient, id: string): Promise<{ estado: string; error: string | null }> {
  const { data: fila, error } = await db.from('zernio_eventos').select('id, tipo, payload').eq('id', id).maybeSingle();
  if (error) throw new Error(`No se pudo leer el evento (${error.message})`);
  if (!fila) throw new ErrorCrm('no_encontrado', 'Ese evento ya no existe.');
  const tipo = String(fila.tipo ?? fila.payload?.event ?? '');
  const handler = handlerDe(tipo);
  const ahora = new Date().toISOString();
  if (!handler) {
    await db.from('zernio_eventos').update({ estado: 'ignorado', error: null, procesado_at: ahora }).eq('id', id);
    return { estado: 'ignorado', error: null };
  }
  try {
    const estado = await handler(db, fila.payload as Obj);
    await db.from('zernio_eventos').update({ estado, error: null, procesado_at: new Date().toISOString() }).eq('id', id);
    return { estado, error: null };
  } catch (e) {
    const mensaje = (e instanceof Error ? e.message : String(e)).slice(0, 2000);
    await db.from('zernio_eventos').update({ estado: 'error', error: mensaje, procesado_at: new Date().toISOString() }).eq('id', id);
    return { estado: 'error', error: mensaje };
  }
}
