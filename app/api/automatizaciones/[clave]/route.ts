import { cuerpoJson, errorJson, requireApi } from '@/lib/crm/panel';
import { ErrorCrm } from '@/lib/crm/contactos';
import type { Automatizacion } from '@/lib/crm/tipos';
import { configEfectiva, definicionDe, requisitosDe } from '@/lib/automatizaciones/catalogo';
import { ErrorConfig, sanearConfig } from '@/lib/automatizaciones/config';

export const dynamic = 'force-dynamic';

// PATCH /api/automatizaciones/<clave>  { activa?: boolean, config?: {...} }
// Encender/apagar y guardar la configuración. No envía nada: lo que envía corre después, en el
// webhook de Orbe o en la revisión diaria, y solo si quedó encendida.

export async function PATCH(req: Request, ctx: { params: Promise<{ clave: string }> }) {
  const s = await requireApi();
  if ('error' in s) return s.error;
  try {
    const { clave } = await ctx.params;
    const cuerpo = await cuerpoJson<{ activa?: unknown; config?: unknown }>(req);
    const { data, error } = await s.db.from('automatizaciones').select('*').eq('clave', clave).maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) throw new ErrorCrm('no_encontrado', 'La automatización no existe.');
    const auto = data as Automatizacion;
    const def = definicionDe(clave);
    const cambios: Record<string, unknown> = {};

    if (cuerpo.activa !== undefined) {
      if (typeof cuerpo.activa !== 'boolean') throw new ErrorCrm('datos', '«activa» tiene que ser verdadero o falso.');
      if (def?.gestionadaEn) throw new ErrorCrm('datos', `Esta se enciende y apaga en ${def.gestionadaEn.etiqueta}.`);
      if (configEfectiva(clave, auto.config).activa_siempre) throw new ErrorCrm('datos', 'Esta automatización siempre está encendida.');
      cambios.activa = cuerpo.activa;
    }

    if (cuerpo.config !== undefined) {
      if (!cuerpo.config || typeof cuerpo.config !== 'object' || Array.isArray(cuerpo.config)) throw new ErrorCrm('datos', 'La configuración no es válida.');
      let config: Record<string, unknown>;
      try {
        config = sanearConfig(clave, cuerpo.config as Record<string, unknown>, auto.config ?? {});
      } catch (e) {
        if (e instanceof ErrorConfig) throw new ErrorCrm('datos', e.message);
        throw e;
      }
      cambios.config = config;
      cambios.requiere = requisitosDe(clave, configEfectiva(clave, config), auto.requiere);
    }

    if (!Object.keys(cambios).length) throw new ErrorCrm('datos', 'No hay nada que cambiar.');
    const { data: nueva, error: e2 } = await s.db.from('automatizaciones').update(cambios).eq('id', auto.id).select('*').single();
    if (e2) throw new Error(`No se pudo guardar (${e2.message})`);
    return Response.json({ automatizacion: nueva });
  } catch (e) {
    return errorJson(e);
  }
}
