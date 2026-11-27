import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';

// Caché de lecturas de Zernio en la tabla redes_cache (migración 20261111700000).
//
// - Si la copia tiene menos de `ttlMs`, se usa sin llamar a Zernio.
// - Si está vieja, se pide de nuevo; si Zernio falla, se devuelve la última copia buena
//   marcada como desactualizada, con el error. Así una caída de Zernio o un límite de
//   lecturas no deja la pantalla vacía.
// - Después de un fallo se espera `esperaTrasErrorMs` antes de volver a intentar, para no
//   insistir contra un límite de lecturas en cada carga de página.

export interface Cacheado<T> {
  datos: T | null;
  /** Cuándo se leyó de Zernio (ISO). */
  actualizadoAt: string | null;
  error: string | null;
  /** true si se muestra una copia vieja porque la lectura nueva falló. */
  desactualizado: boolean;
}

export const TTL_ANALITICAS_MS = 30 * 60_000;

export async function conCache<T>(
  db: SupabaseClient,
  clave: string,
  cargar: () => Promise<T>,
  opts: { ttlMs?: number; forzar?: boolean; esperaTrasErrorMs?: number } = {},
): Promise<Cacheado<T>> {
  const ttl = opts.ttlMs ?? TTL_ANALITICAS_MS;
  const espera = opts.esperaTrasErrorMs ?? 5 * 60_000;
  const { data: fila } = await db.from('redes_cache').select('datos, error, actualizado_at, intentado_at').eq('clave', clave).maybeSingle();
  const ahora = Date.now();
  const edad = fila?.actualizado_at ? ahora - Date.parse(fila.actualizado_at) : Infinity;
  if (!opts.forzar && fila && edad < ttl) {
    return { datos: fila.datos as T, actualizadoAt: fila.actualizado_at, error: null, desactualizado: false };
  }
  // Falló hace poco: no reintentar todavía.
  if (!opts.forzar && fila?.error && fila.intentado_at && ahora - Date.parse(fila.intentado_at) < espera) {
    return { datos: fila.actualizado_at ? (fila.datos as T) : null, actualizadoAt: fila.actualizado_at, error: fila.error, desactualizado: true };
  }
  try {
    const datos = await cargar();
    const at = new Date().toISOString();
    await db.from('redes_cache').upsert({ clave, datos, error: null, actualizado_at: at, intentado_at: at });
    return { datos, actualizadoAt: at, error: null, desactualizado: false };
  } catch (e) {
    const mensaje = e instanceof Error ? e.message : String(e);
    await db
      .from('redes_cache')
      .upsert(
        fila
          ? { clave, datos: fila.datos, error: mensaje.slice(0, 500), actualizado_at: fila.actualizado_at, intentado_at: new Date().toISOString() }
          : { clave, error: mensaje.slice(0, 500), intentado_at: new Date().toISOString() },
      );
    return { datos: fila?.actualizado_at ? (fila.datos as T) : null, actualizadoAt: fila?.actualizado_at ?? null, error: mensaje, desactualizado: true };
  }
}
