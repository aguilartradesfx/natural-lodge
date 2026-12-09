import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { ErrorCrm, agregarEtiquetas, nombreCompleto, notificar, obtenerContacto, quitarEtiquetas } from '@/lib/crm/contactos';
import type { Automatizacion, Contacto, ReservaOrbe } from '@/lib/crm/tipos';
import { enviarCorreo } from '@/lib/correo';
import { enlaceBaja } from '@/lib/correo/baja';
import { esReenvioOta } from '@/lib/correo/reenvios';
import { leerAjuste } from '@/lib/ajustes';
import { cargarPlantillaCorreo, crearTarea, moverOportunidad } from './acciones';
import { armarCorreo } from './armado';
import { configEfectiva, definicionDe, plantillaCorreoDe, plantillaWhatsAppDe, requisitosDe, NOMBRE_REQUISITO, type Requisito } from './catalogo';
import { estadoConexiones, simple } from './conexiones';
import { configSecuencia } from './secuencia-reglas';
import { renderizar, type FuentesVariables, type ReservaVariables } from './variables';
import { enviarPlantillaWhatsApp } from './whatsapp';

// Motor de automatizaciones. Dueño: paquete 6. Cualquier parte del sistema dispara una
// automatización por su clave (tabla `automatizaciones`); el motor:
//   1. la lee y la salta si está apagada (salvo config.activa_siempre o si la maneja otra
//      pantalla, que solo usa el motor para dejar registro),
//   2. evita repetir: `claveUnica` se reserva en automatizacion_ejecuciones antes de actuar,
//   3. revisa que lo que necesita esté conectado (correo, WhatsApp, Google Business),
//   4. corre las acciones de esa clave (correo, plantilla de WhatsApp, aviso, etiqueta,
//      oportunidad, tarea),
//   5. registra el resultado (ok / omitida / error, con detalle y datos) y suma la ejecución.
// Nunca lanza: devuelve el estado.

export interface ContextoAutomatizacion {
  contactoId?: string | null;
  oportunidadId?: string | null;
  /** reservas_orbe.id (uuid) o id_reserva_principal. */
  reservaId?: string | number | null;
  /** Evita correr dos veces lo mismo, p. ej. `checkin_manana:<reserva>`. */
  claveUnica?: string;
  datos?: Record<string, unknown>;
}

export type ResultadoAutomatizacion = { estado: 'ok' | 'omitida' | 'error'; detalle?: string };

/** Una acción que decide no hacer nada (sin correo, no contactar…): queda como "omitida". */
export class Omision extends Error {
  constructor(mensaje: string) {
    super(mensaje);
    this.name = 'Omision';
  }
}

const AUTOR = 'automatizacion';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// ── Contexto ─────────────────────────────────────────────────────

interface Contexto {
  auto: Automatizacion;
  config: Record<string, unknown>;
  ctx: ContextoAutomatizacion;
  contacto: Contacto | null;
  reserva: ReservaVariables | null;
}

async function leerAutomatizacion(db: SupabaseClient, clave: string): Promise<Automatizacion | null> {
  const { data, error } = await db.from('automatizaciones').select('*').eq('clave', clave).maybeSingle();
  if (error) throw new Error(`No se pudo leer la automatización ${clave} (${error.message})`);
  return (data as Automatizacion | null) ?? null;
}

const COLUMNAS_RESERVA = 'id, id_reserva_principal, check_in, check_out, tipo_habitacion, adultos, ninos, monto_total, moneda, contacto_id, estado';

async function leerReserva(db: SupabaseClient, ref: string | number): Promise<(ReservaVariables & Partial<ReservaOrbe>) | null> {
  const id = String(ref);
  const { data, error } = await db
    .from('reservas_orbe')
    .select(COLUMNAS_RESERVA)
    .eq(UUID.test(id) ? 'id' : 'id_reserva_principal', id)
    .maybeSingle();
  if (error) throw new Error(`No se pudo leer la reserva (${error.message})`);
  return (data as (ReservaVariables & Partial<ReservaOrbe>) | null) ?? null;
}

/** La reserva más reciente del contacto (para la vista previa). */
async function ultimaReserva(db: SupabaseClient, contactoId: string): Promise<ReservaVariables | null> {
  const { data, error } = await db
    .from('reservas_orbe')
    .select(COLUMNAS_RESERVA)
    .eq('contacto_id', contactoId)
    .order('check_in', { ascending: false, nullsFirst: false })
    .limit(1);
  if (error) throw new Error(`No se pudo leer la reserva (${error.message})`);
  return (data?.[0] as ReservaVariables | undefined) ?? null;
}

