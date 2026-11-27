// Catálogo de automatizaciones: lo que el código sabe hacer con cada `clave` de la tabla
// `automatizaciones`. Lógica pura (sin servidor): la usa el motor para saber qué necesita y
// el panel para dibujar el flujo (disparador → acciones), los bloqueos y el editor.
//
// La fila de la tabla guarda si está encendida y su config; los valores por defecto de la
// config viven acá, así una clave nueva funciona aunque su fila tenga `config: {}`.

import { SECUENCIA_POR_DEFECTO, configSecuencia } from './secuencia-reglas';

export type Requisito = 'correo' | 'whatsapp' | 'google';

export const NOMBRE_REQUISITO: Record<Requisito, string> = {
  correo: 'correo',
  whatsapp: 'WhatsApp',
  google: 'Google Business',
};

export type CategoriaAutomatizacion = 'reservas' | 'prospeccion' | 'redes' | 'bot' | 'equipo' | 'general';

export const CATEGORIAS: { id: CategoriaAutomatizacion; label: string; descripcion: string }[] = [
  { id: 'reservas', label: 'Reservas', descripcion: 'Del momento en que reservan hasta después de la salida' },
  { id: 'prospeccion', label: 'Prospección', descripcion: 'Correos a agencias nuevas' },
  { id: 'redes', label: 'Redes', descripcion: 'Comentarios en Instagram y Facebook' },
  { id: 'bot', label: 'Asistente IA', descripcion: 'Lo que hace el asistente solo' },
  { id: 'equipo', label: 'Equipo', descripcion: 'Avisos y tareas para el equipo' },
  { id: 'general', label: 'General', descripcion: 'Otras' },
];

export type TipoPaso = 'correo' | 'whatsapp' | 'notificar' | 'etiqueta' | 'oportunidad' | 'tarea' | 'esperar' | 'detener' | 'bot' | 'registro';

export interface PasoFlujo {
  tipo: TipoPaso;
  texto: string;
  /** Línea secundaria (p. ej. el asunto del correo). */
  detalle?: string;
}

export type Editor = 'mensajes' | 'secuencia' | 'cancelada' | 'respuesta' | 'rebotes' | 'resena' | 'sin_respuesta';

export interface PlantillaWhatsAppConfig {
  /** Nombre de la plantilla aprobada en Meta (Zernio). */
  nombre: string;
  idioma: string;
  /** Un valor por cada {{1}}, {{2}}… Puede llevar variables: "{{contact.first_name}}". */
  parametros: string[];
}

export interface DefinicionAutomatizacion {
  /** Valores por defecto de la config (la fila los pisa). */
  defectos: Record<string, unknown>;
  editor: Editor | null;
  /** La maneja otra pantalla del panel: acá solo se muestra y se enlaza. */
  gestionadaEn?: { ruta: string; etiqueta: string };
  /** Corre en la revisión diaria de las 9 a. m. (Vercel Hobby: un cron por día). */
  diaria?: boolean;
  /** Envía algo a personas de afuera (pide confirmación al encenderla). */
  envia: boolean;
  requisitos: (config: Record<string, unknown>) => Requisito[];
  flujo: (config: Record<string, unknown>, nombrePlantilla: (ref: string) => string) => PasoFlujo[];
}

export function plantillaWhatsAppDe(config: Record<string, unknown>): PlantillaWhatsAppConfig | null {
  const p = config.plantilla_whatsapp as Partial<PlantillaWhatsAppConfig> | null | undefined;
  if (!p || typeof p !== 'object' || !String(p.nombre ?? '').trim()) return null;
  return {
    nombre: String(p.nombre).trim(),
    idioma: String(p.idioma ?? 'es').trim() || 'es',
    parametros: Array.isArray(p.parametros) ? p.parametros.map((x) => String(x ?? '')) : [],
  };
}

export function plantillaCorreoDe(config: Record<string, unknown>): string | null {
  const p = config.plantilla_correo;
  return typeof p === 'string' && p.trim() ? p.trim() : null;
}

/** Requisitos de una automatización que manda correo y/o WhatsApp según su config. */
function requisitosMensajes(config: Record<string, unknown>): Requisito[] {
  const r: Requisito[] = [];
  if (plantillaCorreoDe(config)) r.push('correo');
  if (plantillaWhatsAppDe(config)) r.push('whatsapp');
  return r;
}

