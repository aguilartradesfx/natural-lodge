import { cuerpoJson, errorJson, requireApi } from '@/lib/crm/panel';
import { ErrorCrm } from '@/lib/crm/contactos';
import { borrarPublicacion, reprogramarPublicacion } from '@/lib/redes/publicaciones';

// PATCH { programadaPara, dryRun? } → mover en el calendario (borrador: solo la fecha;
//        programada: PUT /v1/posts/{id} en Zernio).
// DELETE → borrar un borrador, una cancelada o una fallida.

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await requireApi();
  if ('error' in s) return s.error;
  try {
    const { id } = await params;
    const b = await cuerpoJson<{ programadaPara?: string; dryRun?: boolean }>(req);
    if (!b.programadaPara || !Number.isFinite(Date.parse(b.programadaPara))) throw new ErrorCrm('datos', 'Falta la nueva fecha.');
    const r = await reprogramarPublicacion(s.db, id, new Date(b.programadaPara).toISOString(), { dryRun: b.dryRun === true });
    return Response.json(r);
  } catch (e) {
    return errorJson(e);
  }
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await requireApi();
  if ('error' in s) return s.error;
  try {
    const { id } = await params;
    await borrarPublicacion(s.db, id);
    return Response.json({ ok: true });
  } catch (e) {
    return errorJson(e);
  }
}
