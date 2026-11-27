import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { ErrorCrm } from '@/lib/crm/contactos';
import { leerAjuste } from '@/lib/ajustes';
import { cuentasDe, zernioConfigurado, type CuentaZernio } from '@/lib/zernio/cliente';
import { BUCKET_ADJUNTOS } from '@/lib/zernio/adjuntos';
import { esEnlaceSeguro, etiquetaLinea } from './logica';
import type { AdjuntoVista, CanalVista, ContactoConversacion, ConversacionDatos, LineaWhatsapp, MensajeVista, ResumenContacto } from './tipos';

// La conversación de la bandeja con un contacto: sus mensajes (WhatsApp, Instagram,
// Messenger, SMS, correo y comentarios), los canales por los que se le puede responder, el
// equipo (para los nombres de quien escribió) y un resumen de la ficha. Los adjuntos del
// bucket privado salen con enlaces firmados por 1 hora.

export const TIPOS_CONVERSACION = ['whatsapp', 'instagram', 'messenger', 'sms', 'correo', 'comentario'] as const;
const POR_PAGINA = 60;
const FIRMA_SEGUNDOS = 3600;

interface FilaActividad {
  id: string;
  tipo: MensajeVista['tipo'];
  direccion: MensajeVista['direccion'];
  contenido: string | null;
  datos: Record<string, unknown> | null;
  autor: string | null;
  ocurrio_at: string;
  created_at: string;
}

type Privado = { bucket?: string; path?: string; tipo?: string; nombre?: string };

/** Pasa las actividades a lo que muestra el chat, firmando los adjuntos privados de una vez. */
export async function aVista(db: SupabaseClient, filas: FilaActividad[]): Promise<MensajeVista[]> {
  const paths = new Set<string>();
  for (const f of filas) {
    const privados = f.datos?.adjuntos_privados;
    if (Array.isArray(privados)) for (const p of privados as Privado[]) if (p?.path && (p.bucket ?? BUCKET_ADJUNTOS) === BUCKET_ADJUNTOS) paths.add(p.path);
  }
  const firmados = new Map<string, string>();
  if (paths.size) {
    const { data, error } = await db.storage.from(BUCKET_ADJUNTOS).createSignedUrls([...paths], FIRMA_SEGUNDOS);
    if (error) console.error('bandeja: no se pudieron firmar los adjuntos', error);
    for (const s of data ?? []) if (s.path && s.signedUrl) firmados.set(s.path, s.signedUrl);
  }
  return filas.map((f) => {
    const d = f.datos ?? {};
    const adjuntos: AdjuntoVista[] = [];
    if (Array.isArray(d.adjuntos_privados)) {
      for (const p of d.adjuntos_privados as Privado[]) {
        const url = p?.path ? firmados.get(p.path) : undefined;
        if (url) adjuntos.push({ url, tipo: p.tipo ?? null, nombre: p.nombre ?? 'Archivo' });
      }
    }
    if (Array.isArray(d.adjuntos)) {
      for (const u of d.adjuntos as unknown[]) if (esEnlaceSeguro(u)) adjuntos.push({ url: u.trim(), tipo: null, nombre: nombreDeUrl(u) });
    }
    const texto = (k: string) => (typeof d[k] === 'string' && (d[k] as string).trim() ? (d[k] as string) : null);
    const plantilla = d.plantilla && typeof d.plantilla === 'object' ? String((d.plantilla as { nombre?: unknown }).nombre ?? '') || null : null;
    return {
      id: f.id,
      tipo: f.tipo,
      direccion: f.direccion,
      contenido: f.contenido,
      autor: f.autor,
      ocurrio_at: f.ocurrio_at,
      created_at: f.created_at,
      asunto: texto('asunto'),
      adjuntos,
      transcripcion: texto('transcripcion'),
      enviado_por: texto('enviado_por'),
      entrega: texto('entrega') ?? texto('estado'),
      error_entrega: texto('error_entrega'),
      plantilla,
      publicacion: texto('publicacion'),
      enlace: esEnlaceSeguro(d.enlace) ? (d.enlace as string) : null,
      cuenta: texto('cuenta'),
    };
  });
}

function nombreDeUrl(url: string): string {
  try {
    const ultimo = new URL(url).pathname.split('/').filter(Boolean).pop() ?? '';
    const nombre = decodeURIComponent(ultimo);
    // Los adjuntos de GHL tienen nombre de uuid: se dice qué son, no el uuid.
    if (/^[0-9a-f-]{20,}\.[a-z0-9]+$/i.test(nombre)) {
      const ext = nombre.split('.').pop()?.toLowerCase();
      return ext === 'pdf' ? 'Documento PDF' : `Archivo .${ext}`;
    }
    return nombre || 'Archivo';
  } catch {
    return 'Archivo';
  }
}

