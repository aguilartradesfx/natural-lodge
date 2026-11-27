import { errorJson, requireApi } from '@/lib/crm/panel';
import { estadoWebhook, registrarWebhook } from '@/lib/bandeja/conexiones';

export const dynamic = 'force-dynamic';

/**
 * Registra el webhook en Zernio apuntando a este sitio. EFECTO REAL: Zernio empieza a mandar
 * los mensajes de los huéspedes acá. Solo desde el botón de Conexiones.
 */
export async function POST() {
  const s = await requireApi();
  if ('error' in s) return s.error;
  try {
    const webhook = await registrarWebhook();
    console.info(`conexiones: ${s.autor} registró el webhook de Zernio → ${webhook.url}`);
    return Response.json({ ok: true, webhook, estado: await estadoWebhook() });
  } catch (e) {
    return errorJson(e);
  }
}
