import { requireApi, cuerpoJson, errorJson } from '@/lib/crm/panel';
import { ErrorCrm } from '@/lib/crm/contactos';
import { guardarAjuste, type AjustesBotCanales } from '@/lib/ajustes';

export const dynamic = 'force-dynamic';

const CANALES = ['whatsapp', 'instagram', 'messenger'] as const;

// Canales por los que contesta el asistente (ajuste bot_canales; todos apagados de fábrica).
export async function PATCH(req: Request) {
  const s = await requireApi();
  if ('error' in s) return s.error;
  try {
    const b = await cuerpoJson<Record<string, unknown>>(req);
    const cambios: Partial<AjustesBotCanales> = {};
    for (const c of CANALES) {
      if (b[c] === undefined) continue;
      if (typeof b[c] !== 'boolean') throw new ErrorCrm('datos', `El valor de ${c} tiene que ser encendido o apagado.`);
      cambios[c] = b[c] as boolean;
    }
    if (Object.keys(cambios).length === 0) throw new ErrorCrm('datos', 'No hay ningún canal para cambiar.');
    const canales = await guardarAjuste(s.db, 'bot_canales', cambios, s.autor);
    return Response.json({ ok: true, canales });
  } catch (e) {
    return errorJson(e);
  }
}