function pasosMensajes(config: Record<string, unknown>, nombre: (ref: string) => string): PasoFlujo[] {
  const pasos: PasoFlujo[] = [];
  const correo = plantillaCorreoDe(config);
  const wa = plantillaWhatsAppDe(config);
  if (correo) pasos.push({ tipo: 'correo', texto: 'Envía el correo', detalle: `«${nombre(correo)}»` });
  if (wa) pasos.push({ tipo: 'whatsapp', texto: 'Envía la plantilla de WhatsApp', detalle: `«${wa.nombre}»` });
  if (!pasos.length) pasos.push({ tipo: 'registro', texto: 'Sin mensaje elegido', detalle: 'Elegí una plantilla en la configuración' });
  return pasos;
}

function mensajes(plantilla: string, extra: Partial<DefinicionAutomatizacion> = {}): DefinicionAutomatizacion {
  return {
    defectos: { plantilla_correo: plantilla, plantilla_whatsapp: null },
    editor: 'mensajes',
    envia: true,
    requisitos: requisitosMensajes,
    flujo: pasosMensajes,
    ...extra,
  };
}

const sinRequisitos = () => [] as Requisito[];

export const CATALOGO: Record<string, DefinicionAutomatizacion> = {
  bot_responde: {
    defectos: {},
    editor: null,
    envia: true,
    gestionadaEn: { ruta: '/bot', etiqueta: 'Agentes' },
    requisitos: sinRequisitos,
    flujo: () => [
      { tipo: 'bot', texto: 'El asistente contesta', detalle: 'Soporte, ventas o evento, según la conversación' },
      { tipo: 'detener', texto: 'Se pausa si alguien del equipo escribe', detalle: '12 horas con esa persona' },
    ],
  },
  aviso_escalamiento: {
    defectos: {},
    editor: null,
    envia: false,
    gestionadaEn: { ruta: '/bot', etiqueta: 'Agentes' },
    requisitos: sinRequisitos,
    flujo: () => [
      { tipo: 'detener', texto: 'Pausa al asistente con esa persona' },
      { tipo: 'notificar', texto: 'Avisa al equipo', detalle: 'Campana del panel y los avisos configurados' },
    ],
  },
  comentario_instagram: {
    defectos: {},
    editor: null,
    envia: true,
    gestionadaEn: { ruta: '/comentarios', etiqueta: 'Comenta y recibe' },
    requisitos: sinRequisitos,
    flujo: () => [
      { tipo: 'registro', texto: 'Guarda a quien comentó como contacto' },
      { tipo: 'bot', texto: 'Responde según la regla que coincida' },
    ],
  },
  comentario_facebook: {
    defectos: {},
    editor: null,
    envia: true,
    gestionadaEn: { ruta: '/comentarios', etiqueta: 'Comenta y recibe' },
    requisitos: sinRequisitos,
    flujo: () => [
      { tipo: 'registro', texto: 'Guarda a quien comentó como contacto' },
      { tipo: 'bot', texto: 'Responde según la regla que coincida' },
    ],
  },
  reservas_orbe: {
    defectos: { activa_siempre: true },
    editor: null,
    envia: false,
    requisitos: sinRequisitos,
    flujo: () => [
      { tipo: 'registro', texto: 'Crea o completa al huésped en el CRM' },
      { tipo: 'etiqueta', texto: 'Etiqueta la reserva', detalle: '«Confirmada ✅» o «Cancelado ❌»' },
      { tipo: 'registro', texto: 'La anota en su historial' },
      { tipo: 'correo', texto: 'Dispara «Reserva confirmada» o «Reserva cancelada»' },
    ],
  },
  reserva_confirmada: mensajes('1 Welcome'),
  checkin_3_dias: mensajes('2 Planning', { diaria: true }),
  checkin_manana: mensajes('4 Arrival', { diaria: true }),
  checkin_hoy: mensajes('5 Stay', { diaria: true }),
  checkout: mensajes('6 After Stay', { diaria: true }),
  reserva_cancelada: {
    defectos: { notificar_equipo: true, plantilla_correo: null },
    editor: 'cancelada',
    envia: false,
    requisitos: (c) => (plantillaCorreoDe(c) ? ['correo'] : []),
    flujo: (c, nombre) => {
      const pasos: PasoFlujo[] = [{ tipo: 'detener', texto: 'Ya no recibe los recordatorios de esa reserva' }];
      const correo = plantillaCorreoDe(c);
      if (correo) pasos.push({ tipo: 'correo', texto: 'Envía el correo', detalle: `«${nombre(correo)}»` });
      if (c.notificar_equipo !== false) pasos.push({ tipo: 'notificar', texto: 'Avisa al equipo en la campana' });
      return pasos;
    },
  },
  prospeccion_secuencia: {
    defectos: { ...SECUENCIA_POR_DEFECTO },
    editor: 'secuencia',
    envia: true,
    diaria: true,
    requisitos: () => ['correo'],
    flujo: (c, nombre) => {
      const cfg = configSecuencia(c);
      const pasos: PasoFlujo[] = [];
      cfg.pasos.forEach((p, i) => {
        if (p.esperar_dias > 0) pasos.push({ tipo: 'esperar', texto: `Espera ${p.esperar_dias} ${p.esperar_dias === 1 ? 'día' : 'días'}` });
        pasos.push({ tipo: 'correo', texto: `Correo ${i + 1}`, detalle: `«${nombre(p.plantilla)}»` });
      });
      pasos.push({ tipo: 'detener', texto: 'Se detiene sola si responde o rebota' });
      return pasos;
    },
  },
  prospeccion_respuesta: {
    defectos: { etapa: 'Respondió', notificar_equipo: true, quitar_etiqueta: true },
    editor: 'respuesta',
    envia: false,
    requisitos: () => ['correo'],
    flujo: (c) => {
      const pasos: PasoFlujo[] = [{ tipo: 'detener', texto: 'Detiene la secuencia', detalle: 'Siempre, aunque esta esté apagada' }];
      if (c.quitar_etiqueta !== false) pasos.push({ tipo: 'etiqueta', texto: 'Quita la etiqueta «secuencia-prospeccion»' });
      if (c.etapa) pasos.push({ tipo: 'oportunidad', texto: 'Mueve la oportunidad', detalle: `a «${String(c.etapa)}»` });
      if (c.notificar_equipo !== false) pasos.push({ tipo: 'notificar', texto: 'Avisa al equipo en la campana' });
      return pasos;
    },
  },
  prospeccion_rebotes: {
    defectos: { etapa: 'Por actualizar', etiqueta: 'correo-rebotado', notificar_equipo: true },
    editor: 'rebotes',
    envia: false,
    requisitos: () => ['correo'],
    flujo: (c) => {
      const pasos: PasoFlujo[] = [{ tipo: 'detener', texto: 'Detiene la secuencia', detalle: 'Siempre, aunque esta esté apagada' }];
      if (c.etiqueta) pasos.push({ tipo: 'etiqueta', texto: 'Marca el contacto', detalle: `«${String(c.etiqueta)}»` });
      if (c.etapa) pasos.push({ tipo: 'oportunidad', texto: 'Mueve la oportunidad', detalle: `a «${String(c.etapa)}»` });
      if (c.notificar_equipo !== false) pasos.push({ tipo: 'notificar', texto: 'Avisa al equipo en la campana' });
      return pasos;
    },
  },
  captura_preguntas: {
    defectos: {},
    editor: null,
    envia: false,
    gestionadaEn: { ruta: '/revision', etiqueta: 'Revisión' },
    requisitos: sinRequisitos,
    flujo: () => [
      { tipo: 'registro', texto: 'Guarda la pregunta en Revisión' },
      { tipo: 'notificar', texto: 'Queda lista para convertirla en regla' },
    ],
  },
  pedir_resena: {
    defectos: {
      dias_despues_checkout: 3,
      plantilla_correo: 'Pedir reseña',
      plantilla_whatsapp: null,
      enlace_resena: 'https://share.google/y7YgMPDyVm0QUVQyr',
    },
    editor: 'resena',
    envia: true,
    diaria: true,
    requisitos: (c) => [...requisitosMensajes(c), 'google'],
    flujo: (c, nombre) => {
      const dias = Number(c.dias_despues_checkout ?? 3) || 3;
      return [
        { tipo: 'esperar', texto: `Espera ${dias} ${dias === 1 ? 'día' : 'días'} después del check-out` },
        ...pasosMensajes(c, nombre),
      ];
    },
  },
  lead_sin_respuesta: {
    defectos: { horas: 4, hora_inicio: 7, hora_fin: 19, max_dias: 3, canales: ['whatsapp', 'instagram', 'messenger'], prioridad: 'alta' },
    editor: 'sin_respuesta',
    envia: false,
    diaria: true,
    requisitos: sinRequisitos,
    flujo: (c) => [
      { tipo: 'esperar', texto: `Más de ${Number(c.horas ?? 4) || 4} horas hábiles sin contestar`, detalle: `Horario de ${c.hora_inicio ?? 7}:00 a ${c.hora_fin ?? 19}:00` },
      { tipo: 'tarea', texto: 'Crea una tarea para responder', detalle: c.prioridad === 'normal' ? 'Prioridad normal' : 'Prioridad alta' },
      { tipo: 'notificar', texto: 'Avisa al equipo en la campana' },
    ],
  },
};

