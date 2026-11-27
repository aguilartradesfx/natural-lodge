import { cuerpoJson, errorJson, requireApi } from '@/lib/crm/panel';
import { aplicarLote } from '@/lib/contactos/lote';

export const dynamic = 'force-dynamic';

/**
 * Acciones en lote de la lista:
 * { accion: 'agregar_etiqueta' | 'quitar_etiqueta', etiqueta } o { accion: 'asignar', responsable_id | null },
 * sobre { ids: [...] } o { todos: true, filtros: '<query string de la lista>' }.
 */
export async function POST(req: Request) {
  const s = await requireApi();
  if ('error' in s) return s.error;
  try {
    return Response.json(await aplicarLote(s.db, await cuerpoJson(req), s.autor));
  } catch (e) {
    return errorJson(e);
  }
}
