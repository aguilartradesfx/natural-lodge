import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Canal, TipoContacto } from '@/lib/crm/tipos';
import { esPrueba, inicioDiaCR, sumarDias } from '@/lib/reservas/estadia';
import { leerResumenReservas, proximasLlegadas, type ReservaFila, type ResumenReservas } from '@/lib/reservas/consultas';
import type { PuntoDia } from './calculos';

// Todo lo que muestra el Inicio ("Resumen del día"), en paralelo: los agregados salen de las
// funciones SQL inicio_resumen y reservas_resumen (migración 20261111100000); las listas
// cortas (tareas, últimos contactos, próximas llegadas), de sus tablas.

export interface ConversacionEspera {
  contacto_id: string;
  tipo: Canal;
  contenido: string | null;
  ocurrio_at: string;
  nombre: string | null;
  apellidos: string | null;
  empresa: string | null;
  telefono: string | null;
  email: string | null;
  foto_url: string | null;
  tipo_contacto: TipoContacto;
}

export interface ResumenMensajes {
  hoy: string;
  serie_entrantes: PuntoDia[];
  entrantes_prev_30: number;
  personas_hoy: number;
  personas_30d: number;
  por_canal: { canal: Canal; entrantes: number; salientes: number }[];
  serie_contactos: PuntoDia[];
  contactos_total: number;
  bot_serie: PuntoDia[];
  bot_conversaciones_7d: number;
  bot_ultima_at: string | null;
  escalamientos_7d: number;
  escalamientos_prev_7d: number;
  bandeja: number;
  esperan: ConversacionEspera[];
  tareas_vencidas: number;
  tareas_hoy: number;
  tareas_pendientes: number;
  oportunidades_abiertas: number;
  oportunidades_valor: number;
  oportunidades_con_valor: number;
  oportunidades_nuevas_30d: number;
  oportunidades_nuevas_prev_30d: number;
}

export interface TareaInicio {
  id: string;
  titulo: string;
  notas: string | null;
  vence_at: string | null;
  prioridad: 'baja' | 'normal' | 'alta';
  contacto_id: string | null;
  contacto: { nombre: string | null; apellidos: string | null; empresa: string | null; telefono: string | null; email: string | null } | null;
}

export interface ContactoInicio {
  id: string;
  nombre: string | null;
  apellidos: string | null;
  telefono: string | null;
  email: string | null;
  empresa: string | null;
  tipo: TipoContacto;
  origen: string;
  foto_url: string | null;
  created_at: string;
}

export interface ResumenInicio {
  /** Instante en que se armó (ISO): las pantallas calculan "hace 5 min" contra esto. */
  ahora: string;
  hoy: string;
  mensajes: ResumenMensajes | null;
  reservas: ResumenReservas | null;
  llegadas: ReservaFila[] | null;
  tareas: TareaInicio[] | null;
  contactos: ContactoInicio[] | null;
  /** Qué partes no se pudieron leer (se muestran como error en su tarjeta). */
  fallas: string[];
}

/** Arma el resumen del día. Nunca lanza: lo que falla queda en null y en `fallas`. */
export async function leerResumenInicio(db: SupabaseClient, ahora = new Date()): Promise<ResumenInicio> {
  const fallas: string[] = [];
  const hoy = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Costa_Rica' }).format(ahora);
  const mananaIni = inicioDiaCR(sumarDias(hoy, 1));

  const seguro = async <T>(que: string, f: () => Promise<T>): Promise<T | null> => {
    try {
      return await f();
    } catch (e) {
      console.error(`inicio: no se pudo leer ${que}`, e);
      fallas.push(que);
      return null;
    }
  };

  const [mensajes, reservas, llegadas, tareas, contactos] = await Promise.all([
    seguro('el resumen de mensajes', async () => {
      const { data, error } = await db.rpc('inicio_resumen');
      if (error || !data) throw new Error(error?.message ?? 'sin datos');
      return data as ResumenMensajes;
    }),
    seguro('el resumen de reservas', () => leerResumenReservas(db)),
    seguro('las próximas llegadas', async () => (await proximasLlegadas(db, hoy, 8)).filter((r) => !esPrueba(r)).slice(0, 8)),
    seguro('las tareas', async () => {
      // Vencidas y de hoy (vence antes de la medianoche de mañana), la más atrasada primero.
      const { data, error } = await db
        .from('tareas')
        .select('id, titulo, notas, vence_at, prioridad, contacto_id, contacto:contactos(nombre, apellidos, empresa, telefono, email)')
        .eq('hecha', false)
        .not('vence_at', 'is', null)
        .lt('vence_at', mananaIni)
        .order('vence_at', { ascending: true })
        .limit(5);
      if (error) throw new Error(error.message);
      return ((data ?? []) as unknown as (Omit<TareaInicio, 'contacto'> & { contacto: TareaInicio['contacto'] | TareaInicio['contacto'][] })[]).map((t) => ({
        ...t,
        contacto: Array.isArray(t.contacto) ? (t.contacto[0] ?? null) : t.contacto,
      }));
    }),
    seguro('los últimos contactos', async () => {
      const { data, error } = await db
        .from('contactos')
        .select('id, nombre, apellidos, telefono, email, empresa, tipo, origen, foto_url, created_at')
        .order('created_at', { ascending: false })
        .limit(6);
      if (error) throw new Error(error.message);
      return (data ?? []) as ContactoInicio[];
    }),
  ]);

  return { ahora: ahora.toISOString(), hoy, mensajes, reservas, llegadas, tareas, contactos, fallas };
}
