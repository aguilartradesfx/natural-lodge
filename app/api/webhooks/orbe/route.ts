import { after } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { parseOrbePayload } from '@/lib/orbe-parser';
import { agregarEtiquetas, quitarEtiquetas, registrarActividad, registrarLead } from '@/lib/crm/contactos';
import { dispararAutomatizacion } from '@/lib/automatizaciones/motor';
import { ETIQUETAS_CICLO, ETIQUETA_CANCELADA, ETIQUETA_CONFIRMADA, decidirAccion, type AccionReserva } from '@/lib/automatizaciones/ciclo';
import { logWorkflowError } from '@/lib/error-log';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const WORKFLOW = 'flujo_1_orbe';

// Reservas de Orbe (antes Flujo 1 de n8n → GHL). Cada notificación:
//   1. se deduplica por id_evento y queda en logs_webhook_orbe (historial inmutable),
//   2. actualiza reservas_orbe,
//   3. crea o completa al huésped en el CRM (registrarLead: tipo huésped, origen orbe) y lo
//      enlaza a la reserva,
//   4. queda en su historial (actividad 'reserva') con la etiqueta «Confirmada ✅» o «Cancelado ❌»,
//   5. después de responder, dispara "Reserva confirmada" o "Reserva cancelada" (que solo
//      envían si están encendidas en /automatizaciones).
// Ya no crea citas ni contactos en GHL.

type Reserva = ReturnType<typeof parseOrbePayload>;

// Columnas que se escriben tanto en el historial como en la reserva.
function reservaColumns(r: Reserva) {
  return {
    id_evento: r.id_evento,
    id_reserva_principal: r.id_reserva_principal,
    id_reserva_secundario: r.id_reserva_secundario,
    estado: r.estado,
    nombre: r.nombre,
    apellido: r.apellido,
    telefono: r.telefono,
    email: r.email,
    check_in: r.check_in,
    check_out: r.check_out,
    fecha_creacion_reserva: r.fecha_creacion_reserva,
    adultos: r.adultos,
    ninos: r.ninos,
    tipo_habitacion: r.tipo_habitacion,
    cantidad_habitaciones: r.cantidad_habitaciones,
    monto_total: r.monto_total,
    moneda: r.moneda,
    monto_tarifa_base: r.monto_tarifa_base,
    nombre_hotel: r.nombre_hotel,
    id_hotel: r.id_hotel,
    tipo_canal_venta: r.tipo_canal_venta,
    agente_origen: r.agente_origen,
    timestamp_webhook: r.timestamp_webhook,
  };
}

const ymd = (iso: string | null) => (iso ? iso.slice(0, 10) : '?');

function resumenReserva(r: Reserva, accion: AccionReserva): string {
  const quien = `${r.nombre} ${r.apellido}`.trim();
  const base = `Reserva ${r.id_reserva_principal}${quien ? ` - ${quien}` : ''} · del ${ymd(r.check_in)} al ${ymd(r.check_out)}`;
  const que = { crear: 'nueva', actualizar: 'modificada', cancelar: 'cancelada', sin_accion: 'sin cambios' }[accion];
  return `${base} (${que})`;
}

