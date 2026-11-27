import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { zernio, zernioConfigurado, type Obj } from './cliente';
import { canalDePlataforma, participanteDe, type CanalChat } from './identidad';
import { contactoDelParticipante, procesarMensaje } from './mensajes';
import { ErrorCrm } from '@/lib/crm/contactos';

// Trae las conversaciones recientes de Zernio y sus mensajes al CRM. Hace falta al conectar
// un canal (Zernio reproduce el historial de Instagram y Facebook sin mandar webhooks) y para
// recuperar algo que el webhook no entregó.
//
// SOLO LEE de Zernio (GET) y escribe en nuestra base: no manda nada. Cada mensaje pasa por
// el mismo procesador del webhook con `sincronizando: true` → sin avisos, sin asistente, sin
// pausar a nadie y sin transcribir. No duplica: externo_id 'zernio:<id>' y, contra lo que ya
// vino de GHL, se salta todo lo anterior al último mensaje importado de GHL en cada canal.

export interface ResultadoSincronizacion {
  conversaciones: number;
  /** Conversaciones con mensajes posteriores al corte de GHL (se leyeron sus mensajes). */
  leidas: number;
  /** Conversaciones viejas que solo se enlazaron a un contacto ya existente. */
  enlazadas: number;
  guardados: number;
  duplicados: number;
  ignorados: number;
  errores: number;
  /** Se cortó por tiempo o por tope: se puede volver a correr y sigue. */
  incompleta: boolean;
  cortes: Partial<Record<CanalChat, string>>;
}

type Pagina = { data?: Obj[]; pagination?: { hasMore?: boolean; nextCursor?: string } };

const PARALELO = 6;

/** Corre `fn` sobre la lista con a lo sumo `n` a la vez. */
async function enParalelo<T>(lista: T[], n: number, fn: (x: T) => Promise<void>): Promise<void> {
  let i = 0;
  const trabajadores = Array.from({ length: Math.min(n, lista.length) }, async () => {
    while (i < lista.length) await fn(lista[i++]);
  });
  await Promise.all(trabajadores);
}

/** Lo anterior a esto en cada canal ya está en el historial (vino de GHL con otro id). */
export async function cortesGhl(db: SupabaseClient): Promise<Partial<Record<CanalChat, string>>> {
  const cortes: Partial<Record<CanalChat, string>> = {};
  for (const canal of ['whatsapp', 'instagram', 'messenger'] as CanalChat[]) {
    const { data, error } = await db
      .from('actividades')
      .select('ocurrio_at')
      .eq('tipo', canal)
      .like('externo_id', 'ghl:%')
      .order('ocurrio_at', { ascending: false })
      .limit(1);
    if (error) throw new Error(`No se pudo leer el corte de GHL (${error.message})`);
    if (data?.[0]?.ocurrio_at) cortes[canal] = new Date(data[0].ocurrio_at as string).toISOString();
  }
  return cortes;
}

/** Arma un evento message.* (la forma del webhook) a partir de un mensaje del listado. */
export function eventoDesdeListado(conv: Obj, m: Obj): Obj {
  const entrante = m.direction === 'incoming';
  return {
    id: `sync_${m.id}`,
    event: entrante ? 'message.received' : 'message.sent',
    message: {
      id: m.id,
      conversationId: conv.id,
      accountId: conv.accountId,
      platform: m.platform ?? conv.platform,
      platformMessageId: m.platformMessageId ?? m.id,
      direction: m.direction,
      text: m.message ?? m.text ?? null,
      attachments: m.attachments ?? [],
      isStoryMention: m.isStoryMention ?? false,
      isDeleted: m.isDeleted ?? false,
      sender: entrante
        ? {
            id: m.senderId,
            name: m.senderName,
            username: m.senderUsername,
            phoneNumber: m.senderPhoneNumber,
            businessScopedUserId: conv.businessScopedUserId,
          }
        : undefined,
      sentAt: m.createdAt ?? m.sentAt,
      sentVia: m.sentVia ?? null,
    },
    conversation: {
      id: conv.id,
      platform: conv.platform,
      accountId: conv.accountId,
      participantId: conv.participantId,
      participantName: conv.participantName,
      participantPicture: conv.participantPicture,
      participantUsername: conv.participantUsername ?? conv.instagramProfile?.username,
      businessScopedUserId: conv.businessScopedUserId,
    },
    account: { accountId: conv.accountId, platform: conv.platform },
    metadata: { sincronizacion: true },
  };
}

