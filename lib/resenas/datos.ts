import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { leerAjuste, type AjustesResenasIa } from '@/lib/ajustes';
import { cuentasZernio } from '@/lib/zernio/cliente';
import { calcularIndicadores, type Indicadores, type Resena } from './mapeo';

// Lo que necesita la pantalla de reseñas: las reseñas, sus indicadores, el ajuste de la IA y
// qué redes de reseñas están conectadas en Zernio (Facebook y Google Business Profile).

export interface DatosResenas {
  resenas: Resena[];
  indicadores: Indicadores;
  ajustes: AjustesResenasIa;
  conectadas: { facebook: boolean; google: boolean };
  ultimaSincronizacion: string | null;
}

export async function datosResenas(db: SupabaseClient): Promise<DatosResenas> {
  const [r, ajustes, conectadas] = await Promise.all([
    db.from('resenas').select('*').order('publicada_at', { ascending: false, nullsFirst: false }).limit(500),
    leerAjuste(db, 'resenas_ia'),
    cuentasZernio()
      .then((c) => ({ facebook: c.some((x) => x.plataforma === 'facebook' && x.activa), google: c.some((x) => x.plataforma === 'googlebusiness' && x.activa) }))
      .catch(() => ({ facebook: false, google: false })),
  ]);
  if (r.error) throw new Error(`No se pudieron leer las reseñas (${r.error.message})`);
  const resenas = (r.data ?? []) as Resena[];
  const ultima = resenas.reduce<string | null>((m, x) => (!m || x.updated_at > m ? x.updated_at : m), null);
  return { resenas, indicadores: calcularIndicadores(resenas), ajustes, conectadas, ultimaSincronizacion: ultima };
}