export async function POST(req: Request) {
  // ── Seguridad opcional: secreto compartido ──
  const secret = process.env.ORBE_WEBHOOK_SECRET;
  if (secret) {
    const provided = req.headers.get('x-orbe-secret') || new URL(req.url).searchParams.get('secret') || '';
    if (provided !== secret) {
      return Response.json({ error: 'No autorizado' }, { status: 401 });
    }
  }

  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return Response.json({ error: 'JSON inválido' }, { status: 400 });
  }

  const db = createAdminClient();

  let r: Reserva;
  try {
    r = parseOrbePayload(rawBody);
  } catch (err) {
    await logWorkflowError({ workflow: WORKFLOW, node: 'parse', error: err });
    return Response.json({ error: 'No se pudo parsear el payload' }, { status: 400 });
  }

  if (!r.id_reserva_principal) {
    return Response.json({ error: 'Payload sin id_reserva_principal' }, { status: 422 });
  }

  try {
    // 1) Dedup por id_evento ──
    if (r.id_evento) {
      const { data: dup, error } = await db.from('logs_webhook_orbe').select('id').eq('id_evento', r.id_evento).limit(1).maybeSingle();
      if (error) throw error;
      if (dup) return Response.json({ ok: true, duplicado: true, id_evento: r.id_evento });
    }

    // 2) Historial inmutable ──
    const { error: errLog } = await db.from('logs_webhook_orbe').insert(reservaColumns(r));
    if (errLog) throw errLog;

    // 3) Lo que había antes y la reserva actualizada ──
    const { data: previa, error: errPrevia } = await db
      .from('reservas_orbe')
      .select('id, estado, contacto_id')
      .eq('id_reserva_principal', r.id_reserva_principal)
      .maybeSingle();
    if (errPrevia) throw errPrevia;

    const { data: reserva, error: errUpsert } = await db
      .from('reservas_orbe')
      .upsert(reservaColumns(r), { onConflict: 'id_reserva_principal' })
      .select('id, estado, contacto_id')
      .single();
    if (errUpsert) throw errUpsert;

    const estado: string = reserva?.estado ?? r.estado;
    const accion = decidirAccion(previa ? previa.estado ?? '' : null, estado);

    // 4) Huésped en el CRM ──
    let contactoId: string | null = reserva?.contacto_id ?? previa?.contacto_id ?? null;
    if (r.email || r.telefono || !contactoId) {
      const { contacto } = await registrarLead(db, {
        nombre: r.nombre || null,
        apellidos: r.apellido || null,
        email: r.email || null,
        telefono: r.telefono || null,
        tipo: 'huesped',
        origen: 'orbe',
      });
      contactoId = contacto.id;
    }
    if (contactoId && reserva?.contacto_id !== contactoId) {
      const { error } = await db.from('reservas_orbe').update({ contacto_id: contactoId }).eq('id', reserva.id);
      if (error) throw error;
    }

    if (contactoId) {
      if (accion === 'crear' || accion === 'actualizar') {
        await agregarEtiquetas(db, contactoId, [ETIQUETA_CONFIRMADA]);
      } else if (accion === 'cancelar') {
        await quitarEtiquetas(db, contactoId, [...ETIQUETAS_CICLO]);
        await agregarEtiquetas(db, contactoId, [ETIQUETA_CANCELADA]);
      }
      try {
        await registrarActividad(db, {
          contacto_id: contactoId,
          tipo: 'reserva',
          contenido: resumenReserva(r, accion),
          autor: 'orbe',
          externo_id: r.id_evento ? `orbe:${r.id_evento}` : null,
          datos: {
            proveedor: 'orbe',
            evento: accion,
            id_reserva: r.id_reserva_principal,
            estado,
            inicio: r.check_in,
            fin: r.check_out,
            habitacion: r.tipo_habitacion || null,
            adultos: r.adultos,
            ninos: r.ninos,
            monto: r.monto_total,
            moneda: r.moneda,
            canal_venta: r.tipo_canal_venta || null,
          },
        });
      } catch (e) {
        // Una actividad repetida (mismo id_evento) no tumba la reserva.
        if (!(e instanceof Error && e.message.includes('duplicate'))) throw e;
      }
    }

    // 5) Automatizaciones, después de responder (un correo no demora la respuesta a Orbe) ──
    const reservaId = reserva.id as string;
    after(async () => {
      const ctx = { contactoId, reservaId, datos: { id_reserva: r.id_reserva_principal, estado, accion } };
      await dispararAutomatizacion(db, 'reservas_orbe', { ...ctx, datos: { ...ctx.datos, detalle: resumenReserva(r, accion) } });
      if (accion === 'crear') {
        await dispararAutomatizacion(db, 'reserva_confirmada', { ...ctx, claveUnica: `reserva_confirmada:${r.id_reserva_principal}` });
      } else if (accion === 'cancelar') {
        await dispararAutomatizacion(db, 'reserva_cancelada', { ...ctx, claveUnica: `reserva_cancelada:${r.id_reserva_principal}` });
      }
    });

    return Response.json({ ok: true, id_reserva: r.id_reserva_principal, estado, accion, contactoId });
  } catch (err) {
    await logWorkflowError({
      workflow: WORKFLOW,
      error: err,
      context: { id_reserva: r.id_reserva_principal, id_evento: r.id_evento },
    });
    return Response.json({ error: 'Error procesando la reserva' }, { status: 500 });
  }
}