export async function sincronizarConversaciones(
  db: SupabaseClient,
  opts: { maxConversaciones?: number; presupuestoMs?: number } = {},
): Promise<ResultadoSincronizacion> {
  if (!zernioConfigurado()) throw new ErrorCrm('conexion', 'Zernio no está configurado en el servidor (falta ZERNIO_API_KEY).');
  const tope = opts.maxConversaciones ?? 300;
  const limiteTiempo = Date.now() + (opts.presupuestoMs ?? 240_000);
  const cortes = await cortesGhl(db);
  const r: ResultadoSincronizacion = {
    conversaciones: 0,
    leidas: 0,
    enlazadas: 0,
    guardados: 0,
    duplicados: 0,
    ignorados: 0,
    errores: 0,
    incompleta: false,
    cortes,
  };

  let cursor: string | undefined;
  do {
    const q = new URLSearchParams({ limit: '50', ...(cursor ? { cursor } : {}) });
    const pagina = await zernio<Pagina>(`/inbox/conversations?${q}`);
    // Varias conversaciones a la vez (son independientes); los mensajes de cada una, en orden.
    const lote: Obj[] = [];
    for (const conv of pagina.data ?? []) {
      if (r.conversaciones >= tope || Date.now() > limiteTiempo) {
        r.incompleta = true;
        break;
      }
      if (!canalDePlataforma(conv.platform) || !conv.id || !conv.accountId) continue;
      r.conversaciones++;
      lote.push(conv);
    }
    await enParalelo(lote, PARALELO, async (conv) => {
      const canal = canalDePlataforma(conv.platform)!;
      try {
        const corte = cortes[canal];
        const actualizada = Date.parse(String(conv.updatedTime ?? ''));
        if (corte && Number.isFinite(actualizada) && actualizada <= Date.parse(corte)) {
          // Nada nuevo desde GHL: solo se enlaza la conversación al contacto que ya existe,
          // para poder responderle desde el panel. Nunca crea contactos.
          if (await enlazarSinCrear(db, conv)) r.enlazadas++;
          return;
        }
        r.leidas++;
        const msgs = await zernio<{ messages?: Obj[] }>(
          `/inbox/conversations/${encodeURIComponent(conv.id)}/messages?${new URLSearchParams({ accountId: conv.accountId, limit: '100', sortOrder: 'desc' })}`,
        );
        // Del más viejo al más nuevo, para que el historial quede en orden.
        for (const m of [...(msgs.messages ?? [])].reverse()) {
          if (m.isDeleted) continue;
          const fecha = Date.parse(String(m.createdAt ?? m.sentAt ?? ''));
          if (corte && Number.isFinite(fecha) && fecha <= Date.parse(corte)) continue;
          const res = await procesarMensaje(db, eventoDesdeListado(conv, m), { sincronizando: true });
          if (res === 'procesado') r.guardados++;
          else if (res === 'duplicado') r.duplicados++;
          else r.ignorados++;
        }
      } catch (e) {
        r.errores++;
        console.error(`zernio: no se pudo sincronizar la conversación ${conv.id}`, e);
      }
    });
    cursor = !r.incompleta && pagina.pagination?.hasMore ? pagina.pagination.nextCursor : undefined;
    if (cursor && (r.conversaciones >= tope || Date.now() > limiteTiempo)) {
      r.incompleta = true;
      cursor = undefined;
    }
  } while (cursor);
  return r;
}

async function enlazarSinCrear(db: SupabaseClient, conv: Obj): Promise<boolean> {
  const { data: ya } = await db.from('contacto_canales').select('id').eq('proveedor', 'zernio').eq('conversacion_id', String(conv.id)).limit(1);
  if (ya?.length) return false;
  const evento = eventoDesdeListado(conv, { id: 'enlace', direction: 'incoming', senderId: conv.participantId, senderName: conv.participantName, senderUsername: conv.participantUsername });
  const p = participanteDe(evento);
  if (!p || !p.externoId) return false;
  const encontrado = await contactoDelParticipante(db, p, evento, { crear: false });
  return !!encontrado;
}
