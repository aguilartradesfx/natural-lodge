import { requireApi, errorJson } from '@/lib/crm/panel';

export const dynamic = 'force-dynamic';

// Buscador del probador: elegir un contacto real para simular su contexto del CRM.
export async function GET(req: Request) {
  const s = await requireApi();
  if ('error' in s) return s.error;
  try {
    const q = (new URL(req.url).searchParams.get('q') ?? '').trim().replace(/[,%()*]/g, ' ').slice(0, 60);
    if (q.length < 2) return Response.json({ contactos: [] });
    const digitos = q.replace(/\D/g, '');
    const filtros = [`nombre.ilike.%${q}%`, `apellidos.ilike.%${q}%`, `email.ilike.%${q}%`, `empresa.ilike.%${q}%`];
    if (digitos.length >= 4) filtros.push(`telefono.ilike.%${digitos}%`);
    const { data, error } = await s.db
      .from('contactos')
      .select('id, nombre, apellidos, telefono, email, empresa, tipo, idioma')
      .or(filtros.join(','))
      .order('ultimo_contacto_at', { ascending: false, nullsFirst: false })
      .limit(8);
    if (error) throw new Error(error.message);
    return Response.json({ contactos: data ?? [] });
  } catch (e) {
    return errorJson(e);
  }
}
