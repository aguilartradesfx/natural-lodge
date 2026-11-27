import { errorJson, requireApi } from '@/lib/crm/panel';

export const dynamic = 'force-dynamic';

// GET /api/automatizaciones/contactos?q=ana — buscador chico para la vista previa.

export async function GET(req: Request) {
  const s = await requireApi();
  if ('error' in s) return s.error;
  try {
    const q = (new URL(req.url).searchParams.get('q') ?? '').trim().slice(0, 80);
    let consulta = s.db.from('contactos').select('id, nombre, apellidos, empresa, email, telefono, tipo, dnd').limit(12);
    if (q) {
      const t = q.replace(/[%,()*]/g, ' ').trim();
      consulta = consulta.or(`nombre.ilike.%${t}%,apellidos.ilike.%${t}%,empresa.ilike.%${t}%,email.ilike.%${t}%,telefono.ilike.%${t}%`);
    } else {
      consulta = consulta.order('ultimo_contacto_at', { ascending: false, nullsFirst: false });
    }
    const { data, error } = await consulta;
    if (error) throw new Error(`No se pudo buscar (${error.message})`);
    return Response.json({ contactos: data ?? [] });
  } catch (e) {
    return errorJson(e);
  }
}
