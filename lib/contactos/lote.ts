import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { ErrorCrm } from '@/lib/crm/contactos';
import { UUID, limpiarEtiqueta } from './cambios';
import { leerFiltros } from './filtros';
import { idsConFiltros } from './lista';
import { juntarEtiquetas } from './unir';

// Acciones en lote de la lista: agregar o quitar una etiqueta y asignar responsable,
// sobre los contactos elegidos o sobre todos los que cumplen el filtro.

export type AccionLote = 'agregar_etiqueta' | 'quitar_etiqueta' | 'asignar';

const TOPE = 5000;

/** Los ids a tocar: los elegidos o, con `todos`, los del filtro (query string de la lista). */
export async function idsDelLote(db: SupabaseClient, cuerpo: Record<string, unknown>): Promise<string[]> {
  if (cuerpo.todos === true) {
    const filtros = leerFiltros(new URLSearchParams(typeof cuerpo.filtros === 'string' ? cuerpo.filtros : ''));
    return idsConFiltros(db, { ...filtros, pagina: 1 }, TOPE);
  }
  if (!Array.isArray(cuerpo.ids) || !cuerpo.ids.length) throw new ErrorCrm('datos', 'Elegí al menos un contacto.');
  if (cuerpo.ids.length > TOPE) throw new ErrorCrm('datos', `Máximo ${TOPE.toLocaleString('es-CR')} contactos por vez.`);
  const ids = [...new Set(cuerpo.ids)].filter((x): x is string => typeof x === 'string' && UUID.test(x));
  if (!ids.length) throw new ErrorCrm('datos', 'Elegí al menos un contacto.');
  return ids;
}

async function enTandas<T>(xs: T[], tam: number, fn: (x: T) => Promise<void>) {
  for (let i = 0; i < xs.length; i += tam) await Promise.all(xs.slice(i, i + tam).map(fn));
}

export async function aplicarLote(
  db: SupabaseClient,
  cuerpo: Record<string, unknown>,
  autor: string,
): Promise<{ cambiados: number; total: number }> {
  const accion = cuerpo.accion as AccionLote;
  if (!['agregar_etiqueta', 'quitar_etiqueta', 'asignar'].includes(accion)) throw new ErrorCrm('datos', 'Acción no válida.');
  const ids = await idsDelLote(db, cuerpo);
  if (!ids.length) return { cambiados: 0, total: 0 };

  const notas: { contacto_id: string; tipo: 'sistema'; contenido: string; autor: string; datos: Record<string, unknown> }[] = [];

  if (accion === 'asignar') {
    const r = cuerpo.responsable_id;
    let responsable: { id: string; nombre: string } | null = null;
    if (typeof r === 'string' && r) {
      const { data, error } = await db.from('equipo').select('id, nombre').eq('id', UUID.test(r) ? r : '00000000-0000-0000-0000-000000000000').maybeSingle();
      if (error) throw new Error(`No se pudo leer el equipo (${error.message})`);
      if (!data) throw new ErrorCrm('datos', 'Esa persona no está en el equipo.');
      responsable = data as { id: string; nombre: string };
    }
    // Solo los que cambian (no ensuciar el historial de quien ya lo tenía).
    const cambiar: string[] = [];
    for (let i = 0; i < ids.length; i += 500) {
      const lote = ids.slice(i, i + 500);
      const q = db.from('contactos').select('id').in('id', lote);
      const { data, error } = await (responsable ? q.or(`responsable_id.is.null,responsable_id.neq.${responsable.id}`) : q.not('responsable_id', 'is', null));
      if (error) throw new Error(`No se pudieron leer los contactos (${error.message})`);
      cambiar.push(...(data ?? []).map((x) => x.id as string));
    }
    for (let i = 0; i < cambiar.length; i += 500) {
      const { error } = await db.from('contactos').update({ responsable_id: responsable?.id ?? null }).in('id', cambiar.slice(i, i + 500));
      if (error) throw new Error(`No se pudo asignar (${error.message})`);
    }
    for (const id of cambiar) {
      notas.push({
        contacto_id: id,
        tipo: 'sistema',
        contenido: responsable ? `Asignado a ${responsable.nombre}.` : 'Quedó sin responsable.',
        autor,
        datos: { accion: 'datos', campos: ['responsable_id'], lote: true },
      });
    }
    await guardarNotas(db, notas);
    return { cambiados: cambiar.length, total: ids.length };
  }

  const etiqueta = limpiarEtiqueta(cuerpo.etiqueta);
  const clave = etiqueta.toLowerCase();
  const cambios: { id: string; etiquetas: string[] }[] = [];
  for (let i = 0; i < ids.length; i += 500) {
    const { data, error } = await db.from('contactos').select('id, etiquetas').in('id', ids.slice(i, i + 500));
    if (error) throw new Error(`No se pudieron leer los contactos (${error.message})`);
    for (const c of (data ?? []) as { id: string; etiquetas: string[] | null }[]) {
      const actuales = c.etiquetas ?? [];
      const tiene = actuales.some((t) => t.toLowerCase() === clave);
      if (accion === 'agregar_etiqueta' && !tiene) cambios.push({ id: c.id, etiquetas: juntarEtiquetas(actuales, [etiqueta]) });
      if (accion === 'quitar_etiqueta' && tiene) cambios.push({ id: c.id, etiquetas: actuales.filter((t) => t.toLowerCase() !== clave) });
    }
  }
  await enTandas(cambios, 10, async (c) => {
    const { error } = await db.from('contactos').update({ etiquetas: c.etiquetas }).eq('id', c.id);
    if (error) throw new Error(`No se pudieron guardar las etiquetas (${error.message})`);
  });
  for (const c of cambios) {
    notas.push({
      contacto_id: c.id,
      tipo: 'sistema',
      contenido: accion === 'agregar_etiqueta' ? `Etiqueta «${etiqueta}» agregada.` : `Etiqueta «${etiqueta}» quitada.`,
      autor,
      datos: { accion: accion === 'agregar_etiqueta' ? 'etiqueta_agregar' : 'etiqueta_quitar', etiqueta, lote: true },
    });
  }
  await guardarNotas(db, notas);
  return { cambiados: cambios.length, total: ids.length };
}

async function guardarNotas(db: SupabaseClient, notas: Record<string, unknown>[]) {
  for (let i = 0; i < notas.length; i += 500) {
    const { error } = await db.from('actividades').insert(notas.slice(i, i + 500));
    if (error) console.error('contactos: no se pudo anotar el lote en el historial', error);
  }
}
