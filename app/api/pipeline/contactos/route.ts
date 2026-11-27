import { requireApi, errorJson } from '@/lib/crm/panel';
import { buscarContactos } from '@/lib/pipeline/datos';

export const dynamic = 'force-dynamic';

/** Buscador de contactos de las hojas de oportunidad y tarea: ?q=texto. */
export async function GET(req: Request) {
  const s = await requireApi();
  if ('error' in s) return s.error;
  try {
    const q = (new URL(req.url).searchParams.get('q') ?? '').slice(0, 80);
    return Response.json({ contactos: await buscarContactos(s.db, q) });
  } catch (e) {
    return errorJson(e);
  }
}
