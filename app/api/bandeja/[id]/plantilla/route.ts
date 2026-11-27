import { cuerpoJson, errorJson, requireApi } from '@/lib/crm/panel';
import { ErrorCrm } from '@/lib/crm/contactos';
import { enviarPlantillaWhatsApp } from '@/lib/zernio/enviar';
import { leerMensajes } from '@/lib/bandeja/conversacion';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/**
 * Envía una plantilla aprobada de WhatsApp: { nombre, idioma, parametros: string[], cuentaId? }.
 * ENVÍA UN MENSAJE REAL (Meta lo cobra).
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await requireApi();
  if ('error' in s) return s.error;
  try {
    const { id } = await params;
    const b = await cuerpoJson<{ nombre?: string; idioma?: string; parametros?: unknown[]; cuentaId?: string }>(req);
    if (!b.nombre || !b.idioma) throw new ErrorCrm('datos', 'Elegí una plantilla.');
    const desde = new Date(Date.now() - 1000).toISOString();
    const r = await enviarPlantillaWhatsApp({
      db: s.db,
      contactoId: id,
      nombre: String(b.nombre),
      idioma: String(b.idioma),
      parametros: Array.isArray(b.parametros) ? b.parametros.map((x) => String(x ?? '')) : [],
      autor: s.autor,
      cuentaId: typeof b.cuentaId === 'string' && b.cuentaId ? b.cuentaId : undefined,
    });
    const { mensajes } = await leerMensajes(s.db, id, { desde });
    return Response.json({ ok: true, ...r, mensajes });
  } catch (e) {
    return errorJson(e);
  }
}
