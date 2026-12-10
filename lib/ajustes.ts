import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { NumeroAviso } from '@/lib/bot/avisos';

// Ajustes del panel (tabla `ajustes`, clave → valor jsonb): interruptores y configuración
// que se cambian desde el panel sin deploy. Cada clave tiene su forma y su valor por
// defecto acá, en un solo lugar.

export interface AjustesBotCanales {
  /** El asistente contesta por estos canales (Zernio). Todo apagado por defecto. */
  whatsapp: boolean;
  instagram: boolean;
  messenger: boolean;
}

export interface AjustesResenasIa {
  /** La IA contesta las reseñas. */
  activa: boolean;
  /** 'auto': publica sola; 'borrador': propone y espera aprobación. */
  modo: 'auto' | 'borrador';
  /** En modo auto, solo publica sola desde estas estrellas (las bajas siempre a borrador). */
  minimo_estrellas_auto: number;
  /** Indicaciones extra de tono o datos (se suman al prompt). */
  instrucciones: string;
  /** Firma al final de cada respuesta ("— El equipo de Natural Lodge"). */
  firma: string;
}

export interface AjustesAvisos {
  /**
   * Números sueltos que reciben el aviso del asistente por WhatsApp (Recepción, un celular de
   * guardia…), además de las personas de Usuarios con "Recibe los avisos" (equipo.recibe_avisos).
   * Se manejan en Sistema → Avisos.
   */
  numeros: NumeroAviso[];
  /** Hasta el 2026-12-03 las listas eran fijas; quedaron en la base pero ya no se leen. */
  correos?: string[];
  whatsapp?: string[];
}

/** Correo saliente de las automatizaciones (paquete 6, lib/correo.ts). */
export interface AjustesCorreoSaliente {
  /** Ya no se usa: el correo sale por Resend (antes, la cuenta de Zernio que enviaba). */
  cuenta_id: string | null;
  /** Nombre que ve quien recibe ("Natural Lodge Caño Negro"). */
  remitente_nombre: string;
  /** "Responder a" de los correos: la dirección que recibe Resend (las respuestas entran al panel). */
  responder_a: string | null;
  /** A quién se le reenvía una copia de cada respuesta que entra (el buzón del equipo). */
  copia_respuestas_a?: string | null;
  /**
   * El remitente ya está registrado en la extranet de Booking.com / Expedia / Agoda, así que
   * sus correos de reenvío (…@guest.booking.com) sí entregan. Mientras no, las automatizaciones
   * no les escriben (rebotarían). Ver lib/correo/reenvios.ts.
   */
  reenvios_ota?: boolean;
}

/** Resumen de la última revisión diaria (cron de las 9 a. m., paquete 6). */
export interface AjustesRevisionDiaria {
  ultima_at: string | null;
  resumen: Record<string, number>;
  errores: string[];
}

export interface Ajustes {
  bot_canales: AjustesBotCanales;
  resenas_ia: AjustesResenasIa;
  avisos_equipo: AjustesAvisos;
  correo_saliente: AjustesCorreoSaliente;
  revision_diaria: AjustesRevisionDiaria;
  bot_config: AjustesBotConfig;
}

/** Cómo atiende el asistente IA (paquete 5, lib/bot/atender.ts). */
export interface AjustesBotConfig {
  /** Segundos que espera antes de contestar, para juntar los mensajes que llegan seguidos. */
  espera_segundos: number;
  /** Horas que el bot deja de contestarle a una persona después de pasarla al equipo. */
  pausa_horas_traspaso: number;
  /** Al pasar al equipo, dejar una tarea "Contestar a …" además del aviso en la campana. */
  crear_tarea: boolean;
  /** Registrar en "Ventas directas" las consultas de huéspedes que dan fechas o piden precio. */
  registrar_consultas: boolean;
  /**
   * Horas que el bot no se mete en una conversación después de que una persona del equipo le
   * escribió a esa persona (desde el panel, la app del teléfono o la bandeja de Zernio).
   * 0 = apagado. Se deduce del historial, no depende de que alguien lo pause.
   */
  silencio_tras_equipo_horas: number;
  /** Al pasar al equipo, mandar además un correo a avisos_equipo.correos (apagado de fábrica). */
  avisos_por_correo: boolean;
  /**
   * Teléfonos del equipo a los que el bot SÍ les contesta, como a un huésped, para probarlo
   * desde el propio WhatsApp. Los demás números del equipo no reciben respuesta del bot.
   */
  telefonos_prueba: string[];
}

export const AJUSTES_POR_DEFECTO: Ajustes = {
  bot_canales: { whatsapp: false, instagram: false, messenger: false },
  resenas_ia: {
    activa: false,
    modo: 'borrador',
    minimo_estrellas_auto: 4,
    instrucciones: '',
    firma: '— El equipo de Natural Lodge Caño Negro',
  },
  avisos_equipo: { numeros: [] },
  correo_saliente: { cuenta_id: null, remitente_nombre: 'Natural Lodge Caño Negro', responder_a: null, copia_respuestas_a: null, reenvios_ota: false },
  revision_diaria: { ultima_at: null, resumen: {}, errores: [] },
  bot_config: { espera_segundos: 25, pausa_horas_traspaso: 12, crear_tarea: true, registrar_consultas: true, avisos_por_correo: false, silencio_tras_equipo_horas: 12, telefonos_prueba: [] },
};

/** Lee un ajuste con sus valores por defecto. Nunca lanza: si falla, el defecto. */
export async function leerAjuste<K extends keyof Ajustes>(db: SupabaseClient, clave: K): Promise<Ajustes[K]> {
  const { data, error } = await db.from('ajustes').select('valor').eq('clave', clave).maybeSingle();
  if (error) console.error(`ajustes: no se pudo leer ${clave}`, error);
  const defecto = AJUSTES_POR_DEFECTO[clave];
  const valor = data?.valor;
  if (valor && typeof valor === 'object' && !Array.isArray(valor)) return { ...defecto, ...(valor as object) } as Ajustes[K];
  return defecto;
}

export async function guardarAjuste<K extends keyof Ajustes>(
  db: SupabaseClient,
  clave: K,
  valor: Partial<Ajustes[K]>,
  autor: string,
): Promise<Ajustes[K]> {
  const actual = await leerAjuste(db, clave);
  const nuevo = { ...actual, ...valor } as Ajustes[K];
  const { error } = await db
    .from('ajustes')
    .upsert({ clave, valor: nuevo, updated_by: autor, updated_at: new Date().toISOString() }, { onConflict: 'clave' });
  if (error) throw new Error(`No se pudo guardar el ajuste ${clave} (${error.message})`);
  return nuevo;
}