function fuentesDe(c: Contexto): FuentesVariables {
  return {
    contacto: c.contacto,
    reserva: c.reserva,
    extra: { enlace_resena: String(c.config.enlace_resena ?? '') || null },
    enlaceBaja: c.contacto ? enlaceBaja(c.contacto.id) : null,
  };
}

// ── Acciones de mensaje ──────────────────────────────────────────

/**
 * Si el correo es un alias de reenvío de Booking/Expedia/Agoda y el remitente todavía no está
 * registrado en su extranet, el motivo para no escribirle (rebotaría); si no, null.
 */
async function bloqueoReenvio(db: SupabaseClient, email: string | null): Promise<string | null> {
  const plataforma = esReenvioOta(email);
  if (!plataforma) return null;
  if ((await leerAjuste(db, 'correo_saliente')).reenvios_ota) return null;
  return `Es un correo de reenvío de ${plataforma}: no se envía hasta registrar el remitente en la extranet de ${plataforma}`;
}

async function mandarCorreo(c: Contexto, db: SupabaseClient, ref: string, extra: { rastrear?: boolean; datos?: Record<string, unknown>; metadata?: Record<string, string> } = {}) {
  if (!c.contacto) throw new Omision('No hay contacto');
  if (!c.contacto.email) throw new Omision('El contacto no tiene correo');
  const bloqueo = await bloqueoReenvio(db, c.contacto.email);
  if (bloqueo) throw new Omision(bloqueo);
  const plantilla = await cargarPlantillaCorreo(db, ref);
  if (!plantilla) throw new ErrorCrm('datos', `La plantilla de correo «${ref}» no existe.`);
  const correo = armarCorreo(plantilla, fuentesDe(c));
  if (!correo.asunto) throw new Omision(`La plantilla «${plantilla.nombre}» no tiene asunto: no se envía`);
  const enviado = await enviarCorreo({
    db,
    para: c.contacto.email,
    nombrePara: nombreCompleto(c.contacto),
    asunto: correo.asunto,
    html: correo.html,
    contactoId: c.contacto.id,
    autor: AUTOR,
    rastrear: extra.rastrear ?? true,
    enlaceBaja: enlaceBaja(c.contacto.id),
    metadata: { contactoId: c.contacto.id, automatizacion: c.auto.clave, ...(extra.metadata ?? {}) },
    datos: { plantilla_id: plantilla.id, plantilla: plantilla.nombre, automatizacion: c.auto.clave, ...(extra.datos ?? {}) },
  });
  return { plantilla: plantilla.nombre, asunto: correo.asunto, ...enviado };
}

async function mandarWhatsApp(c: Contexto, db: SupabaseClient) {
  const wa = plantillaWhatsAppDe(c.config);
  if (!wa) throw new Omision('Sin plantilla de WhatsApp');
  if (!c.contacto) throw new Omision('No hay contacto');
  if (!c.contacto.telefono) throw new Omision('El contacto no tiene teléfono');
  const fuentes = fuentesDe(c);
  const parametros = wa.parametros.map((p) => renderizar(p, fuentes).texto);
  const r = await enviarPlantillaWhatsApp({ db, contactoId: c.contacto.id, plantilla: wa.nombre, idioma: wa.idioma, parametros, autor: AUTOR });
  return { plantilla: wa.nombre, actividadId: r.actividadId };
}

/** Correo y/o WhatsApp según la config. Lo que se omite no tumba lo que sí se pudo. */
async function ejecutarMensajes(c: Contexto, db: SupabaseClient) {
  const tareas: { canal: string; correr: () => Promise<Record<string, unknown>> }[] = [];
  const correo = plantillaCorreoDe(c.config);
  if (correo) tareas.push({ canal: 'Correo', correr: () => mandarCorreo(c, db, correo) });
  if (plantillaWhatsAppDe(c.config)) tareas.push({ canal: 'WhatsApp', correr: () => mandarWhatsApp(c, db) });
  if (!tareas.length) throw new Omision('No tiene ningún mensaje configurado');

  const hechos: string[] = [];
  const omitidos: string[] = [];
  const errores: Error[] = [];
  const datos: Record<string, unknown> = {};
  for (const t of tareas) {
    try {
      datos[t.canal.toLowerCase()] = await t.correr();
      hechos.push(`${t.canal} enviado`);
    } catch (e) {
      if (e instanceof Omision) omitidos.push(`${t.canal}: ${e.message}`);
      else errores.push(e instanceof Error ? e : new Error(String(e)));
    }
  }
  if (!hechos.length && errores.length) throw errores[0];
  if (!hechos.length) throw new Omision(omitidos.join(' · '));
  return { detalle: [...hechos, ...omitidos, ...errores.map((e) => `Falló: ${e.message}`)].join(' · '), datos };
}

