import { requireApi, errorJson } from '@/lib/crm/panel';
import { ErrorCrm } from '@/lib/crm/contactos';
import { comentariosRecientesZernio } from '@/lib/redes/comentarios-zernio';
import { ErrorZernio } from '@/lib/zernio/cliente';

// Los últimos comentarios en Instagram y Facebook, leídos en vivo de Zernio (solo lectura).

export const maxDuration = 60;

export async function GET() {
  const s = await requireApi();
  if ('error' in s) return s.error;
  try {
    const comentarios = await comentariosRecientesZernio({ publicaciones: 8 });
    // A quién del CRM corresponde cada comentario (si ya llegó por el webhook).
    const ids = comentarios.map((c) => `zernio:comentario:${c.id}`);
    const { data } = ids.length ? await s.db.from('actividades').select('externo_id, contacto_id').in('externo_id', ids) : { data: [] };
    const contactos = new Map(((data ?? []) as { externo_id: string; contacto_id: string }[]).map((a) => [a.externo_id.replace('zernio:comentario:', ''), a.contacto_id]));
    return Response.json({ comentarios: comentarios.map((c) => ({ ...c, contactoId: contactos.get(c.id) ?? null })) });
  } catch (e) {
    return errorJson(e instanceof ErrorZernio ? new ErrorCrm('conexion', `No se pudieron leer los comentarios de Zernio (${e.message}).`) : e);
  }
}
