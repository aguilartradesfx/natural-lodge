import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { leerAjuste, type AjustesRevisionDiaria } from '@/lib/ajustes';
import type { Automatizacion } from '@/lib/crm/tipos';
import { listarPlantillasWhatsApp, type ListaWhatsApp } from '@/lib/plantillas/whatsapp';
import {
  bloqueosDe,
  buscarPlantilla,
  configEfectiva,
  definicionDe,
  requisitosDe,
  type Bloqueo,
  type PasoFlujo,
  type PlantillaResumen,
  type Requisito,
} from './catalogo';
import { estadoConexiones, simple, type EstadoConexiones } from './conexiones';
import { configSecuencia } from './secuencia-reglas';

// Lecturas para las pantallas /automatizaciones y /automatizaciones/[clave].

export interface TarjetaAutomatizacion {
  id: string;
  clave: string;
  nombre: string;
  descripcion: string | null;
  categoria: Automatizacion['categoria'];
  disparador: string;
  activa: boolean;
  activaSiempre: boolean;
  gestionadaEn: { ruta: string; etiqueta: string } | null;
  ghlNombre: string | null;
  ejecuciones: number;
  ultimaEjecucionAt: string | null;
  orden: number;
  flujo: PasoFlujo[];
  bloqueos: Bloqueo[];
  requisitos: Requisito[];
  diaria: boolean;
  envia: boolean;
  editable: boolean;
}

async function plantillasResumen(db: SupabaseClient): Promise<PlantillaResumen[]> {
  const { data, error } = await db.from('plantillas').select('id, nombre, asunto, canal').order('nombre');
  if (error) throw new Error(`No se pudieron leer las plantillas (${error.message})`);
  return (data ?? []) as PlantillaResumen[];
}

function tarjeta(a: Automatizacion, conexiones: EstadoConexiones, plantillas: PlantillaResumen[]): TarjetaAutomatizacion {
  const def = definicionDe(a.clave);
  const config = configEfectiva(a.clave, a.config);
  const nombre = (ref: string) => buscarPlantilla(plantillas, ref)?.nombre ?? ref;
  return {
    id: a.id,
    clave: a.clave,
    nombre: a.nombre,
    descripcion: a.descripcion,
    categoria: a.categoria,
    disparador: a.disparador,
    activa: a.activa,
    activaSiempre: config.activa_siempre === true,
    gestionadaEn: def?.gestionadaEn ?? null,
    ghlNombre: a.ghl_nombre,
    ejecuciones: a.ejecuciones,
    ultimaEjecucionAt: a.ultima_ejecucion_at,
    orden: a.orden,
    flujo: def ? def.flujo(config, nombre) : [],
    bloqueos: bloqueosDe(a.clave, config, simple(conexiones), plantillas, a.requiere),
    requisitos: requisitosDe(a.clave, config, a.requiere),
    diaria: !!def?.diaria,
    envia: !!def?.envia,
    editable: !!def?.editor,
  };
}

export async function listarAutomatizaciones(db: SupabaseClient): Promise<{
  automatizaciones: TarjetaAutomatizacion[];
  conexiones: EstadoConexiones;
  revision: AjustesRevisionDiaria;
}> {
  const [{ data, error }, plantillas, conexiones, revision] = await Promise.all([
    db.from('automatizaciones').select('*').order('orden'),
    plantillasResumen(db),
    estadoConexiones(db),
    leerAjuste(db, 'revision_diaria'),
  ]);
  if (error) throw new Error(`No se pudieron leer las automatizaciones (${error.message})`);
  return {
    automatizaciones: ((data ?? []) as Automatizacion[]).map((a) => tarjeta(a, conexiones, plantillas)),
    conexiones,
    revision,
  };
}

export interface EjecucionVista {
  id: string;
  estado: 'ok' | 'omitida' | 'error';
  detalle: string | null;
  created_at: string;
  contacto: { id: string; nombre: string | null; apellidos: string | null; empresa: string | null; email: string | null } | null;
  datos: Record<string, unknown>;
}

export interface InscripcionVista {
  id: string;
  paso: number;
  proximo_at: string | null;
  estado: 'activa' | 'completada' | 'detenida' | 'error';
  motivo: string | null;
  created_at: string;
  contacto: { id: string; nombre: string | null; apellidos: string | null; empresa: string | null; email: string | null } | null;
}

