import { requireApi, errorJson } from '@/lib/crm/panel';
import { ErrorCrm } from '@/lib/crm/contactos';
import { guardarAjuste, leerAjuste } from '@/lib/ajustes';
import { estadoCorreo } from '@/lib/correo/estado';

export const dynamic = 'force-dynamic';

// "Recibir las respuestas acá" (Conexiones → Correo): cuando el dominio de recepción de Resend
// ya está verificado, los correos pasan a tener "responder a" en ese dominio (las respuestas
// entran al panel). Lo que antes era "responder a" queda como buzón que recibe la copia.
export async function POST() {
  const s = await requireApi();
  if ('error' in s) return s.error;
  try {
    const estado = await estadoCorreo(s.db);
    const r = estado.recepcion;
    if (!r?.verificada) throw new ErrorCrm('datos', 'El dominio para recibir todavía no está verificado en Resend.');
    const local = (process.env.RESEND_FROM ?? '').split('@')[0]?.replace(/^.*</, '').trim() || 'reservaciones';
    const nuevo = `${local}@${r.dominio}`.toLowerCase();
    const actual = await leerAjuste(s.db, 'correo_saliente');
    const copia = actual.copia_respuestas_a ?? (actual.responder_a && actual.responder_a.toLowerCase() !== nuevo ? actual.responder_a : null);
    const guardado = await guardarAjuste(s.db, 'correo_saliente', { responder_a: nuevo, copia_respuestas_a: copia }, s.autor);
    return Response.json({ ok: true, responder_a: guardado.responder_a, copia_respuestas_a: guardado.copia_respuestas_a ?? null });
  } catch (e) {
    return errorJson(e);
  }
}
