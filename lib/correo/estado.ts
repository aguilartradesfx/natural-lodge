import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { leerAjuste } from '@/lib/ajustes';
import { urlPanel } from '@/lib/bot/acciones';
import { resend, resendConfigurado } from '@/lib/resend/cliente';
import { armarEstadoCorreo, type DominioResend, type EstadoCorreo, type WebhookResend } from './estado-reglas';

/** Cómo está el correo en Resend ahora (para Conexiones). Nunca lanza: el error va en `error`. */
export async function estadoCorreo(db: SupabaseClient): Promise<EstadoCorreo> {
  const ajuste = await leerAjuste(db, 'correo_saliente');
  let dominios: DominioResend[] = [];
  let webhooks: WebhookResend[] = [];
  let error: string | null = null;
  if (resendConfigurado()) {
    try {
      const [d, w] = await Promise.all([resend<{ data?: DominioResend[] }>('/domains'), resend<{ data?: WebhookResend[] }>('/webhooks')]);
      webhooks = w.data ?? [];
      // La lista no trae los registros DNS: se piden los de los dominios que reciben.
      dominios = await Promise.all(
        (d.data ?? []).map(async (x) => (x.capabilities?.receiving === 'enabled' ? { ...x, ...(await resend<DominioResend>(`/domains/${x.id}`)) } : x)),
      );
    } catch (e) {
      error = e instanceof Error ? e.message : String(e);
    }
  }
  return armarEstadoCorreo({
    clave: resendConfigurado(),
    desde: process.env.RESEND_FROM?.trim() || null,
    responderA: ajuste.responder_a,
    copiaA: ajuste.copia_respuestas_a ?? null,
    secreto: !!process.env.RESEND_WEBHOOK_SECRET,
    dominios,
    webhooks,
    urlWebhook: urlPanel('/api/webhooks/resend'),
    error,
  });
}
