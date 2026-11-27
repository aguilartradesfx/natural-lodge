import { requireApi, errorJson } from '@/lib/crm/panel';
import { perfilGoogle } from '@/lib/resenas/zernio';

// Pestaña "Perfil de Google": datos de la ficha, métricas de 30 días y búsquedas (solo
// lectura). Sin Google Business Profile conectado en Zernio: { conectado: false }.

export const maxDuration = 60;

export async function GET() {
  const s = await requireApi();
  if ('error' in s) return s.error;
  try {
    return Response.json(await perfilGoogle());
  } catch (e) {
    return errorJson(e);
  }
}
