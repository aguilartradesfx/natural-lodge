import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { CANALES, type Canal } from '@/lib/crm/tipos';
import { configEfectiva } from './catalogo';
import { horasHabilesEntre } from './horario';
import { dispararAutomatizacion } from './motor';

// "Lead sin respuesta": conversaciones de la bandeja cuyo último mensaje es de la persona y
// llevan más de N horas hábiles sin contestar → tarea + aviso. Corre en la revisión diaria
// (Vercel Hobby solo permite un cron por día). Solo mira los últimos días: el historial
// importado de GHL tiene conversaciones viejas que no hay que convertir en tareas.

export async function revisarSinRespuesta(db: SupabaseClient, ahora = new Date()): Promise<number> {
  const { data: auto, error } = await db.from('automatizaciones').select('activa, config').eq('clave', 'lead_sin_respuesta').maybeSingle();
  if (error) throw new Error(`No se pudo leer «lead_sin_respuesta» (${error.message})`);
  if (!auto?.activa) return 0;
  const cfg = configEfectiva('lead_sin_respuesta', auto.config as Record<string, unknown>);
  const horas = Math.max(1, Number(cfg.horas ?? 4) || 4);
  const inicio = Number(cfg.hora_inicio ?? 7);
  const fin = Number(cfg.hora_fin ?? 19);
  const maxDias = Math.max(1, Math.min(14, Number(cfg.max_dias ?? 3) || 3));
  const canales = (Array.isArray(cfg.canales) ? cfg.canales : ['whatsapp', 'instagram', 'messenger']).map(String);

  const { data, error: e2 } = await db
    .from('crm_bandeja')
    .select('contacto_id, actividad_id, tipo, direccion, ocurrio_at')
    .eq('direccion', 'entrante')
    .in('tipo', canales)
    .gte('ocurrio_at', new Date(ahora.getTime() - maxDias * 86_400_000).toISOString())
    .lte('ocurrio_at', new Date(ahora.getTime() - horas * 3_600_000).toISOString())
    .limit(500);
  if (e2) throw new Error(`No se pudo leer la bandeja (${e2.message})`);
  const filas = (data ?? []) as { contacto_id: string; actividad_id: string; tipo: Canal; ocurrio_at: string }[];
  if (!filas.length) return 0;

  const { data: contactos, error: e3 } = await db
    .from('contactos')
    .select('id, bandeja_archivada')
    .in('id', [...new Set(filas.map((f) => f.contacto_id))]);
  if (e3) throw new Error(`No se pudieron leer los contactos (${e3.message})`);
  const archivados = new Set((contactos ?? []).filter((c) => c.bandeja_archivada).map((c) => c.id));

  let n = 0;
  for (const f of filas) {
    if (archivados.has(f.contacto_id)) continue;
    const h = horasHabilesEntre(new Date(f.ocurrio_at), ahora, { inicio, fin });
    if (h < horas) continue;
    const r = await dispararAutomatizacion(db, 'lead_sin_respuesta', {
      contactoId: f.contacto_id,
      claveUnica: `lead_sin_respuesta:${f.actividad_id}`,
      datos: { canal: CANALES[f.tipo] ?? f.tipo, horas: Math.round(h * 10) / 10, actividad_id: f.actividad_id },
    });
    if (r.estado === 'ok') n++;
  }
  return n;
}
