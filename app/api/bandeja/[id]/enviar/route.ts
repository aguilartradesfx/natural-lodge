import { cuerpoJson, errorJson, requireApi } from '@/lib/crm/panel';
import { ErrorCrm } from '@/lib/crm/contactos';
import { enviarMensajeZernio, type CanalMensaje } from '@/lib/zernio/enviar';
import { leerMensajes } from '@/lib/bandeja/conversacion';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const CANALES: CanalMensaje[] = ['whatsapp', 'instagram', 'messenger'];

/**
 * Responde desde el panel: { canal, texto, conversacionId?, cuentaId? }. ENVÍA UN MENSAJE REAL
 * por Zernio. Devuelve el mensaje registrado para mostrarlo al instante.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await requireApi();
  if ('error' in s) return s.error;
  try {
    const { id } = await params;
    const b = await cuerpoJson<{ canal?: string; texto?: string; conversacionId?: string; cuentaId?: string }>(req);
    if (!CANALES.includes(b.canal as CanalMensaje)) throw new ErrorCrm('datos', 'Elegí por dónde responder.');
    const texto = String(b.texto ?? '').trim();
    if (!texto) throw new ErrorCrm('datos', 'Escribí el mensaje.');
    const desde = new Date(Date.now() - 1000).toISOString();
    const { actividadId } = await enviarMensajeZernio({
      db: s.db,
      contactoId: id,
      canal: b.canal as CanalMensaje,
      texto,
      autor: s.autor,
      conversacionId: typeof b.conversacionId === 'string' && b.conversacionId ? b.conversacionId : undefined,
      cuentaId: typeof b.cuentaId === 'string' && b.cuentaId ? b.cuentaId : undefined,
    });
    const { mensajes } = await leerMensajes(s.db, id, { desde });
    return Response.json({ ok: true, actividadId, mensajes });
  } catch (e) {
    return errorJson(e);
  }
}
