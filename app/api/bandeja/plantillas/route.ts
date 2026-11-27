import type { NextRequest } from 'next/server';
import { errorJson, requireApi } from '@/lib/crm/panel';
import { listarPlantillasWhatsApp } from '@/lib/zernio/enviar';

export const dynamic = 'force-dynamic';

/** Plantillas de WhatsApp de una línea (?cuentaId=): solo lectura. */
export async function GET(req: NextRequest) {
  const s = await requireApi();
  if ('error' in s) return s.error;
  try {
    const cuentaId = req.nextUrl.searchParams.get('cuentaId') || undefined;
    return Response.json(await listarPlantillasWhatsApp(cuentaId));
  } catch (e) {
    return errorJson(e);
  }
}
