import { ErrorCrm } from '@/lib/crm/contactos';
import { cuerpoJson, errorJson, requireApi } from '@/lib/crm/panel';
import { unirContactos, vistaPreviaUnion } from '@/lib/contactos/union-db';

export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ id: string }> };

/** Qué va a pasar si se une ?otro=<id> dentro de este contacto (no cambia nada). */
export async function GET(req: Request, { params }: Ctx) {
  const s = await requireApi();
  if ('error' in s) return s.error;
  try {
    const { id } = await params;
    const otro = new URL(req.url).searchParams.get('otro') ?? '';
    return Response.json(await vistaPreviaUnion(s.db, id, otro));
  } catch (e) {
    return errorJson(e);
  }
}

/**
 * Une { otro } dentro de este contacto: le pasa historial, tareas, oportunidades,
 * canales y reservas, completa los datos vacíos y borra el otro. Todo o nada.
 */
export async function POST(req: Request, { params }: Ctx) {
  const s = await requireApi();
  if ('error' in s) return s.error;
  try {
    const { id } = await params;
    const b = await cuerpoJson(req);
    if (typeof b.otro !== 'string') throw new ErrorCrm('datos', 'Elegí el contacto que querés unir.');
    return Response.json({ movidos: await unirContactos(s.db, id, b.otro, s.autor) });
  } catch (e) {
    return errorJson(e);
  }
}
