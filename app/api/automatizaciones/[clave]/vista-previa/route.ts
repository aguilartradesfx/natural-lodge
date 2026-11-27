import { cuerpoJson, errorJson, requireApi } from '@/lib/crm/panel';
import { ErrorCrm } from '@/lib/crm/contactos';
import { vistaPrevia } from '@/lib/automatizaciones/motor';

export const dynamic = 'force-dynamic';

// POST /api/automatizaciones/<clave>/vista-previa  { contactoId }
// Arma exactamente lo que se le mandaría a ese contacto, SIN enviar nada.

export async function POST(req: Request, ctx: { params: Promise<{ clave: string }> }) {
  const s = await requireApi();
  if ('error' in s) return s.error;
  try {
    const { clave } = await ctx.params;
    const { contactoId } = await cuerpoJson<{ contactoId?: string }>(req);
    if (!contactoId || typeof contactoId !== 'string') throw new ErrorCrm('datos', 'Elegí un contacto.');
    return Response.json(await vistaPrevia(s.db, clave, contactoId));
  } catch (e) {
    return errorJson(e);
  }
}
