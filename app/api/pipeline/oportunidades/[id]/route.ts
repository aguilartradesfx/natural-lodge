import { ErrorCrm } from '@/lib/crm/contactos';
import { requireApi, cuerpoJson, errorJson } from '@/lib/crm/panel';
import { actualizarOportunidad, borrarOportunidad } from '@/lib/pipeline/datos';
import { esUuid, validarDatosOportunidad } from '@/lib/pipeline/validar';

export const dynamic = 'force-dynamic';

/** Edita la oportunidad (hoja del tablero). Cambiar la etapa acá cuenta como moverla. */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await requireApi();
  if ('error' in s) return s.error;
  try {
    const { id } = await params;
    if (!esUuid(id)) throw new ErrorCrm('no_encontrado', 'La oportunidad no existe.');
    const d = validarDatosOportunidad(await cuerpoJson(req), true);
    const tarjeta = await actualizarOportunidad(s.db, id, d, s.autor);
    return Response.json({ tarjeta });
  } catch (e) {
    return errorJson(e);
  }
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await requireApi();
  if ('error' in s) return s.error;
  try {
    const { id } = await params;
    if (!esUuid(id)) throw new ErrorCrm('no_encontrado', 'La oportunidad no existe.');
    await borrarOportunidad(s.db, id);
    return Response.json({ ok: true });
  } catch (e) {
    return errorJson(e);
  }
}
