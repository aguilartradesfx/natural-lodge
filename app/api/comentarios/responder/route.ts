import { requireApi, errorJson, cuerpoJson } from '@/lib/crm/panel';
import { ErrorCrm, registrarActividad } from '@/lib/crm/contactos';
import { esPlataformaRegla } from '@/lib/redes/comentarios-reglas';
import { responderComentarioZernio } from '@/lib/redes/comentarios-zernio';
import { ErrorZernio } from '@/lib/zernio/cliente';

// "Responder" desde la pestaña Comentarios recientes: publica la respuesta debajo del
// comentario (botón explícito) y la deja en el historial del contacto si lo conocemos.

function huella(t: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < t.length; i++) {
    h ^= t.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36);
}

export async function POST(req: Request) {
  const s = await requireApi();
  if ('error' in s) return s.error;
  try {
    const b = await cuerpoJson<Record<string, unknown>>(req);
    const postId = String(b.postId ?? '').trim();
    const accountId = String(b.accountId ?? '').trim();
    const commentId = String(b.commentId ?? '').trim();
    const mensaje = String(b.mensaje ?? '').trim();
    const plataforma = esPlataformaRegla(b.plataforma) ? b.plataforma : null;
    if (!postId || !accountId || !commentId) throw new ErrorCrm('datos', 'Falta saber a qué comentario responder.');
    if (!mensaje) throw new ErrorCrm('datos', 'Escribí la respuesta.');
    if (mensaje.length > 1000) throw new ErrorCrm('datos', 'La respuesta es demasiado larga (máximo 1000 caracteres).');

    let respuestaId: string | null;
    try {
      respuestaId = await responderComentarioZernio({ postId, accountId, commentId, mensaje, claveIdempotencia: `nlcn-com-${commentId}-${huella(mensaje)}` });
    } catch (e) {
      if (e instanceof ErrorZernio) throw new ErrorCrm('conexion', `Zernio no publicó la respuesta: ${e.message}`);
      throw e;
    }

    let contactoId = b.contactoId ? String(b.contactoId) : null;
    if (!contactoId) {
      const { data } = await s.db.from('actividades').select('contacto_id').eq('externo_id', `zernio:comentario:${commentId}`).maybeSingle();
      contactoId = data?.contacto_id ?? null;
    }
    if (contactoId) {
      try {
        await registrarActividad(s.db, {
          contacto_id: contactoId,
          tipo: 'comentario',
          direccion: 'saliente',
          contenido: mensaje,
          datos: { proveedor: 'zernio', plataforma, en_respuesta_a: commentId, post_id: postId, cuenta_id: accountId },
          autor: s.autor,
          externo_id: respuestaId ? `zernio:comentario:${respuestaId}` : null,
        });
      } catch (e) {
        console.error('comentarios: la respuesta salió pero no quedó en el historial', e);
      }
    }
    return Response.json({ ok: true, respuestaId });
  } catch (e) {
    return errorJson(e);
  }
}
