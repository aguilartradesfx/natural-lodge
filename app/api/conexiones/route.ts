import { errorJson, requireApi } from '@/lib/crm/panel';
import { leerConexiones } from '@/lib/bandeja/conexiones';

export const dynamic = 'force-dynamic';

/** Estado de las conexiones: cuentas de Zernio, webhook y últimos eventos. Solo lectura. */
export async function GET() {
  const s = await requireApi();
  if ('error' in s) return s.error;
  try {
    return Response.json(await leerConexiones(s.db));
  } catch (e) {
    return errorJson(e);
  }
}
