import { requireApi, errorJson, cuerpoJson } from '@/lib/crm/panel';
import { ErrorCrm } from '@/lib/crm/contactos';
import { leerRegla } from '@/lib/redes/comentarios-datos';
import { activarEnZernio, estadisticasRegla, pausarEnZernio } from '@/lib/redes/comentarios-zernio';

// La regla en Zernio.
//  - GET: estadísticas y registros de sus automatizaciones (solo lectura).
//  - POST { accion: 'activar' | 'pausar', ensayo? }: el botón "Activar en Instagram/Facebook"
//    (crea o actualiza las automatizaciones nativas de Zernio, que mandan el DM y la
//    respuesta pública) o "Pausar". Con ensayo: true solo devuelve lo que se mandaría.

export const maxDuration = 60;

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_req: Request, { params }: Ctx) {
  const s = await requireApi();
  if ('error' in s) return s.error;
  try {
    const { id } = await params;
    const regla = await leerRegla(s.db, id);
    if (!regla) throw new ErrorCrm('no_encontrado', 'La regla no existe.');
    if (!regla.zernio_ids.length) return Response.json({ automatizaciones: [], registros: [], sinCoincidencia: { total: 0, dias: null, ejemplos: [] } });
    return Response.json(await estadisticasRegla(regla));
  } catch (e) {
    return errorJson(e);
  }
}

export async function POST(req: Request, { params }: Ctx) {
  const s = await requireApi();
  if ('error' in s) return s.error;
  try {
    const { id } = await params;
    const { accion, ensayo } = await cuerpoJson<{ accion?: string; ensayo?: boolean }>(req);
    const regla = await leerRegla(s.db, id);
    if (!regla) throw new ErrorCrm('no_encontrado', 'La regla no existe.');
    if (accion === 'activar') return Response.json({ ok: true, resultado: await activarEnZernio(s.db, regla, { ensayo: ensayo === true }) });
    if (accion === 'pausar') {
      await pausarEnZernio(s.db, regla);
      return Response.json({ ok: true });
    }
    throw new ErrorCrm('datos', 'Acción desconocida.');
  } catch (e) {
    return errorJson(e);
  }
}
