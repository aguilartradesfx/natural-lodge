import { ErrorCrm } from '@/lib/crm/contactos';
import { requireApi, cuerpoJson, errorJson } from '@/lib/crm/panel';
import { moverOportunidad } from '@/lib/pipeline/datos';
import { esUuid, validarMovimiento } from '@/lib/pipeline/validar';

export const dynamic = 'force-dynamic';

/**
 * Mueve una tarjeta: { etapa_id, anterior_id?, siguiente_id?, motivo_perdida? }.
 * Las vecinas definen la posición en la columna; sin vecinas va arriba.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await requireApi();
  if ('error' in s) return s.error;
  try {
    const { id } = await params;
    if (!esUuid(id)) throw new ErrorCrm('no_encontrado', 'La oportunidad no existe.');
    const tarjeta = await moverOportunidad(s.db, id, validarMovimiento(await cuerpoJson(req)), s.autor);
    return Response.json({ tarjeta });
  } catch (e) {
    return errorJson(e);
  }
}
