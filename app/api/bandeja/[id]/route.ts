import type { NextRequest } from 'next/server';
import { cuerpoJson, errorJson, requireApi } from '@/lib/crm/panel';
import { ErrorCrm } from '@/lib/crm/contactos';
import { estadoConversacion, leerConversacion, leerMensajes } from '@/lib/bandeja/conversacion';
import { archivar, marcarLeida, pausarAsistente, reanudarAsistente } from '@/lib/bandeja/acciones';

export const dynamic = 'force-dynamic';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function fechaValida(v: string | null): string | null {
  if (!v) return null;
  const t = Date.parse(v);
  return Number.isFinite(t) ? new Date(t).toISOString() : null;
}

/**
 * La conversación con un contacto.
 *  - sin parámetros: todo (contacto, canales, últimos mensajes, equipo, resumen).
 *  - ?antes=<iso>: mensajes anteriores ("Cargar anteriores").
 *  - ?desde=<iso>: refresco periódico: lo creado desde esa hora y el estado del contacto.
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const s = await requireApi();
  if ('error' in s) return s.error;
  try {
    const { id } = await params;
    if (!UUID.test(id)) throw new ErrorCrm('no_encontrado', 'Esa conversación no existe.');
    const q = req.nextUrl.searchParams;
    const antes = fechaValida(q.get('antes'));
    const desde = fechaValida(q.get('desde'));
    if (antes) return Response.json(await leerMensajes(s.db, id, { antes }));
    if (desde) {
      const [mensajes, estado] = await Promise.all([leerMensajes(s.db, id, { desde }), estadoConversacion(s.db, id)]);
      return Response.json({ mensajes: mensajes.mensajes, ...estado });
    }
    return Response.json(await leerConversacion(s.db, id));
  } catch (e) {
    return errorJson(e);
  }
}

/** Acciones: { accion: 'leer' | 'archivar' | 'desarchivar' | 'pausar' | 'reanudar' }. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await requireApi();
  if ('error' in s) return s.error;
  try {
    const { id } = await params;
    if (!UUID.test(id)) throw new ErrorCrm('no_encontrado', 'Esa conversación no existe.');
    const { accion } = await cuerpoJson<{ accion?: string }>(req);
    let estado;
    if (accion === 'leer') estado = await marcarLeida(s.db, id);
    else if (accion === 'archivar') estado = await archivar(s.db, id, true);
    else if (accion === 'desarchivar') estado = await archivar(s.db, id, false);
    else if (accion === 'pausar') estado = await pausarAsistente(s.db, id, s.autor);
    else if (accion === 'reanudar') estado = await reanudarAsistente(s.db, id);
    else throw new ErrorCrm('datos', 'Acción inválida.');
    return Response.json({ ok: true, estado });
  } catch (e) {
    return errorJson(e);
  }
}
