import { cuerpoJson, errorJson, requireApi } from '@/lib/crm/panel';
import { ErrorCrm } from '@/lib/crm/contactos';
import { listarPlantillasCorreo } from '@/lib/plantillas/datos';
import { validarPlantillaCorreo } from '@/lib/plantillas/reglas';

export const dynamic = 'force-dynamic';

// GET  /api/plantillas → plantillas de correo y qué automatizaciones las usan.
// POST /api/plantillas → crea una plantilla de correo.

export async function GET() {
  const s = await requireApi();
  if ('error' in s) return s.error;
  try {
    return Response.json(await listarPlantillasCorreo(s.db));
  } catch (e) {
    return errorJson(e);
  }
}

export async function POST(req: Request) {
  const s = await requireApi();
  if ('error' in s) return s.error;
  try {
    const v = validarPlantillaCorreo(await cuerpoJson(req));
    if (!v.ok) throw new ErrorCrm('datos', v.error);
    const { data: ya } = await s.db.from('plantillas').select('id').eq('canal', 'correo').eq('nombre', v.datos.nombre).limit(1);
    if (ya?.length) throw new ErrorCrm('duplicado', 'Ya hay una plantilla de correo con ese nombre.');
    const { data, error } = await s.db
      .from('plantillas')
      .insert({ canal: 'correo', estado: 'lista', ...v.datos })
      .select('*')
      .single();
    if (error) throw new Error(`No se pudo crear la plantilla (${error.message})`);
    return Response.json({ plantilla: data }, { status: 201 });
  } catch (e) {
    return errorJson(e);
  }
}
