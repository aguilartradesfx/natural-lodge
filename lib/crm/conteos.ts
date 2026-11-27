import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';

export interface Conteos {
  /** false si no se pudieron leer: los ceros no son reales. */
  listo: boolean;
  bandeja: number;
  tareas: number;
  tareasVencidas: number;
  resenas: number;
  revision: number;
  notificaciones: number;
}

export const CONTEOS_VACIOS: Conteos = {
  listo: false,
  bandeja: 0,
  tareas: 0,
  tareasVencidas: 0,
  resenas: 0,
  revision: 0,
  notificaciones: 0,
};

/** Conteos del menú (rpc crm_conteos). Nunca lanza: si falla, todo en cero y listo=false. */
export async function leerConteos(db: SupabaseClient): Promise<Conteos> {
  const { data, error } = await db.rpc('crm_conteos');
  if (error || !data) {
    if (error) console.error('panel: no se pudieron leer los conteos', error);
    return CONTEOS_VACIOS;
  }
  const d = data as Record<string, number>;
  return {
    listo: true,
    bandeja: d.bandeja ?? 0,
    tareas: (d.tareas_vencidas ?? 0) + (d.tareas_hoy ?? 0),
    tareasVencidas: d.tareas_vencidas ?? 0,
    resenas: d.resenas ?? 0,
    revision: d.revision ?? 0,
    notificaciones: d.notificaciones ?? 0,
  };
}