// ── Ejecutores por clave ─────────────────────────────────────────

type Ejecutor = (c: Contexto, db: SupabaseClient) => Promise<{ detalle: string; datos?: Record<string, unknown> }>;

const EJECUTORES: Record<string, Ejecutor> = {
  reservas_orbe: async (c) => ({ detalle: String(c.ctx.datos?.detalle ?? 'Reserva registrada en el CRM') }),
  reserva_confirmada: ejecutarMensajes,
  checkin_3_dias: ejecutarMensajes,
  checkin_manana: ejecutarMensajes,
  checkin_hoy: ejecutarMensajes,
  checkout: ejecutarMensajes,
  pedir_resena: ejecutarMensajes,

  reserva_cancelada: async (c, db) => {
    const partes: string[] = [];
    const datos: Record<string, unknown> = {};
    const correo = plantillaCorreoDe(c.config);
    if (correo) {
      try {
        datos.correo = await mandarCorreo(c, db, correo);
        partes.push('Correo enviado');
      } catch (e) {
        if (!(e instanceof Omision)) throw e;
        partes.push(`Correo: ${e.message}`);
      }
    }
    if (c.config.notificar_equipo !== false) {
      const quien = c.contacto ? nombreCompleto(c.contacto) : 'Un huésped';
      await notificar(db, {
        tipo: 'reserva',
        titulo: `${quien} canceló su reserva`,
        cuerpo: c.reserva ? `Reserva ${c.reserva.id_reserva_principal}` : null,
        enlace: c.contacto ? `/contactos/${c.contacto.id}` : '/reservas',
        contacto_id: c.contacto?.id ?? null,
      });
      partes.push('Equipo avisado');
    }
    if (!partes.length) throw new Omision('No tiene acciones encendidas');
    return { detalle: partes.join(' · '), datos };
  },

  prospeccion_secuencia: async (c, db) => {
    const cfg = configSecuencia(c.config);
    const paso = Number(c.ctx.datos?.paso ?? 0);
    const p = cfg.pasos[paso];
    if (!p) throw new ErrorCrm('datos', `La secuencia no tiene el paso ${paso + 1}.`);
    const r = await mandarCorreo(c, db, p.plantilla, {
      rastrear: true,
      datos: { paso: paso + 1, inscripcion_id: c.ctx.datos?.inscripcion_id ?? null },
      metadata: { paso: String(paso + 1), inscripcionId: String(c.ctx.datos?.inscripcion_id ?? '') },
    });
    return { detalle: `Correo ${paso + 1} enviado: «${r.asunto}»`, datos: { correo: r, paso: paso + 1 } };
  },

  prospeccion_respuesta: async (c, db) => {
    if (!c.contacto) throw new Omision('No hay contacto');
    const partes: string[] = ['Secuencia detenida'];
    if (c.config.quitar_etiqueta !== false) {
      const cfgSec = configSecuencia(await configDeSecuencia(db));
      await quitarEtiquetas(db, c.contacto.id, [cfgSec.etiqueta]);
      partes.push(`Sin la etiqueta «${cfgSec.etiqueta}»`);
    }
    if (c.config.etapa) {
      const etapa = await moverOportunidad(db, { contactoId: c.contacto.id, oportunidadId: c.ctx.oportunidadId, etapa: String(c.config.etapa), autor: AUTOR });
      partes.push(etapa ? `Oportunidad en «${etapa}»` : 'Sin oportunidad que mover');
    }
    if (c.config.notificar_equipo !== false) {
      await notificar(db, {
        tipo: 'prospeccion',
        titulo: `${nombreCompleto(c.contacto)} respondió la secuencia`,
        cuerpo: String(c.ctx.datos?.resumen ?? '') || null,
        enlace: `/contactos/${c.contacto.id}`,
        contacto_id: c.contacto.id,
      });
      partes.push('Equipo avisado');
    }
    return { detalle: partes.join(' · ') };
  },

  prospeccion_rebotes: async (c, db) => {
    if (!c.contacto) throw new Omision('No hay contacto');
    const partes: string[] = ['Secuencia detenida'];
    if (c.config.etiqueta) {
      await agregarEtiquetas(db, c.contacto.id, [String(c.config.etiqueta)]);
      partes.push(`Etiqueta «${String(c.config.etiqueta)}»`);
    }
    if (c.config.etapa) {
      const etapa = await moverOportunidad(db, { contactoId: c.contacto.id, oportunidadId: c.ctx.oportunidadId, etapa: String(c.config.etapa), autor: AUTOR });
      partes.push(etapa ? `Oportunidad en «${etapa}»` : 'Sin oportunidad que mover');
    }
    if (c.config.notificar_equipo !== false) {
      await notificar(db, {
        tipo: 'prospeccion',
        titulo: `Rebotó el correo de ${nombreCompleto(c.contacto)}`,
        cuerpo: String(c.ctx.datos?.diagnostico ?? '') || c.contacto.email,
        enlace: `/contactos/${c.contacto.id}`,
        contacto_id: c.contacto.id,
      });
      partes.push('Equipo avisado');
    }
    return { detalle: partes.join(' · ') };
  },

  lead_sin_respuesta: async (c, db) => {
    if (!c.contacto) throw new Omision('No hay contacto');
    const quien = nombreCompleto(c.contacto);
    const canal = String(c.ctx.datos?.canal ?? 'la bandeja');
    const horas = Number(c.ctx.datos?.horas ?? 0);
    const tarea = await crearTarea(db, {
      contactoId: c.contacto.id,
      titulo: `Responder a ${quien} (${canal})`,
      notas: horas ? `Lleva ${Math.floor(horas)} horas hábiles esperando respuesta.` : null,
      prioridad: c.config.prioridad === 'normal' ? 'normal' : 'alta',
      venceAt: new Date().toISOString(),
      externoId: c.ctx.claveUnica ? `auto:${c.ctx.claveUnica}` : null,
    });
    await notificar(db, {
      tipo: 'bandeja',
      titulo: `${quien} espera respuesta`,
      cuerpo: `Escribió por ${canal} y nadie le ha contestado.`,
      enlace: `/bandeja/${c.contacto.id}`,
      contacto_id: c.contacto.id,
    });
    return { detalle: tarea ? 'Tarea creada · Equipo avisado' : 'La tarea ya existía · Equipo avisado', datos: { tarea_id: tarea } };
  },
};