/** Mensajes de un contacto: los últimos, los anteriores a `antes` o los creados desde `desde`. */
export async function leerMensajes(
  db: SupabaseClient,
  contactoId: string,
  o: { antes?: string | null; desde?: string | null } = {},
): Promise<{ mensajes: MensajeVista[]; hayMas: boolean }> {
  let q = db
    .from('actividades')
    .select('id, tipo, direccion, contenido, datos, autor, ocurrio_at, created_at')
    .eq('contacto_id', contactoId)
    .in('tipo', TIPOS_CONVERSACION as unknown as string[]);
  if (o.desde) q = q.gte('created_at', o.desde);
  if (o.antes) q = q.lt('ocurrio_at', o.antes);
  const { data, error } = await q.order('ocurrio_at', { ascending: false }).limit(o.desde ? 200 : POR_PAGINA);
  if (error) throw new Error(`No se pudieron leer los mensajes (${error.message})`);
  const filas = ((data ?? []) as FilaActividad[]).reverse();
  return { mensajes: await aVista(db, filas), hayMas: !o.desde && filas.length === POR_PAGINA };
}

async function lineas(): Promise<CuentaZernio[]> {
  if (!zernioConfigurado()) return [];
  try {
    return await cuentasDe('whatsapp');
  } catch (e) {
    console.error('bandeja: no se pudieron leer las cuentas de Zernio', e);
    return [];
  }
}

/** Canales por los que se le puede responder, con el nombre de la línea si hay dos de WhatsApp. */
export async function leerCanales(db: SupabaseClient, contactoId: string): Promise<{ canales: CanalVista[]; fotoCanal: string | null; cuentasWa: CuentaZernio[] }> {
  const [{ data, error }, cuentasWa] = await Promise.all([
    db
      .from('contacto_canales')
      .select('id, canal, conversacion_id, cuenta_id, usuario, foto, ultimo_entrante_at, updated_at')
      .eq('contacto_id', contactoId)
      .eq('proveedor', 'zernio')
      .order('updated_at', { ascending: false }),
    lineas(),
  ]);
  if (error) throw new Error(`No se pudieron leer los canales (${error.message})`);
  const filas = (data ?? []) as {
    id: string;
    canal: string;
    conversacion_id: string | null;
    cuenta_id: string | null;
    usuario: string | null;
    foto: string | null;
    ultimo_entrante_at: string | null;
  }[];
  const varias = cuentasWa.length > 1 || new Set(filas.filter((f) => f.canal === 'whatsapp').map((f) => f.cuenta_id)).size > 1;
  const nombreCanal: Record<string, string> = { whatsapp: 'WhatsApp', instagram: 'Instagram', messenger: 'Messenger' };
  const canales: CanalVista[] = filas
    .filter((f) => f.conversacion_id && (f.canal === 'whatsapp' || f.canal === 'instagram' || f.canal === 'messenger'))
    .map((f) => {
      const i = cuentasWa.findIndex((x) => x.id === f.cuenta_id);
      const etiqueta = f.canal === 'whatsapp' && varias ? `WhatsApp · ${etiquetaLinea(cuentasWa[i] ?? null, i >= 0 ? i : 0)}` : nombreCanal[f.canal];
      return {
        id: f.id,
        canal: f.canal as CanalVista['canal'],
        conversacion_id: f.conversacion_id!,
        cuenta_id: f.cuenta_id,
        etiqueta,
        usuario: f.usuario,
        ultimo_entrante_at: f.ultimo_entrante_at,
      };
    });
  return { canales, fotoCanal: filas.find((f) => f.foto)?.foto ?? null, cuentasWa };
}

