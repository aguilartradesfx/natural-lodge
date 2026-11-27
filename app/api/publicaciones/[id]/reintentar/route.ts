import { errorJson, requireApi } from '@/lib/crm/panel';
import { reintentarPublicacion } from '@/lib/redes/publicaciones';

// POST [?dryRun=1] → POST /v1/posts/{id}/retry: Zernio vuelve a publicar solo en las redes que fallaron.

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 120;

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await requireApi();
  if ('error' in s) return s.error;
  try {
    const { id } = await params;
    const dryRun = new URL(req.url).searchParams.get('dryRun') === '1';
    return Response.json(await reintentarPublicacion(s.db, id, { dryRun }));
  } catch (e) {
    return errorJson(e);
  }
}
