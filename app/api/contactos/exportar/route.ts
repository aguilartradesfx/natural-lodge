import { errorJson, requireApi } from '@/lib/crm/panel';
import { UUID } from '@/lib/contactos/cambios';
import { csvContactos, nombreArchivoCsv } from '@/lib/contactos/csv';
import { leerFiltros } from '@/lib/contactos/filtros';
import { camposPersonalizados, contactosParaExportar } from '@/lib/contactos/lista';

export const dynamic = 'force-dynamic';

/**
 * CSV para Excel. Sin `ids`, todos los que cumplen los filtros de la lista (mismos
 * parámetros que /contactos); con `ids=a,b,c`, solo los elegidos.
 */
export async function GET(req: Request) {
  const s = await requireApi();
  if ('error' in s) return s.error;
  try {
    const url = new URL(req.url);
    const filtros = leerFiltros(url.searchParams);
    const ids = (url.searchParams.get('ids') ?? '')
      .split(',')
      .map((x) => x.trim())
      .filter((x) => UUID.test(x))
      .slice(0, 5000);
    const [filas, equipo, campos] = await Promise.all([
      contactosParaExportar(s.db, { filtros, ids }),
      s.db.from('equipo').select('id, nombre'),
      camposPersonalizados(s.db),
    ]);
    if (equipo.error) throw new Error(`No se pudo leer el equipo (${equipo.error.message})`);
    // Solo las columnas de campos personalizados que tienen algún valor en lo exportado.
    const usados = campos.filter((c) => filas.some((f) => f.campos?.[c.clave] !== undefined && f.campos?.[c.clave] !== null && f.campos?.[c.clave] !== ''));
    const csv = csvContactos(filas, new Map((equipo.data ?? []).map((p) => [p.id as string, p.nombre as string])), usados);
    return new Response(csv, {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="${nombreArchivoCsv()}"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (e) {
    return errorJson(e);
  }
}
