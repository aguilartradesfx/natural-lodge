import { requireApi, errorJson, cuerpoJson } from '@/lib/crm/panel';
import { ErrorCrm } from '@/lib/crm/contactos';
import { limpiarRegla } from '@/lib/redes/comentarios-reglas';
import { leerRegla } from '@/lib/redes/comentarios-datos';
import { pausarEnZernio, quitarDeZernio } from '@/lib/redes/comentarios-zernio';

// Editar, encender/apagar y borrar una regla.
//  - PATCH { activa }: apagar una regla que está en Zernio la PAUSA también allá (deja de
//    mandar DMs). Encenderla solo la enciende en el panel: para que vuelva a responder en
//    Instagram/Facebook, "Activar en Instagram/Facebook".
//  - PATCH con la regla completa: guarda los cambios en el panel (Zernio no cambia hasta
//    "Actualizar en Instagram/Facebook").
//  - DELETE: borra también sus automatizaciones de Zernio.

type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(req: Request, { params }: Ctx) {
  const s = await requireApi();
  if ('error' in s) return s.error;
  try {
    const { id } = await params;
    const regla = await leerRegla(s.db, id);
    if (!regla) throw new ErrorCrm('no_encontrado', 'La regla no existe.');
    const cuerpo = await cuerpoJson<Record<string, unknown>>(req);

    if (Object.keys(cuerpo).length === 1 && typeof cuerpo.activa === 'boolean') {
      if (!cuerpo.activa && regla.zernio_ids.some((z) => z.activa)) await pausarEnZernio(s.db, regla);
      const { error } = await s.db.from('reglas_comentarios').update({ activa: cuerpo.activa }).eq('id', id);
      if (error) throw new Error(error.message);
      return Response.json({ ok: true });
    }

    const { regla: limpia, errores } = limpiarRegla(cuerpo);
    if (errores.length) throw new ErrorCrm('datos', errores.join(' '));
    const { activa: _a, ...cambios } = limpia;
    void _a;
    const { error } = await s.db.from('reglas_comentarios').update(cambios).eq('id', id);
    if (error) throw new Error(error.message);
    return Response.json({ ok: true, id });
  } catch (e) {
    return errorJson(e);
  }
}

export async function DELETE(_req: Request, { params }: Ctx) {
  const s = await requireApi();
  if ('error' in s) return s.error;
  try {
    const { id } = await params;
    const regla = await leerRegla(s.db, id);
    if (!regla) throw new ErrorCrm('no_encontrado', 'La regla no existe.');
    if (regla.zernio_ids.length) await quitarDeZernio(s.db, regla);
    const { error } = await s.db.from('reglas_comentarios').delete().eq('id', id);
    if (error) throw new Error(error.message);
    return Response.json({ ok: true });
  } catch (e) {
    return errorJson(e);
  }
}
