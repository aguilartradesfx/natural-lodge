import { requireApi, errorJson } from '@/lib/crm/panel';
import { ErrorCrm } from '@/lib/crm/contactos';
import { esPlataformaRegla } from '@/lib/redes/comentarios-reglas';
import { publicacionesProgramadas, publicacionesRecientes } from '@/lib/redes/comentarios-zernio';
import { ErrorZernio } from '@/lib/zernio/cliente';

// Publicaciones para elegir a cuáles aplica una regla (solo lectura en Zernio).
//  ?tipo=recientes&plataforma=instagram&cursor=… → las ya publicadas, con miniatura.
//  ?tipo=programadas → las programadas en Zernio (para "solo las próximas").

export async function GET(req: Request) {
  const s = await requireApi();
  if ('error' in s) return s.error;
  try {
    const u = new URL(req.url);
    if (u.searchParams.get('tipo') === 'programadas') return Response.json({ publicaciones: await publicacionesProgramadas(), siguiente: null });
    const p = u.searchParams.get('plataforma');
    return Response.json(await publicacionesRecientes({ plataforma: esPlataformaRegla(p) ? p : null, cursor: u.searchParams.get('cursor') }));
  } catch (e) {
    return errorJson(e instanceof ErrorZernio ? new ErrorCrm('conexion', `No se pudieron leer las publicaciones de Zernio (${e.message}).`) : e);
  }
}