async function configDeSecuencia(db: SupabaseClient): Promise<Record<string, unknown>> {
  const fila = await leerAutomatizacion(db, 'prospeccion_secuencia');
  return configEfectiva('prospeccion_secuencia', fila?.config);
}

// ── Registro ─────────────────────────────────────────────────────

async function guardarEjecucion(
  db: SupabaseClient,
  ejecucionId: string | null,
  fila: { automatizacion_id: string; contacto_id: string | null; estado: 'ok' | 'omitida' | 'error'; detalle: string; datos: Record<string, unknown>; clave_unica: string | null },
): Promise<void> {
  const res = ejecucionId
    ? await db.from('automatizacion_ejecuciones').update(fila).eq('id', ejecucionId)
    : await db.from('automatizacion_ejecuciones').insert(fila);
  if (res.error) console.error('automatizaciones: no se pudo registrar la ejecución', res.error);
}

async function sumarEjecucion(db: SupabaseClient, auto: Automatizacion): Promise<void> {
  const { error } = await db.rpc('automatizacion_sumar_ejecucion', { p_id: auto.id });
  if (!error) return;
  // Sin la función (migración sin aplicar): suma no atómica, mejor que nada.
  const { error: e2 } = await db
    .from('automatizaciones')
    .update({ ejecuciones: (auto.ejecuciones ?? 0) + 1, ultima_ejecucion_at: new Date().toISOString() })
    .eq('id', auto.id);
  if (e2) console.error('automatizaciones: no se pudo sumar la ejecución', e2);
}

// ── Disparar ─────────────────────────────────────────────────────

