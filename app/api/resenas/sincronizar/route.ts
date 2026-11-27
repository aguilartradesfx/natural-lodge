import { requireApi, errorJson } from '@/lib/crm/panel';
import { ErrorCrm } from '@/lib/crm/contactos';
import { sincronizarResenas } from '@/lib/resenas/zernio';
import { ErrorZernio } from '@/lib/zernio/cliente';

// "Sincronizar reseñas": las lee de Zernio (Facebook y Google) y las guarda. Solo lectura
// en Zernio; no responde nada.

export const maxDuration = 120;

export async function POST() {
  const s = await requireApi();
  if ('error' in s) return s.error;
  try {
    return Response.json({ ok: true, ...(await sincronizarResenas(s.db)) });
  } catch (e) {
    return errorJson(e instanceof ErrorZernio ? new ErrorCrm('conexion', `No se pudieron leer las reseñas de Zernio (${e.message}).`) : e);
  }
}
