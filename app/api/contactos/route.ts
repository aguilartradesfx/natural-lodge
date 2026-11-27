import { cuerpoJson, errorJson, requireApi } from '@/lib/crm/panel';
import { crearContactoManual } from '@/lib/contactos/acciones';
import { leerFiltros } from '@/lib/contactos/filtros';
import { listarContactos } from '@/lib/contactos/lista';

export const dynamic = 'force-dynamic';

/**
 * Una página de la lista con los mismos filtros de /contactos (?q=&tipo=…&pagina=).
 * La usan el "Cargar más" del teléfono y el buscador de "Unir con…" (?limite=8).
 */
export async function GET(req: Request) {
  const s = await requireApi();
  if ('error' in s) return s.error;
  try {
    const url = new URL(req.url);
    const filtros = leerFiltros(url.searchParams);
    const limite = Math.min(Math.max(Number(url.searchParams.get('limite')) || 50, 1), 100);
    return Response.json(await listarContactos(s.db, filtros, limite));
  } catch (e) {
    return errorJson(e);
  }
}

/** "Nuevo contacto". Si ya existe (mismo correo o teléfono) no se duplica: se avisa y se enlaza. */
export async function POST(req: Request) {
  const s = await requireApi();
  if ('error' in s) return s.error;
  try {
    const r = await crearContactoManual(s.db, await cuerpoJson(req), s.autor);
    return Response.json(r, { status: r.nuevo ? 201 : 200 });
  } catch (e) {
    return errorJson(e);
  }
}
