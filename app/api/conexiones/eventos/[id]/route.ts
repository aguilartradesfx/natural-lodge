import { errorJson, requireApi } from '@/lib/crm/panel';
import { reprocesarEvento } from '@/lib/bandeja/conexiones';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

/** Vuelve a procesar un evento de Zernio guardado (p. ej. uno que quedó en error). */
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await requireApi();
  if ('error' in s) return s.error;
  try {
    const { id } = await params;
    return Response.json({ ok: true, ...(await reprocesarEvento(s.db, id)) });
  } catch (e) {
    return errorJson(e);
  }
}
