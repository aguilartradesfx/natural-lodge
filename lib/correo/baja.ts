import 'server-only';
import { createHmac, timingSafeEqual } from 'node:crypto';

// Enlace para darse de baja de los correos (CASL: los prospectos son canadienses y cada
// correo comercial necesita un modo simple de no recibir más). El enlace lleva el id del
// contacto y una firma HMAC, así nadie puede dar de baja a otro cambiando el id.
// Lo atiende app/api/webhooks/baja-correo/route.ts (pública, como los webhooks).

function secreto(): string {
  return process.env.CORREO_BAJA_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY || '';
}

/** URL pública del panel (para enlaces que salen en correos). */
export function urlPublica(): string {
  const propia = process.env.APP_URL || process.env.NEXT_PUBLIC_APP_URL;
  if (propia) return propia.replace(/\/+$/, '');
  if (process.env.VERCEL_PROJECT_PRODUCTION_URL) return `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`;
  return 'https://natural-lodge.vercel.app';
}

export function firmaBaja(contactoId: string): string {
  return createHmac('sha256', secreto()).update(`baja:${contactoId}`).digest('hex').slice(0, 32);
}

export function firmaBajaValida(contactoId: string, firma: string | null | undefined): boolean {
  if (!contactoId || !firma || !secreto()) return false;
  const a = Buffer.from(firmaBaja(contactoId));
  const b = Buffer.from(String(firma));
  return a.length === b.length && timingSafeEqual(a, b);
}

export function enlaceBaja(contactoId: string): string {
  return `${urlPublica()}/api/webhooks/baja-correo?c=${encodeURIComponent(contactoId)}&f=${firmaBaja(contactoId)}`;
}
