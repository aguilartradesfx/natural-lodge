import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Obj } from '@/lib/zernio/cliente';
import { leerAjuste, type AjustesResenasIa } from '@/lib/ajustes';
import { notificar } from '@/lib/crm/contactos';
import { estrellasEfectivas, NOMBRE_RED_RESENA, normalizarResena, type Resena } from './mapeo';
import { decidirRespuestaIa, redactarRespuestaResena } from './ia';
import { guardarResena, publicarRespuestaResena } from './zernio';

// Reseñas de Google Business Profile y Facebook (review.new, review.updated, review.deleted,
// review.restored).
//
//  - new / updated / restored: se guarda o actualiza en `resenas` sin pisar el trabajo del
//    equipo (mapeo.filaParaGuardar).
//  - deleted: si la conocemos, queda 'ignorada' con eliminada_at (no cuenta como pendiente).
//  - Reseña nueva sin respuesta y la IA de reseñas encendida (ajuste resenas_ia): Claude
//    redacta la respuesta. En modo 'auto' y con estrellas ≥ mínimo se publica sola
//    (respondida_por 'ia'); si no, queda como 'borrador_ia' y avisa al equipo.
//  - Con la IA apagada, una reseña nueva solo avisa al equipo.

type Resultado = 'procesado' | 'ignorado' | 'duplicado';

export async function procesarEventoResena(db: SupabaseClient, evento: Obj): Promise<Resultado> {
  return procesarResena(db, evento);
}

export interface DependenciasResena {
  ajustes?: AjustesResenasIa;
  redactar?: typeof redactarRespuestaResena;
  publicar?: (db: SupabaseClient, resena: Resena, texto: string) => Promise<Resena>;
}

const recortar = (t: unknown, n: number) => {
  const s = String(t ?? '').replace(/\s+/g, ' ').trim();
  return s.length > n ? `${s.slice(0, n - 1)}…` : s;
};

export async function procesarResena(db: SupabaseClient, evento: Obj, deps: DependenciasResena = {}): Promise<Resultado> {
  const tipo = String(evento.event ?? '');
  const r = (evento.review ?? {}) as Obj;
  if (!r.id) return 'ignorado';

  if (tipo === 'review.deleted') {
    const { data, error } = await db
      .from('resenas')
      .update({ estado: 'ignorada', eliminada_at: new Date().toISOString() })
      .eq('zernio_review_id', String(r.id))
      .select('id');
    if (error) throw new Error(`No se pudo marcar la reseña como eliminada (${error.message})`);
    return data?.length ? 'procesado' : 'ignorado';
  }
  if (!['review.new', 'review.updated', 'review.restored'].includes(tipo)) return 'ignorado';

  const n = normalizarResena(r, evento.account ?? null);
  if (!n) return 'ignorado';
  const { resena, nueva } = await guardarResena(db, n);
  // Solo una reseña de verdad nueva (review.new, de los últimos 30 días, sin respuesta)
  // avisa o pasa por la IA: un review.updated de una vieja que no teníamos solo se guarda.
  const reciente = !resena.publicada_at || Date.now() - Date.parse(resena.publicada_at) < 30 * 86_400_000;
  if (!nueva || tipo !== 'review.new' || resena.estado !== 'pendiente' || !reciente) return 'procesado';

  const ajustes = deps.ajustes ?? (await leerAjuste(db, 'resenas_ia'));
  const estrellas = estrellasEfectivas(resena);
  const red = NOMBRE_RED_RESENA[resena.plataforma] ?? resena.plataforma;
  const titulo = `${estrellas ? `${'★'.repeat(estrellas)} ` : ''}Reseña nueva en ${red}${resena.autor ? ` de ${resena.autor}` : ''}`;
  const decision = decidirRespuestaIa(ajustes, estrellas);

  if (decision === 'nada') {
    await notificar(db, { tipo: 'resena', titulo, cuerpo: resena.texto ? `"${recortar(resena.texto, 220)}"` : null, enlace: '/resenas' });
    return 'procesado';
  }

  let borrador: string;
  try {
    borrador = (await (deps.redactar ?? redactarRespuestaResena)(db, resena, ajustes)).respuesta;
  } catch (e) {
    console.error('resenas: la IA no pudo redactar la respuesta', e);
    await notificar(db, { tipo: 'resena', titulo, cuerpo: 'La IA no pudo proponer una respuesta: contestala desde el panel.', enlace: '/resenas' });
    return 'procesado';
  }

  if (decision === 'auto') {
    try {
      await (deps.publicar ?? ((d, x, t) => publicarRespuestaResena(d, x, t, 'ia')))(db, resena, borrador);
      return 'procesado';
    } catch (e) {
      console.error('resenas: no se pudo publicar la respuesta de la IA', e);
      // Si falla la publicación, queda como borrador para que el equipo la revise.
    }
  }

  const { error } = await db.from('resenas').update({ estado: 'borrador_ia', borrador_ia: borrador }).eq('id', resena.id);
  if (error) throw new Error(`No se pudo guardar el borrador de la IA (${error.message})`);
  await notificar(db, {
    tipo: 'resena',
    titulo,
    cuerpo: `La IA dejó una respuesta lista para revisar.${resena.texto ? `\n"${recortar(resena.texto, 180)}"` : ''}`,
    enlace: '/resenas?tab=borradores',
  });
  return 'procesado';
}