export function definicionDe(clave: string): DefinicionAutomatizacion | null {
  return CATALOGO[clave] ?? null;
}

/** La config que vale: los defectos del catálogo pisados por lo guardado en la fila. */
export function configEfectiva(clave: string, guardada: Record<string, unknown> | null | undefined): Record<string, unknown> {
  return { ...(definicionDe(clave)?.defectos ?? {}), ...(guardada ?? {}) };
}

/** Lo que necesita conectado. Para claves desconocidas, lo que diga la columna `requiere`. */
export function requisitosDe(clave: string, config: Record<string, unknown>, requiereColumna: string[] = []): Requisito[] {
  const def = definicionDe(clave);
  const lista = def ? def.requisitos(config) : (requiereColumna.filter((r) => r === 'correo' || r === 'whatsapp' || r === 'google') as Requisito[]);
  return [...new Set(lista)];
}

export interface EstadoConexionesSimple {
  correo: boolean;
  whatsapp: boolean;
  google: boolean;
}

export interface Bloqueo {
  tipo: 'conexion' | 'plantilla' | 'config';
  texto: string;
  /** Adónde ir a resolverlo. */
  enlace?: string;
}

export interface PlantillaResumen {
  id: string;
  nombre: string;
  asunto: string | null;
  canal: string;
}