export async function dispararAutomatizacion(db: SupabaseClient, clave: string, ctx: ContextoAutomatizacion): Promise<ResultadoAutomatizacion> {
  let auto: Automatizacion | null;
  try {
    auto = await leerAutomatizacion(db, clave);
  } catch (e) {
    return { estado: 'error', detalle: e instanceof Error ? e.message : String(e) };
  }
  if (!auto) return { estado: 'omitida', detalle: `No existe la automatización «${clave}»` };

  const def = definicionDe(clave);
  const config = configEfectiva(clave, auto.config);
  if (!auto.activa && !config.activa_siempre && !def?.gestionadaEn) return { estado: 'omitida', detalle: 'Está apagada' };

  const datosBase: Record<string, unknown> = {
    ...(ctx.datos ?? {}),
    ...(ctx.reservaId !== undefined && ctx.reservaId !== null ? { reserva_id: String(ctx.reservaId) } : {}),
    ...(ctx.contactoId ? { contacto_id: ctx.contactoId } : {}),
    ...(ctx.oportunidadId ? { oportunidad_id: ctx.oportunidadId } : {}),
  };

  // 1. Reservar la clave única antes de actuar: dos disparos simultáneos no mandan dos correos.
  let ejecucionId: string | null = null;
  if (ctx.claveUnica) {
    const { data, error } = await db
      .from('automatizacion_ejecuciones')
      .insert({ automatizacion_id: auto.id, contacto_id: ctx.contactoId ?? null, estado: 'omitida', detalle: 'En curso…', datos: datosBase, clave_unica: ctx.claveUnica })
      .select('id')
      .single();
    if (error) {
      if (error.code === '23505') return { estado: 'omitida', detalle: 'Ya se había ejecutado' };
      return { estado: 'error', detalle: `No se pudo registrar la ejecución (${error.message})` };
    }
    ejecucionId = (data as { id: string }).id;
  }

  const fila = (estado: 'ok' | 'omitida' | 'error', detalle: string, datos: Record<string, unknown> = {}) => ({
    automatizacion_id: auto!.id,
    contacto_id: ctx.contactoId ?? null,
    estado,
    detalle: detalle.slice(0, 2000),
    datos: { ...datosBase, ...datos },
    // Lo que no se hizo (omitida/error) libera la clave: si el evento vuelve a pasar, se reintenta.
    clave_unica: estado === 'ok' ? ctx.claveUnica ?? null : null,
  });

  try {
    const contacto = ctx.contactoId ? await obtenerContacto(db, ctx.contactoId) : null;
    if (ctx.contactoId && !contacto) throw new Omision('El contacto ya no existe');
    let reserva: ReservaVariables | null = null;
    if (ctx.reservaId !== undefined && ctx.reservaId !== null) reserva = await leerReserva(db, ctx.reservaId);

    // 2. No contactar.
    if (def?.envia && contacto?.dnd && !def.gestionadaEn) throw new Omision('El contacto está marcado como no contactar');

    // 3. Conexiones que necesita.
    const requisitos = requisitosDe(clave, config, auto.requiere);
    if (requisitos.length) {
      const conexiones = simple(await estadoConexiones(db));
      const faltan = requisitos.filter((r: Requisito) => !conexiones[r]);
      if (faltan.length) throw new Omision(`Falta conectar: ${faltan.map((r) => NOMBRE_REQUISITO[r]).join(', ')}`);
    }

    // 4. Acciones.
    const ejecutor = EJECUTORES[clave];
    const r = ejecutor
      ? await ejecutor({ auto, config, ctx, contacto, reserva }, db)
      : { detalle: String(ctx.datos?.detalle ?? 'Registrada') };

    await guardarEjecucion(db, ejecucionId, fila('ok', r.detalle, r.datos));
    await sumarEjecucion(db, auto);
    return { estado: 'ok', detalle: r.detalle };
  } catch (e) {
    const omitida = e instanceof Omision;
    const detalle = e instanceof Error ? e.message : String(e);
    await guardarEjecucion(db, ejecucionId, fila(omitida ? 'omitida' : 'error', detalle));
    if (!omitida) console.error(`automatizaciones: ${clave} falló`, e);
    return { estado: omitida ? 'omitida' : 'error', detalle };
  }
}

// ── Vista previa ─────────────────────────────────────────────────

export type MensajePrevia =
  | {
      canal: 'correo';
      etiqueta: string;
      plantilla: string;
      para: string | null;
      asunto: string;
      html: string;
      faltantes: string[];
      pieAgregado: boolean;
      seEnviaria: boolean;
      motivo: string | null;
    }
  | {
      canal: 'whatsapp';
      etiqueta: string;
      plantilla: string;
      idioma: string;
      para: string | null;
      parametros: string[];
      faltantes: string[];
      seEnviaria: boolean;
      motivo: string | null;
    };

