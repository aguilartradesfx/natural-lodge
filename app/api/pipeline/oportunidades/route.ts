import { requireApi, cuerpoJson, errorJson } from '@/lib/crm/panel';
import { crearOportunidad } from '@/lib/pipeline/datos';
import { validarDatosOportunidad } from '@/lib/pipeline/validar';
import type { DatosOportunidad } from '@/lib/pipeline/tipos';

export const dynamic = 'force-dynamic';

/** Crea una oportunidad (hoja "Nueva oportunidad" del tablero). */
export async function POST(req: Request) {
  const s = await requireApi();
  if ('error' in s) return s.error;
  try {
    const d = validarDatosOportunidad(await cuerpoJson(req), false);
    const tarjeta = await crearOportunidad(
      s.db,
      {
        contacto_id: d.contacto_id ?? null,
        nombre: d.nombre!,
        valor: d.valor ?? null,
        moneda: d.moneda ?? 'USD',
        etapa_id: d.etapa_id!,
        responsable_id: d.responsable_id ?? null,
        cierre_estimado: d.cierre_estimado ?? null,
        notas: d.notas ?? null,
        motivo_perdida: d.motivo_perdida ?? null,
      } satisfies DatosOportunidad,
      s.autor,
    );
    return Response.json({ tarjeta });
  } catch (e) {
    return errorJson(e);
  }
}