/** Busca una plantilla por id o por nombre (las semillas guardan el nombre). */
export function buscarPlantilla<T extends { id: string; nombre: string }>(plantillas: T[], ref: string | null | undefined): T | null {
  if (!ref) return null;
  return plantillas.find((p) => p.id === ref) ?? plantillas.find((p) => p.nombre === ref) ?? null;
}

/**
 * Lo que impide que corra bien: conexiones que faltan, plantillas que no existen o correos
 * sin asunto (nunca se manda un correo sin asunto). Lógica pura para el panel y el motor.
 */
export function bloqueosDe(
  clave: string,
  config: Record<string, unknown>,
  conexiones: EstadoConexionesSimple,
  plantillas: PlantillaResumen[],
  requiereColumna: string[] = [],
): Bloqueo[] {
  const def = definicionDe(clave);
  if (def?.gestionadaEn) return [];
  const bloqueos: Bloqueo[] = [];
  const faltan = requisitosDe(clave, config, requiereColumna).filter((r) => !conexiones[r]);
  if (faltan.length) {
    bloqueos.push({ tipo: 'conexion', texto: `Falta conectar: ${faltan.map((r) => NOMBRE_REQUISITO[r]).join(', ')}`, enlace: '/conexiones' });
  }
  const correos = plantillas.filter((p) => p.canal === 'correo');
  const revisarCorreo = (ref: string, etiqueta: string) => {
    const p = buscarPlantilla(correos, ref);
    if (!p) bloqueos.push({ tipo: 'plantilla', texto: `${etiqueta}: la plantilla «${ref}» no existe`, enlace: '/plantillas' });
    else if (!p.asunto?.trim()) bloqueos.push({ tipo: 'plantilla', texto: `${etiqueta}: «${p.nombre}» no tiene asunto y no se envía`, enlace: '/plantillas' });
  };
  if (clave === 'prospeccion_secuencia') {
    configSecuencia(config).pasos.forEach((p, i) => revisarCorreo(p.plantilla, `Correo ${i + 1}`));
  } else {
    const correo = plantillaCorreoDe(config);
    if (correo) revisarCorreo(correo, 'Correo');
  }
  if (clave === 'pedir_resena' && !String(config.enlace_resena ?? '').trim()) {
    bloqueos.push({ tipo: 'config', texto: 'Falta el enlace de reseñas de Google' });
  }
  return bloqueos;
}
