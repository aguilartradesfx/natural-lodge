import { requireApi, errorJson, cuerpoJson } from '@/lib/crm/panel';
import { ErrorCrm } from '@/lib/crm/contactos';
import { limpiarRegla } from '@/lib/redes/comentarios-reglas';

// Crear una regla de "Comenta y recibe". Se guarda APAGADA y sin mandar a Zernio: para que
// responda en Instagram/Facebook hay que tocar "Activar en Instagram/Facebook".

export async function POST(req: Request) {
  const s = await requireApi();
  if ('error' in s) return s.error;
  try {
    const { regla, errores } = limpiarRegla(await cuerpoJson(req));
    if (errores.length) throw new ErrorCrm('datos', errores.join(' '));
    const { data, error } = await s.db
      .from('reglas_comentarios')
      .insert({ ...regla, activa: false, creada_por: s.autor })
      .select('id')
      .single();
    if (error) throw new Error(error.message);
    return Response.json({ ok: true, id: data.id });
  } catch (e) {
    return errorJson(e);
  }
}
