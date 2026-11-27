import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { ErrorCrm } from '@/lib/crm/contactos';
import type { Contacto } from '@/lib/crm/tipos';
import { PAUSA_BOT_MS } from '@/lib/zernio/identidad';

// Acciones sobre una conversación de la bandeja: marcarla leída, archivarla y pausar o
// reanudar al asistente con esa persona. Las usan el panel y el procesamiento de mensajes
// (cuando alguien del equipo escribe, el asistente se pausa 12 horas).

type CamposEstado = Pick<Contacto, 'id' | 'bandeja_leida_at' | 'bandeja_archivada' | 'bot_pausado_hasta' | 'bot_pausado_por'>;

async function actualizar(db: SupabaseClient, contactoId: string, cambios: Partial<Contacto>): Promise<CamposEstado> {
  const { data, error } = await db
    .from('contactos')
    .update(cambios)
    .eq('id', contactoId)
    .select('id, bandeja_leida_at, bandeja_archivada, bot_pausado_hasta, bot_pausado_por')
    .maybeSingle();
  if (error) throw new Error(`No se pudo actualizar la conversación (${error.message})`);
  if (!data) throw new ErrorCrm('no_encontrado', 'Ese contacto ya no existe.');
  return data as CamposEstado;
}

export function marcarLeida(db: SupabaseClient, contactoId: string): Promise<CamposEstado> {
  return actualizar(db, contactoId, { bandeja_leida_at: new Date().toISOString() });
}

/** Archivar saca la conversación de la lista; un mensaje nuevo de la persona la devuelve sola. */
export function archivar(db: SupabaseClient, contactoId: string, archivada: boolean): Promise<CamposEstado> {
  return actualizar(db, contactoId, archivada ? { bandeja_archivada: true, bandeja_leida_at: new Date().toISOString() } : { bandeja_archivada: false });
}

/**
 * El asistente no le contesta a esta persona hasta dentro de `ms` (12 h por defecto).
 * `por`: correo de quien la pausó, 'app:whatsapp' (escribieron desde el teléfono) o
 * 'zernio:instagram' (desde la bandeja de Zernio).
 */
export function pausarAsistente(db: SupabaseClient, contactoId: string, por: string, ms = PAUSA_BOT_MS): Promise<CamposEstado> {
  return actualizar(db, contactoId, { bot_pausado_hasta: new Date(Date.now() + ms).toISOString(), bot_pausado_por: por });
}

export function reanudarAsistente(db: SupabaseClient, contactoId: string): Promise<CamposEstado> {
  return actualizar(db, contactoId, { bot_pausado_hasta: null, bot_pausado_por: null });
}
