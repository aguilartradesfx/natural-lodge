import { after } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { firmaZernioValida, type Obj } from '@/lib/zernio/cliente';
import { logWorkflowError } from '@/lib/error-log';
import { procesarEventoMensaje } from '@/lib/zernio/mensajes';
import { procesarEventoCuenta } from '@/lib/zernio/cuentas';
import { procesarEventoComentario } from '@/lib/redes/comentarios';
import { procesarEventoResena } from '@/lib/resenas/eventos';
import { procesarEventoPublicacion } from '@/lib/redes/publicaciones';
import { procesarEventoCorreo } from '@/lib/correo/eventos';

// Webhook de Zernio: mensajes de WhatsApp / Instagram / Messenger, comentarios,
// reseñas, publicaciones y cambios de cuentas. Un solo endpoint para todo.
//
// Contrato de Zernio (docs/zernio/llms-full.txt, sección "# Webhooks"):
//  - Contestar 2xx en menos de 5 s → el evento se guarda en zernio_eventos y se
//    procesa después de responder (after()).
//  - Puede llegar repetido → se deduplica por el id del evento (X-Zernio-Event-Id).
//  - Firma: X-Zernio-Signature = HMAC-SHA256 hex del cuerpo crudo con ZERNIO_WEBHOOK_SECRET.
//
// Cada tipo de evento lo procesa su módulo. Un handler que lanza deja el evento en
// estado "error" con el mensaje, para verlo y reprocesarlo.

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 300;

type Handler = (db: ReturnType<typeof createAdminClient>, evento: Obj) => Promise<'procesado' | 'ignorado' | 'duplicado'>;

function handlerDe(tipo: string): Handler | null {
  if (tipo.startsWith('message.')) return procesarEventoMensaje;
  if (tipo === 'comment.received') return procesarEventoComentario;
  if (tipo.startsWith('review.')) return procesarEventoResena;
  if (tipo.startsWith('post.')) return procesarEventoPublicacion;
  if (tipo.startsWith('email.')) return procesarEventoCorreo;
  if (tipo.startsWith('account.') || tipo.startsWith('whatsapp.')) return procesarEventoCuenta;
  return null;
}

export async function POST(req: Request) {
  const cuerpo = await req.text();
  const secreto = process.env.ZERNIO_WEBHOOK_SECRET;
  if (!secreto) {
    // Falla cerrado: sin secreto cualquiera podría inyectar mensajes falsos al CRM.
    return Response.json({ error: 'Webhook sin configurar (falta ZERNIO_WEBHOOK_SECRET)' }, { status: 503 });
  }
  if (!firmaZernioValida(cuerpo, req.headers.get('x-zernio-signature'), secreto)) {
    return Response.json({ error: 'Firma inválida' }, { status: 401 });
  }

  let evento: Obj;
  try {
    evento = JSON.parse(cuerpo);
  } catch {
    return Response.json({ error: 'JSON inválido' }, { status: 400 });
  }
  const tipo = String(evento.event ?? req.headers.get('x-zernio-event') ?? '');
  const eventoId = String(evento.id ?? req.headers.get('x-zernio-event-id') ?? '') || null;

  const db = createAdminClient();
  const { data: fila, error } = await db
    .from('zernio_eventos')
    .insert({ evento_id: eventoId, tipo, payload: evento })
    .select('id')
    .single();
  if (error) {
    if (error.code === '23505') return Response.json({ ok: true, duplicado: true });
    console.error('zernio: no se pudo guardar el evento', error);
    // 500 → Zernio reintenta. Mejor eso que perder un mensaje de un huésped.
    return Response.json({ error: 'No se pudo guardar el evento' }, { status: 500 });
  }

  if (tipo === 'webhook.test') {
    await db.from('zernio_eventos').update({ estado: 'procesado', procesado_at: new Date().toISOString() }).eq('id', fila.id);
    return Response.json({ ok: true, prueba: true });
  }

  const handler = handlerDe(tipo);
  if (!handler) {
    await db.from('zernio_eventos').update({ estado: 'ignorado', procesado_at: new Date().toISOString() }).eq('id', fila.id);
    return Response.json({ ok: true, ignorado: true });
  }

  after(async () => {
    try {
      const resultado = await handler(db, evento);
      await db
        .from('zernio_eventos')
        .update({ estado: resultado, procesado_at: new Date().toISOString() })
        .eq('id', fila.id);
    } catch (e) {
      const mensaje = e instanceof Error ? e.message : String(e);
      await db.from('zernio_eventos').update({ estado: 'error', error: mensaje.slice(0, 2000), procesado_at: new Date().toISOString() }).eq('id', fila.id);
      await logWorkflowError({ workflow: 'zernio_webhook', node: tipo, error: e, context: { eventoId } });
    }
  });

  return Response.json({ ok: true });
}
