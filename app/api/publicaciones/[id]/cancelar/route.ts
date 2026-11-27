import { errorJson, requireApi } from '@/lib/crm/panel';
import { cancelarPublicacion } from '@/lib/redes/publicaciones';

// POST [?dryRun=1] → cancela una programada: DELETE /v1/posts/{id} en Zernio (no sale) y la
// fila queda "cancelada" para editarla o reprogramarla.

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await requireApi();
  if ('error' in s) return s.error;
  try {
    const { id } = await params;
    const dryRun = new URL(req.url).searchParams.get('dryRun') === '1';
    return Response.json(await cancelarPublicacion(s.db, id, { dryRun }));
  } catch (e) {
    return errorJson(e);
  }
}
