import type { NextRequest } from 'next/server';
import { errorJson, requireApi } from '@/lib/crm/panel';
import { listarBandeja } from '@/lib/bandeja/lista';
import { leerCanal, leerFiltro } from '@/lib/bandeja/logica';

export const dynamic = 'force-dynamic';

/** Lista de la bandeja: ?filtro=todas|sin_responder|no_leidas|archivadas&canal=&q=&pagina= */
export async function GET(req: NextRequest) {
  const s = await requireApi();
  if ('error' in s) return s.error;
  try {
    const p = req.nextUrl.searchParams;
    const lista = await listarBandeja(s.db, {
      filtro: leerFiltro(p.get('filtro')),
      canal: leerCanal(p.get('canal')),
      q: p.get('q'),
      pagina: Number(p.get('pagina') ?? 1) || 1,
    });
    return Response.json(lista);
  } catch (e) {
    return errorJson(e);
  }
}
