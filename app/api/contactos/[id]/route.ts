import { ErrorCrm } from '@/lib/crm/contactos';
import { cuerpoJson, errorJson, requireApi } from '@/lib/crm/panel';
import { accionBot, actualizarCampos, actualizarDatos, borrarContacto, cambiarEtiqueta, type AccionBot } from '@/lib/contactos/acciones';

export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ id: string }> };

/**
 * Cambios en la ficha. Uno por pedido:
 * { datos: {...} } · { campos: { clave: valor } } · { etiqueta, accion: 'agregar' | 'quitar' } ·
 * { bot: 'pausar' | 'reanudar' | 'silenciar' | 'activar' }. Devuelve { contacto }.
 */
export async function PATCH(req: Request, { params }: Ctx) {
  const s = await requireApi();
  if ('error' in s) return s.error;
  try {
    const { id } = await params;
    const b = await cuerpoJson(req);
    if (b.datos && typeof b.datos === 'object') {
      return Response.json({ contacto: await actualizarDatos(s.db, id, b.datos as Record<string, unknown>, s.autor) });
    }
    if ('campos' in b) return Response.json({ contacto: await actualizarCampos(s.db, id, b.campos, s.autor) });
    if ('etiqueta' in b) {
      if (b.accion !== 'agregar' && b.accion !== 'quitar') throw new ErrorCrm('datos', 'Acción de etiqueta no válida.');
      return Response.json({ contacto: await cambiarEtiqueta(s.db, id, b.accion, b.etiqueta, s.autor) });
    }
    if (typeof b.bot === 'string') return Response.json({ contacto: await accionBot(s.db, id, b.bot as AccionBot, s.autor) });
    throw new ErrorCrm('datos', 'No hay nada para cambiar.');
  } catch (e) {
    return errorJson(e);
  }
}

export async function DELETE(_req: Request, { params }: Ctx) {
  const s = await requireApi();
  if ('error' in s) return s.error;
  try {
    const { id } = await params;
    return Response.json({ ok: true, ...(await borrarContacto(s.db, id)) });
  } catch (e) {
    return errorJson(e);
  }
}
