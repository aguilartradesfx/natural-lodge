import { ErrorCrm } from '@/lib/crm/contactos';
import { requireApi, cuerpoJson, errorJson } from '@/lib/crm/panel';
import { guardarAjustes, leerPipelines } from '@/lib/pipeline/datos';
import { esUuid, validarAjustesPipeline } from '@/lib/pipeline/validar';

export const dynamic = 'force-dynamic';

/** Ajustes del pipeline: { nombre, etapas: [{ id?, nombre, color, tipo }], borrar: [id] }. */
export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await requireApi();
  if ('error' in s) return s.error;
  try {
    const { id } = await params;
    if (!esUuid(id)) throw new ErrorCrm('no_encontrado', 'El pipeline no existe.');
    await guardarAjustes(s.db, id, validarAjustesPipeline(await cuerpoJson(req)));
    const pipeline = (await leerPipelines(s.db)).find((p) => p.id === id) ?? null;
    return Response.json({ pipeline });
  } catch (e) {
    return errorJson(e);
  }
}
