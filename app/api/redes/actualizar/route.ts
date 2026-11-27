import { cuerpoJson, errorJson, requireApi } from '@/lib/crm/panel';
import { ErrorCrm } from '@/lib/crm/contactos';
import { datosRedes } from '@/lib/redes/analiticas';
import { periodoDe } from '@/lib/redes/metricas';

// POST { dias } → vuelve a leer las analíticas de Zernio ya (botón "Actualizar" de Redes).
// Solo lecturas GET. Para no gastar el límite de lecturas, no más de una vez cada 2 minutos.

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function POST(req: Request) {
  const s = await requireApi();
  if ('error' in s) return s.error;
  try {
    const b = await cuerpoJson<{ dias?: number }>(req).catch(() => ({}) as { dias?: number });
    const dias = periodoDe(b.dias);
    const { data } = await s.db.from('redes_cache').select('intentado_at').like('clave', `%:${dias}`).order('intentado_at', { ascending: false }).limit(1).maybeSingle();
    if (data?.intentado_at && Date.now() - Date.parse(data.intentado_at) < 2 * 60_000) {
      throw new ErrorCrm('ocupado', 'Los datos se actualizaron hace menos de 2 minutos.');
    }
    const r = await datosRedes(s.db, dias, { forzar: true });
    const errores = [r.estadoCuentas, r.estadoInstagram, r.estadoFacebook, r.estadoPosts].filter((x) => x?.error).map((x) => x!.error);
    return Response.json({ ok: errores.length === 0, errores });
  } catch (e) {
    return errorJson(e);
  }
}
