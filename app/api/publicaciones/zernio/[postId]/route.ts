import { cuerpoJson, errorJson, requireApi } from '@/lib/crm/panel';
import { ErrorCrm } from '@/lib/crm/contactos';
import { reprogramarPostExterno } from '@/lib/redes/publicaciones';

// PATCH { programadaPara, dryRun? } → mover en el calendario un post programado que vive solo
// en Zernio (creado desde su panel): PUT /v1/posts/{postId}.

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function PATCH(req: Request, { params }: { params: Promise<{ postId: string }> }) {
  const s = await requireApi();
  if ('error' in s) return s.error;
  try {
    const { postId } = await params;
    if (!/^[A-Za-z0-9_-]{6,64}$/.test(postId)) throw new ErrorCrm('datos', 'Publicación desconocida.');
    const b = await cuerpoJson<{ programadaPara?: string; dryRun?: boolean }>(req);
    if (!b.programadaPara || !Number.isFinite(Date.parse(b.programadaPara))) throw new ErrorCrm('datos', 'Falta la nueva fecha.');
    return Response.json(await reprogramarPostExterno(postId, new Date(b.programadaPara).toISOString(), { dryRun: b.dryRun === true }));
  } catch (e) {
    return errorJson(e);
  }
}
