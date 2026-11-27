import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { guardarAjuste } from '@/lib/ajustes';
import { hoyCR } from './ciclo';
import { pedirResenas, procesarCicloReservas, type ResumenReservas } from './reservas';
import { correrSecuencia, type ResumenSecuencia } from './secuencia';
import { revisarSinRespuesta } from './sin-respuesta';

// La revisión diaria (cron de las 9 a. m. de Costa Rica, /api/cron/etiquetas). Vercel Hobby
// solo permite crons diarios, así que todo lo que depende del calendario corre acá:
//   - etapas de las reservas (check-in en 3 días, mañana, hoy, check-out) y sus mensajes,
//   - la secuencia de prospección (respuestas, inscripciones, envíos),
//   - pedir reseña, lead sin respuesta.
// Cada parte va aparte: si una falla, las demás corren igual. El resumen queda en el ajuste
// `revision_diaria` para mostrarlo en /automatizaciones.

export interface ResultadoRevision {
  hoy: string;
  reservas: ResumenReservas | null;
  secuencia: ResumenSecuencia | null;
  resenas: number | null;
  sinRespuesta: number | null;
  errores: string[];
}

export async function correrRevisionDiaria(db: SupabaseClient, ahora = new Date()): Promise<ResultadoRevision> {
  const hoy = hoyCR(ahora);
  const r: ResultadoRevision = { hoy, reservas: null, secuencia: null, resenas: null, sinRespuesta: null, errores: [] };
  const parte = async <T>(nombre: string, fn: () => Promise<T>): Promise<T | null> => {
    try {
      return await fn();
    } catch (e) {
      r.errores.push(`${nombre}: ${e instanceof Error ? e.message : String(e)}`);
      return null;
    }
  };

  r.reservas = await parte('Reservas', () => procesarCicloReservas(db, hoy));
  r.secuencia = await parte('Secuencia de prospección', () => correrSecuencia(db, ahora));
  r.resenas = await parte('Pedir reseña', () => pedirResenas(db, hoy));
  r.sinRespuesta = await parte('Lead sin respuesta', () => revisarSinRespuesta(db, ahora));

  await guardarAjuste(
    db,
    'revision_diaria',
    {
      ultima_at: ahora.toISOString(),
      resumen: {
        reservas_cambiadas: r.reservas?.cambiadas ?? 0,
        mensajes_reservas: r.reservas?.enviadas ?? 0,
        secuencia_inscritos: r.secuencia?.inscritos ?? 0,
        secuencia_enviados: r.secuencia?.enviados ?? 0,
        secuencia_respuestas: r.secuencia?.respuestas ?? 0,
        resenas: r.resenas ?? 0,
        sin_respuesta: r.sinRespuesta ?? 0,
      },
      errores: [...r.errores, ...(r.secuencia?.bloqueos ?? [])].slice(0, 10),
    },
    'cron',
  ).catch((e) => console.error('revisión diaria: no se pudo guardar el resumen', e));

  return r;
}
