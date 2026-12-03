import { requireApi, cuerpoJson, errorJson } from '@/lib/crm/panel';
import { guardarAjuste } from '@/lib/ajustes';
import { validarNumerosAviso } from '@/lib/bot/avisos';

export const dynamic = 'force-dynamic';

// Números sueltos que reciben el aviso del asistente por WhatsApp (Sistema → Avisos):
// Recepción, un celular de guardia… Las personas de Usuarios se marcan con su propio
// interruptor (equipo.recibe_avisos, PATCH /api/equipo/:id).
export async function PUT(req: Request) {
  const s = await requireApi();
  if ('error' in s) return s.error;
  try {
    const b = await cuerpoJson<Record<string, unknown>>(req);
    const avisos = await guardarAjuste(s.db, 'avisos_equipo', { numeros: validarNumerosAviso(b.numeros) }, s.autor);
    return Response.json({ ok: true, numeros: avisos.numeros });
  } catch (e) {
    return errorJson(e);
  }
}