export interface DetalleAutomatizacion {
  tarjeta: TarjetaAutomatizacion;
  config: Record<string, unknown>;
  ejecuciones: EjecucionVista[];
  conteos30: { ok: number; omitida: number; error: number };
  inscripciones: InscripcionVista[] | null;
  conteoInscripciones: Record<string, number> | null;
  etiquetadosSinEntrar: number | null;
  plantillasCorreo: PlantillaResumen[];
  etapas: string[];
  whatsapp: ListaWhatsApp | null;
  conexiones: EstadoConexiones;
}

const CONTACTO = 'contacto:contactos(id, nombre, apellidos, empresa, email)';

export async function detalleAutomatizacion(db: SupabaseClient, clave: string): Promise<DetalleAutomatizacion | null> {
  const { data: fila, error } = await db.from('automatizaciones').select('*').eq('clave', clave).maybeSingle();
  if (error) throw new Error(`No se pudo leer la automatización (${error.message})`);
  if (!fila) return null;
  const a = fila as Automatizacion;
  const def = definicionDe(clave);
  const desde = new Date(Date.now() - 30 * 86_400_000).toISOString();

  const contar = async (estado: string) => {
    const { count, error: e } = await db
      .from('automatizacion_ejecuciones')
      .select('id', { count: 'exact', head: true })
      .eq('automatizacion_id', a.id)
      .eq('estado', estado)
      .gte('created_at', desde);
    if (e) throw new Error(`No se pudo contar el historial (${e.message})`);
    return count ?? 0;
  };

  const usaWhatsApp = def?.editor === 'mensajes' || def?.editor === 'resena';
  const [plantillas, conexiones, ejecRes, ok, omitida, err, etapasRes, whatsapp] = await Promise.all([
    plantillasResumen(db),
    estadoConexiones(db),
    db.from('automatizacion_ejecuciones').select(`id, estado, detalle, created_at, datos, ${CONTACTO}`).eq('automatizacion_id', a.id).order('created_at', { ascending: false }).limit(60),
    contar('ok'),
    contar('omitida'),
    contar('error'),
    db.from('pipeline_etapas').select('nombre, orden').order('orden'),
    usaWhatsApp ? listarPlantillasWhatsApp() : Promise.resolve(null),
  ]);
  if (ejecRes.error) throw new Error(`No se pudo leer el historial (${ejecRes.error.message})`);

  let inscripciones: InscripcionVista[] | null = null;
  let conteoInscripciones: Record<string, number> | null = null;
  let etiquetadosSinEntrar: number | null = null;
  if (clave === 'prospeccion_secuencia') {
    const { data: ins, error: e } = await db
      .from('automatizacion_inscripciones')
      .select(`id, paso, proximo_at, estado, motivo, created_at, ${CONTACTO}`)
      .eq('automatizacion_id', a.id)
      .order('created_at', { ascending: false })
      .limit(300);
    if (e) throw new Error(`No se pudieron leer las inscripciones (${e.message})`);
    inscripciones = (ins ?? []) as unknown as InscripcionVista[];
    conteoInscripciones = {};
    for (const i of inscripciones) conteoInscripciones[i.estado] = (conteoInscripciones[i.estado] ?? 0) + 1;
    const cfg = configSecuencia(configEfectiva(clave, a.config));
    const { count } = await db.from('contactos').select('id', { count: 'exact', head: true }).contains('etiquetas', [cfg.etiqueta]);
    etiquetadosSinEntrar = Math.max(0, (count ?? 0) - inscripciones.length);
  }

  return {
    tarjeta: tarjeta(a, conexiones, plantillas),
    config: configEfectiva(clave, a.config),
    ejecuciones: (ejecRes.data ?? []) as unknown as EjecucionVista[],
    conteos30: { ok, omitida, error: err },
    inscripciones,
    conteoInscripciones,
    etiquetadosSinEntrar,
    plantillasCorreo: plantillas.filter((p) => p.canal === 'correo'),
    etapas: [...new Set(((etapasRes.data ?? []) as { nombre: string }[]).map((e) => e.nombre))],
    whatsapp,
    conexiones,
  };
}
