import { createAdminClient } from '@/lib/supabase/admin';
import { logWorkflowError } from '@/lib/error-log';
import { firmaResendValida } from '@/lib/resend/firma';
import { procesarEventoResend } from '@/lib/correo/resend-eventos';

// Webhook de Resend: correos que entran (respuestas de huéspedes y agencias), rebotes y quejas
// de spam de lo que mandamos. Lo procesa lib/correo/resend-eventos.ts.
//
//  - Firma Svix (svix-id / svix-timestamp / svix-signature) con RESEND_WEBHOOK_SECRET.
//  - Se procesa antes de contestar: si algo falla, 500 y Resend reintenta (con espera
//    creciente). Repetidos no duplican: el correo recibido se guarda con un externo_id único.

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function POST(req: Request) {
  const cuerpo = await req.text();
  const secreto = process.env.RESEND_WEBHOOK_SECRET;
  if (!secreto) {
    // Falla cerrado: sin secreto cualquiera podría inyectar correos falsos al CRM.
    return Response.json({ error: 'Webhook sin configurar (falta RESEND_WEBHOOK_SECRET)' }, { status: 503 });
  }
  if (!firmaResendValida(cuerpo, req.headers, secreto)) {
    return Response.json({ error: 'Firma inválida' }, { status: 401 });
  }

  let evento: Record<string, unknown>;
  try {
    evento = JSON.parse(cuerpo);
  } catch {
    return Response.json({ error: 'JSON inválido' }, { status: 400 });
  }

  const tipo = String(evento.type ?? '');
  try {
    const resultado = await procesarEventoResend(createAdminClient(), evento);
    return Response.json({ ok: true, resultado });
  } catch (e) {
    await logWorkflowError({ workflow: 'resend_webhook', node: tipo, error: e, context: { svixId: req.headers.get('svix-id') } });
    return Response.json({ error: 'No se pudo procesar el evento' }, { status: 500 });
  }
}
