import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { agregarEtiquetas, quitarEtiquetas, registrarLead } from '@/lib/crm/contactos';
import { configEfectiva } from './catalogo';
import { CLAVE_POR_ETAPA, ETIQUETAS_CICLO, calcularEtapa, fechaCR, sumarDias } from './ciclo';
import { dispararAutomatizacion } from './motor';

// Revisión diaria de las reservas de Orbe (reemplaza al Flujo 2 de n8n, que disparaba los
// webhooks entrantes de GHL): calcula la etapa de cada reserva viva, actualiza
// reservas_orbe.etiqueta_actual y las etiquetas del huésped, y dispara la automatización de
// esa etapa (que solo envía si está encendida). También pide las reseñas.

const ESTADOS_VIVOS = ['Book', 'Commit', 'Modify'];

interface FilaReserva {
  id: string;
  id_reserva_principal: string;
  estado: string | null;
  nombre: string | null;
  apellido: string | null;
  email: string | null;
  telefono: string | null;
  check_in: string | null;
  check_out: string | null;
  etiqueta_actual: string | null;
  contacto_id: string | null;
}

export interface ResumenReservas {
  revisadas: number;
  cambiadas: number;
  disparadas: number;
  enviadas: number;
  errores: number;
}

/** El huésped de la reserva: el enlazado o uno creado/encontrado por correo o teléfono. */
async function contactoDeReserva(db: SupabaseClient, r: FilaReserva): Promise<string | null> {
  if (r.contacto_id) return r.contacto_id;
  if (!r.email && !r.telefono) return null;
  const { contacto } = await registrarLead(db, {
    nombre: r.nombre,
    apellidos: r.apellido,
    email: r.email,
    telefono: r.telefono,
    tipo: 'huesped',
    origen: 'orbe',
  });
  return contacto.id;
}

export async function procesarCicloReservas(db: SupabaseClient, hoy: string): Promise<ResumenReservas> {
  const resumen: ResumenReservas = { revisadas: 0, cambiadas: 0, disparadas: 0, enviadas: 0, errores: 0 };
  const { data, error } = await db
    .from('reservas_orbe')
    .select('id, id_reserva_principal, estado, nombre, apellido, email, telefono, check_in, check_out, etiqueta_actual, contacto_id')
    .in('estado', ESTADOS_VIVOS)
    .gte('check_out', `${sumarDias(hoy, -2)}T00:00:00-06:00`);
  if (error) throw new Error(`No se pudieron leer las reservas (${error.message})`);

  for (const r of (data ?? []) as FilaReserva[]) {
    resumen.revisadas++;
    const etapa = calcularEtapa(r.check_in, r.check_out, hoy);
    if (!etapa || etapa === r.etiqueta_actual) continue;
    try {
      const contactoId = await contactoDeReserva(db, r);
      const { error: e1 } = await db
        .from('reservas_orbe')
        .update({ etiqueta_actual: etapa, etiqueta_actualizada_en: new Date().toISOString(), ...(contactoId && !r.contacto_id ? { contacto_id: contactoId } : {}) })
        .eq('id', r.id);
      if (e1) throw new Error(`No se pudo guardar la etapa (${e1.message})`);
      const { error: e2 } = await db.from('logs_etiquetas_proactivas').insert({
        id_reserva_principal: r.id_reserva_principal,
        email: r.email,
        etiqueta_anterior: r.etiqueta_actual || '',
        etiqueta_nueva: etapa,
      });
      if (e2) console.error('reservas: no se pudo registrar el log de etiquetas', e2);
      resumen.cambiadas++;

      if (contactoId) {
        await quitarEtiquetas(db, contactoId, ETIQUETAS_CICLO.filter((t) => t !== etapa));
        await agregarEtiquetas(db, contactoId, [etapa]);
      }

      const clave = CLAVE_POR_ETAPA[etapa];
      const fechaClave = r.check_in ? fechaCR(r.check_in) : 'sin-fecha';
      const res = await dispararAutomatizacion(db, clave, {
        contactoId,
        reservaId: r.id,
        // Con la fecha: si la reserva cambia de fecha, el recordatorio vuelve a tocar.
        claveUnica: `${clave}:${r.id_reserva_principal}:${fechaClave}`,
        datos: { id_reserva: r.id_reserva_principal, etapa },
      });
      if (res.estado !== 'omitida' || res.detalle !== 'Está apagada') resumen.disparadas++;
      if (res.estado === 'ok') resumen.enviadas++;
      if (res.estado === 'error') resumen.errores++;
    } catch (e) {
      resumen.errores++;
      console.error(`reservas: la reserva ${r.id_reserva_principal} falló`, e);
    }
  }
  return resumen;
}

/** Pide la reseña N días después del check-out (pedir_resena). Devuelve cuántas se enviaron. */
export async function pedirResenas(db: SupabaseClient, hoy: string): Promise<number> {
  const { data: auto, error } = await db.from('automatizaciones').select('activa, config').eq('clave', 'pedir_resena').maybeSingle();
  if (error) throw new Error(`No se pudo leer «pedir_resena» (${error.message})`);
  if (!auto?.activa) return 0;
  const config = configEfectiva('pedir_resena', auto.config as Record<string, unknown>);
  const dias = Math.max(1, Math.min(30, Number(config.dias_despues_checkout ?? 3) || 3));
  const salida = sumarDias(hoy, -dias);
  const { data, error: e2 } = await db
    .from('reservas_orbe')
    .select('id, id_reserva_principal, contacto_id')
    .in('estado', ESTADOS_VIVOS)
    .not('contacto_id', 'is', null)
    .gte('check_out', `${salida}T00:00:00-06:00`)
    .lt('check_out', `${sumarDias(salida, 1)}T00:00:00-06:00`);
  if (e2) throw new Error(`No se pudieron leer las salidas (${e2.message})`);
  let enviadas = 0;
  for (const r of data ?? []) {
    const res = await dispararAutomatizacion(db, 'pedir_resena', {
      contactoId: r.contacto_id,
      reservaId: r.id,
      claveUnica: `pedir_resena:${r.id_reserva_principal}`,
      datos: { id_reserva: r.id_reserva_principal },
    });
    if (res.estado === 'ok') enviadas++;
  }
  return enviadas;
}
