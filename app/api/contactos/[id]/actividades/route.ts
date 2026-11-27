import { cuerpoJson, errorJson, requireApi } from '@/lib/crm/panel';
import { exigirId, registrarNota } from '@/lib/contactos/acciones';
import { listarActividades } from '@/lib/contactos/ficha';
import { leerFiltroHistorial } from '@/lib/contactos/historial';

export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ id: string }> };

/** Historial paginado: ?filtro=todo|mensajes|notas|sistema&antes=<cursor>. */
export async function GET(req: Request, { params }: Ctx) {
  const s = await requireApi();
  if ('error' in s) return s.error;
  try {
    const { id } = await params;
    const url = new URL(req.url);
    return Response.json(
      await listarActividades(s.db, exigirId(id), {
        filtro: leerFiltroHistorial(url.searchParams.get('filtro')),
        antes: url.searchParams.get('antes'),
      }),
    );
  } catch (e) {
    return errorJson(e);
  }
}

/** "Agregar nota" y "Registrar llamada": { tipo: 'nota' | 'llamada', contenido }. */
export async function POST(req: Request, { params }: Ctx) {
  const s = await requireApi();
  if ('error' in s) return s.error;
  try {
    const { id } = await params;
    const b = await cuerpoJson(req);
    return Response.json({ actividad: await registrarNota(s.db, id, b.tipo, b.contenido, s.autor) }, { status: 201 });
  } catch (e) {
    return errorJson(e);
  }
}
