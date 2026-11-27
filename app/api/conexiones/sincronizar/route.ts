import { errorJson, requireApi } from '@/lib/crm/panel';
import { sincronizarConversaciones } from '@/lib/zernio/sincronizar';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

/**
 * Trae las conversaciones recientes de Zernio al CRM. Solo lee de Zernio y escribe en la
 * base: no manda mensajes, no avisa y no llama al asistente.
 */
export async function POST() {
  const s = await requireApi();
  if ('error' in s) return s.error;
  try {
    const r = await sincronizarConversaciones(s.db, { maxConversaciones: 300, presupuestoMs: 240_000 });
    return Response.json({ ok: true, ...r });
  } catch (e) {
    return errorJson(e);
  }
}