export interface VistaPrevia {
  contacto: { id: string; nombre: string; email: string | null; telefono: string | null; dnd: boolean };
  reserva: { id_reserva_principal: string; check_in: string | null; check_out: string | null } | null;
  mensajes: MensajePrevia[];
  avisos: string[];
}

/**
 * Lo que mandaría la automatización a este contacto, armado exactamente igual que al enviar,
 * SIN enviar nada. Para la secuencia, los cuatro correos.
 */
export async function vistaPrevia(db: SupabaseClient, clave: string, contactoId: string): Promise<VistaPrevia> {
  const auto = await leerAutomatizacion(db, clave);
  if (!auto) throw new ErrorCrm('no_encontrado', 'La automatización no existe.');
  const contacto = await obtenerContacto(db, contactoId);
  if (!contacto) throw new ErrorCrm('no_encontrado', 'El contacto no existe.');
  const config = configEfectiva(clave, auto.config);
  const reserva = await ultimaReserva(db, contacto.id);
  const c: Contexto = { auto, config, ctx: { contactoId }, contacto, reserva };
  const fuentes = fuentesDe(c);
  const avisos: string[] = [];
  if (contacto.dnd) avisos.push('Este contacto está marcado como no contactar: no se le enviaría nada.');
  const usaReserva = ['reserva_confirmada', 'checkin_3_dias', 'checkin_manana', 'checkin_hoy', 'checkout', 'pedir_resena', 'reserva_cancelada'].includes(clave);
  if (usaReserva && !reserva) avisos.push('Este contacto no tiene reservas: los datos de la reserva quedan vacíos.');

  const conexiones = simple(await estadoConexiones(db));
  const bloqueo = await bloqueoReenvio(db, contacto.email);
  const mensajes: MensajePrevia[] = [];

  const previaCorreo = async (ref: string, etiqueta: string) => {
    const p = await cargarPlantillaCorreo(db, ref);
    if (!p) {
      avisos.push(`${etiqueta}: la plantilla «${ref}» no existe.`);
      return;
    }
    const armado = armarCorreo(p, fuentes);
    const motivo = !armado.asunto
      ? 'La plantilla no tiene asunto: este correo no se envía hasta ponérselo.'
      : !contacto.email
        ? 'El contacto no tiene correo.'
        : contacto.dnd
          ? 'El contacto está marcado como no contactar.'
          : bloqueo
            ? `${bloqueo}.`
            : !conexiones.correo
              ? 'Todavía no hay un correo conectado.'
              : null;
    mensajes.push({
      canal: 'correo',
      etiqueta,
      plantilla: p.nombre,
      para: contacto.email,
      asunto: armado.asunto,
      html: armado.html,
      faltantes: armado.faltantes,
      pieAgregado: armado.pieAgregado,
      seEnviaria: !motivo,
      motivo,
    });
  };

  if (clave === 'prospeccion_secuencia') {
    const cfg = configSecuencia(config);
    for (let i = 0; i < cfg.pasos.length; i++) await previaCorreo(cfg.pasos[i].plantilla, `Correo ${i + 1}`);
  } else {
    const correo = plantillaCorreoDe(config);
    if (correo) await previaCorreo(correo, 'Correo');
    const wa = plantillaWhatsAppDe(config);
    if (wa) {
      const rend = wa.parametros.map((p) => renderizar(p, fuentes));
      const motivo = !contacto.telefono ? 'El contacto no tiene teléfono.' : !conexiones.whatsapp ? 'WhatsApp todavía no está conectado.' : contacto.dnd ? 'El contacto está marcado como no contactar.' : null;
      mensajes.push({
        canal: 'whatsapp',
        etiqueta: 'WhatsApp',
        plantilla: wa.nombre,
        idioma: wa.idioma,
        para: contacto.telefono,
        parametros: rend.map((r) => r.texto),
        faltantes: [...new Set(rend.flatMap((r) => r.faltantes))],
        seEnviaria: !motivo,
        motivo,
      });
    }
  }
  if (!mensajes.length && definicionDe(clave)?.envia) avisos.push('Esta automatización no tiene ningún mensaje configurado.');

  return {
    contacto: { id: contacto.id, nombre: nombreCompleto(contacto), email: contacto.email, telefono: contacto.telefono, dnd: contacto.dnd },
    reserva: reserva ? { id_reserva_principal: reserva.id_reserva_principal, check_in: reserva.check_in, check_out: reserva.check_out } : null,
    mensajes,
    avisos,
  };
}
