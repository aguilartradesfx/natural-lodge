import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Automatizacion, Plantilla } from '@/lib/crm/tipos';
import { configEfectiva, plantillaCorreoDe } from '@/lib/automatizaciones/catalogo';
import { configSecuencia } from '@/lib/automatizaciones/secuencia-reglas';

// Plantillas guardadas en la base (correo) y qué automatizaciones las usan.

export interface UsoPlantilla {
  clave: string;
  nombre: string;
  /** "Correo 3" en la secuencia. */
  detalle: string | null;
}

/** Las referencias (id o nombre) a plantillas de correo dentro de la config de una automatización. */
export function referenciasDe(clave: string, config: Record<string, unknown>): { ref: string; detalle: string | null }[] {
  if (clave === 'prospeccion_secuencia') return configSecuencia(config).pasos.map((p, i) => ({ ref: p.plantilla, detalle: `Correo ${i + 1}` }));
  const p = plantillaCorreoDe(config);
  return p ? [{ ref: p, detalle: null }] : [];
}

export async function usosDePlantillas(db: SupabaseClient, plantillas: Pick<Plantilla, 'id' | 'nombre'>[]): Promise<Record<string, UsoPlantilla[]>> {
  const { data, error } = await db.from('automatizaciones').select('clave, nombre, config').order('orden');
  if (error) throw new Error(`No se pudieron leer las automatizaciones (${error.message})`);
  const usos: Record<string, UsoPlantilla[]> = {};
  for (const a of (data ?? []) as Pick<Automatizacion, 'clave' | 'nombre' | 'config'>[]) {
    for (const r of referenciasDe(a.clave, configEfectiva(a.clave, a.config))) {
      const p = plantillas.find((x) => x.id === r.ref) ?? plantillas.find((x) => x.nombre === r.ref);
      if (p) (usos[p.id] ??= []).push({ clave: a.clave, nombre: a.nombre, detalle: r.detalle });
    }
  }
  return usos;
}

export async function listarPlantillasCorreo(db: SupabaseClient): Promise<{ plantillas: Plantilla[]; usos: Record<string, UsoPlantilla[]> }> {
  const { data, error } = await db.from('plantillas').select('*').eq('canal', 'correo').order('categoria').order('nombre');
  if (error) throw new Error(`No se pudieron leer las plantillas (${error.message})`);
  const plantillas = (data ?? []) as Plantilla[];
  return { plantillas, usos: await usosDePlantillas(db, plantillas) };
}

/**
 * Al renombrar una plantilla, las automatizaciones que la nombraban por su nombre viejo (las
 * semillas de GHL) pasan a apuntar a su id, para no quedar huérfanas.
 */
export async function reapuntarReferencias(db: SupabaseClient, plantilla: { id: string; nombreViejo: string }): Promise<void> {
  const { data, error } = await db.from('automatizaciones').select('id, clave, config');
  if (error) throw new Error(`No se pudieron leer las automatizaciones (${error.message})`);
  for (const a of (data ?? []) as Pick<Automatizacion, 'id' | 'clave' | 'config'>[]) {
    // Se mira la config efectiva: los defectos del catálogo también nombran plantillas.
    const efectiva = configEfectiva(a.clave, a.config);
    const config = { ...(a.config ?? {}) } as Record<string, unknown>;
    let cambio = false;
    if (efectiva.plantilla_correo === plantilla.nombreViejo) {
      config.plantilla_correo = plantilla.id;
      cambio = true;
    }
    if (Array.isArray(efectiva.pasos)) {
      config.pasos = (efectiva.pasos as Record<string, unknown>[]).map((p) => {
        if (p?.plantilla === plantilla.nombreViejo) {
          cambio = true;
          return { ...p, plantilla: plantilla.id };
        }
        return p;
      });
    }
    if (!cambio) continue;
    const { error: e } = await db.from('automatizaciones').update({ config }).eq('id', a.id);
    if (e) throw new Error(`No se pudo actualizar «${a.clave}» (${e.message})`);
  }
}
