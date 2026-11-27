import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { CanalBandeja, FiltroBandeja, ListaBandeja } from './tipos';

// La lista de la bandeja: una fila por contacto con su último mensaje, en una sola llamada
// (rpc crm_bandeja_lista, supabase/migrations/20261111400000_bandeja.sql).

export const POR_PAGINA = 40;

export async function listarBandeja(
  db: SupabaseClient,
  o: { filtro: FiltroBandeja; canal: CanalBandeja | null; q: string | null; pagina?: number },
): Promise<ListaBandeja> {
  const pagina = Math.max(1, Math.floor(o.pagina ?? 1));
  const { data, error } = await db.rpc('crm_bandeja_lista', {
    p_filtro: o.filtro,
    p_canal: o.canal,
    p_q: o.q?.trim().slice(0, 80) || null,
    p_limite: POR_PAGINA,
    p_offset: (pagina - 1) * POR_PAGINA,
  });
  if (error) throw new Error(`No se pudo leer la bandeja (${error.message})`);
  const r = (data ?? {}) as Omit<ListaBandeja, 'hayMas'>;
  const filas = r.filas ?? [];
  return {
    filas,
    total: r.total ?? 0,
    conteos: r.conteos ?? { todas: 0, sin_responder: 0, no_leidas: 0, archivadas: 0 },
    hayMas: pagina * POR_PAGINA < (r.total ?? 0),
  };
}