export async function leerConversacion(db: SupabaseClient, contactoId: string): Promise<ConversacionDatos> {
  const { data: c, error } = await db
    .from('contactos')
    .select(
      'id, nombre, apellidos, telefono, email, empresa, tipo, origen, idioma, pais, etiquetas, foto_url, bandeja_leida_at, bandeja_archivada, bot_pausado_hasta, bot_pausado_por, ultimo_entrante_at, responsable_id',
    )
    .eq('id', contactoId)
    .maybeSingle();
  if (error) throw new Error(`No se pudo leer el contacto (${error.message})`);
  if (!c) throw new ErrorCrm('no_encontrado', 'Ese contacto ya no existe.');

  const [canalesR, mensajes, equipoR, reservasR, oportunidadesR, tareasR, botCanales] = await Promise.all([
    leerCanales(db, contactoId),
    leerMensajes(db, contactoId),
    db.from('equipo').select('id, nombre, email').order('nombre'),
    db
      .from('reservas_orbe')
      .select('id, estado, check_in, check_out, tipo_habitacion, monto_total, moneda')
      .eq('contacto_id', contactoId)
      .order('check_in', { ascending: false, nullsFirst: false })
      .limit(3),
    db
      .from('oportunidades')
      .select('id, nombre, estado, valor, moneda, etapa:pipeline_etapas(nombre)')
      .eq('contacto_id', contactoId)
      .order('updated_at', { ascending: false })
      .limit(3),
    db.from('tareas').select('id', { count: 'exact', head: true }).eq('contacto_id', contactoId).eq('hecha', false),
    leerAjuste(db, 'bot_canales'),
  ]);
  const { canales, fotoCanal, cuentasWa } = canalesR;

  const equipo = ((equipoR.data ?? []) as { id: string; nombre: string; email: string | null }[]);
  const resumen: ResumenContacto = {
    reservas: ((reservasR.data ?? []) as { id: number; estado: string | null; check_in: string | null; check_out: string | null; tipo_habitacion: string | null; monto_total: number | null; moneda: string | null }[]).map((r) => ({
      id: r.id,
      estado: r.estado,
      check_in: r.check_in,
      check_out: r.check_out,
      habitacion: r.tipo_habitacion,
      monto: r.monto_total,
      moneda: r.moneda,
    })),
    oportunidades: ((oportunidadesR.data ?? []) as unknown as { id: string; nombre: string; estado: string; valor: number | null; moneda: string; etapa: { nombre: string } | { nombre: string }[] | null }[]).map((o) => ({
      id: o.id,
      nombre: o.nombre,
      estado: o.estado,
      valor: o.valor,
      moneda: o.moneda,
      etapa: Array.isArray(o.etapa) ? (o.etapa[0]?.nombre ?? null) : (o.etapa?.nombre ?? null),
    })),
    tareas: tareasR.count ?? 0,
  };

  const contacto: ContactoConversacion = {
    id: c.id,
    nombre: c.nombre,
    apellidos: c.apellidos,
    telefono: c.telefono,
    email: c.email,
    empresa: c.empresa,
    tipo: c.tipo,
    origen: c.origen,
    idioma: c.idioma,
    pais: c.pais,
    etiquetas: c.etiquetas ?? [],
    foto: c.foto_url ?? fotoCanal,
    bandeja_leida_at: c.bandeja_leida_at,
    bandeja_archivada: c.bandeja_archivada,
    bot_pausado_hasta: c.bot_pausado_hasta,
    bot_pausado_por: c.bot_pausado_por,
    ultimo_entrante_at: c.ultimo_entrante_at,
    responsable: equipo.find((e) => e.id === c.responsable_id)?.nombre ?? null,
  };

  const lineasWhatsapp: LineaWhatsapp[] = cuentasWa.map((x, i) => ({ id: x.id, etiqueta: etiquetaLinea(x, i) }));

  return {
    contacto,
    canales,
    mensajes: mensajes.mensajes,
    hayMas: mensajes.hayMas,
    equipo: equipo.map((e) => ({ nombre: e.nombre, email: e.email })),
    resumen,
    lineasWhatsapp,
    botCanales: { whatsapp: !!botCanales.whatsapp, instagram: !!botCanales.instagram, messenger: !!botCanales.messenger },
  };
}

/** Estado chico de la conversación para el refresco periódico (sin volver a leer todo). */
export async function estadoConversacion(db: SupabaseClient, contactoId: string) {
  const [{ data: c, error }, { canales }] = await Promise.all([
    db.from('contactos').select('bandeja_leida_at, bandeja_archivada, bot_pausado_hasta, bot_pausado_por, ultimo_entrante_at').eq('id', contactoId).maybeSingle(),
    leerCanales(db, contactoId),
  ]);
  if (error) throw new Error(`No se pudo leer el contacto (${error.message})`);
  if (!c) throw new ErrorCrm('no_encontrado', 'Ese contacto ya no existe.');
  return {
    contacto: c as Pick<ContactoConversacion, 'bandeja_leida_at' | 'bandeja_archivada' | 'bot_pausado_hasta' | 'bot_pausado_por' | 'ultimo_entrante_at'>,
    canales,
  };
}
