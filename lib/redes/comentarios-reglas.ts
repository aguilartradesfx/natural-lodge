// "Comenta y recibe": la lógica pura de las reglas de comentarios. Sin base de datos ni red,
// se prueba sola (comentarios-reglas.test.ts) y la usan el webhook (comentarios.ts), la
// sincronización con Zernio (comentarios-zernio.ts), las rutas y el panel.
//
// Una regla: cuando alguien comenta <palabras> en <estas publicaciones> de <estas redes>,
// Zernio manda el DM y la respuesta pública (una automatización de comentarios por cuenta
// y por publicación), y el CRM hace lo suyo (etiquetas, aviso, tarea, oportunidad).
//
// Zernio (docs/zernio/llms-full.txt "Comments to DM" y POST /v1/comment-automations):
//  - dmMessage es obligatorio en Instagram y Facebook; con botones, 640 caracteres máximo.
//  - Botones: hasta 3, título de 20 caracteres máximo.
//  - commentReply + commentReplyVariations (hasta 5) y dmMessageVariations (hasta 5) se rotan.
//  - platformPostId = id de la publicación en la red (en Instagram, el media id; no el número
//    del enlace). postId = id de un post de Zernio todavía no publicado: la automatización se
//    arma sola cuando se publica.
//  - matchMode: contains (dentro de palabras), word, exact (el comentario entero).

export type Coincidencia = 'contiene' | 'exacta';
export type Alcance = 'todas' | 'especificas' | 'proximas';
export type PlataformaRegla = 'instagram' | 'facebook';

export const PLATAFORMAS_REGLA: PlataformaRegla[] = ['instagram', 'facebook'];

export const NOMBRE_PLATAFORMA: Record<PlataformaRegla, string> = { instagram: 'Instagram', facebook: 'Facebook' };

export interface PublicacionRegla {
  platform: PlataformaRegla;
  accountId: string;
  /** Id de la publicación en la red (publicaciones ya publicadas). */
  platformPostId?: string | null;
  /** Id del post de Zernio (publicaciones programadas, "solo las próximas"). */
  postId?: string | null;
  permalink?: string | null;
  preview?: string | null;
  imagen?: string | null;
  fecha?: string | null;
}

export interface AccionesRegla {
  etiquetas: string[];
  avisar_equipo: boolean;
  crear_tarea: boolean;
  tarea_titulo?: string | null;
  pipeline_id?: string | null;
  etapa_id?: string | null;
  /** Variaciones del DM escritas con IA (se guardan en variantes_dm y Zernio las rota). */
  ia_personaliza: boolean;
}

export interface BotonRegla {
  texto: string;
  url: string;
}

/** Una automatización de Zernio creada para la regla. */
export interface ZernioIdRegla {
  clave: string;
  accountId: string;
  platform: PlataformaRegla;
  automationId: string;
  /** Huella del cuerpo mandado: si cambia, hay cambios sin mandar. */
  firma: string;
  activa: boolean;
}

export interface ReglaComentario {
  id: string;
  nombre: string;
  palabras_clave: string[];
  coincidencia: Coincidencia;
  plataformas: PlataformaRegla[];
  alcance: Alcance;
  publicaciones: PublicacionRegla[];
  respuestas_publicas: string[];
  mensaje_privado: string | null;
  variantes_dm: string[];
  boton: BotonRegla | null;
  acciones: AccionesRegla;
  activa: boolean;
  zernio_ids: ZernioIdRegla[];
  disparos: number;
  ultimo_disparo_at: string | null;
  sincronizada_at: string | null;
  sync_error: string | null;
  creada_por: string | null;
  created_at: string;
  updated_at: string;
}

export const ACCIONES_VACIAS: AccionesRegla = {
  etiquetas: [],
  avisar_equipo: false,
  crear_tarea: false,
  tarea_titulo: null,
  pipeline_id: null,
  etapa_id: null,
  ia_personaliza: false,
};

/** Límites de Zernio. */
export const LIMITES = {
  respuestasPublicas: 6, // commentReply + 5 variaciones
  variantesDm: 5,
  tituloBoton: 20,
  dmConBoton: 640,
  dm: 1000,
} as const;

// ── Texto ────────────────────────────────────────────────────────

/** Minúsculas, sin tildes, espacios simples. "  AVISTAMIENTO 🦉 " → "avistamiento 🦉". */
export function normalizarTexto(t: string | null | undefined): string {
  return String(t ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Sin signos, emojis ni espacios en los bordes: "¡Avistamiento! 🐦" → "avistamiento". */
function nucleo(t: string): string {
  return normalizarTexto(t).replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
}

/** Palabras clave limpias y sin repetir (máx. 20, 60 caracteres cada una). */
export function limpiarPalabras(palabras: unknown): string[] {
  const lista = Array.isArray(palabras) ? palabras : typeof palabras === 'string' ? palabras.split(',') : [];
  const vistas = new Set<string>();
  const salida: string[] = [];
  for (const p of lista) {
    const t = String(p ?? '').replace(/\s+/g, ' ').trim().slice(0, 60);
    const k = normalizarTexto(t);
    if (!t || vistas.has(k)) continue;
    vistas.add(k);
    salida.push(t);
    if (salida.length >= 20) break;
  }
  return salida;
}

/**
 * ¿El comentario dispara la regla? Sin palabras, cualquier comentario. "contiene": la
 * palabra aparece en cualquier parte, también dentro de otra ("avistamiento" dispara con
 * "Avistamientos!"), como el matchMode contains de Zernio. "exacta": el comentario entero es
 * la palabra (sin contar mayúsculas, tildes, signos ni emojis en los bordes).
 */
export function coincidePalabras(texto: string | null | undefined, palabras: string[], modo: Coincidencia): boolean {
  const claves = palabras.map(normalizarTexto).filter(Boolean);
  if (!claves.length) return true;
  const t = normalizarTexto(texto);
  if (!t) return false;
  if (modo === 'exacta') {
    const n = nucleo(t);
    return claves.some((k) => nucleo(k) === n);
  }
  return claves.some((k) => t.includes(k));
}

const INTERROGATIVAS = [
  'cuanto',
  'cuantos',
  'cuanta',
  'precio',
  'precios',
  'costo',
  'cuesta',
  'tarifa',
  'donde',
  'como llego',
  'como llegar',
  'disponible',
  'disponibilidad',
  'reservar',
  'reserva',
  'info',
  'informacion',
  'how much',
  'price',
  'prices',
  'cost',
  'rate',
  'where',
  'available',
  'availability',
  'book',
  'booking',
  'is there',
  'do you',
  'can i',
  'can we',
];

/** Parece una pregunta o una consulta (precio, dónde, disponibilidad…). */
export function pareceUnaPregunta(texto: string | null | undefined): boolean {
  const t = normalizarTexto(texto);
  if (!t) return false;
  if (t.includes('?') || t.includes('¿')) return true;
  const palabras = ` ${t.replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ')} `;
  return INTERROGATIVAS.some((w) => palabras.includes(` ${w} `));
}

// ── A qué publicaciones aplica ───────────────────────────────────

export interface ComentarioEntrante {
  plataforma: string;
  platformPostId: string | null;
  /** Id interno de Zernio del post (null si no se publicó por Zernio). */
  postId: string | null;
  texto: string | null;
}

export function esPlataformaRegla(p: unknown): p is PlataformaRegla {
  return p === 'instagram' || p === 'facebook';
}

/** ¿La regla mira esta publicación de esta red? */
export function cubrePublicacion(
  regla: Pick<ReglaComentario, 'plataformas' | 'alcance' | 'publicaciones'>,
  c: Pick<ComentarioEntrante, 'plataforma' | 'platformPostId' | 'postId'>,
): boolean {
  if (!esPlataformaRegla(c.plataforma) || !regla.plataformas.includes(c.plataforma)) return false;
  if (regla.alcance === 'todas') return true;
  const deLaRed = regla.publicaciones.filter((p) => p.platform === c.plataforma);
  if (regla.alcance === 'especificas') {
    return !!c.platformPostId && deLaRed.some((p) => p.platformPostId && p.platformPostId === c.platformPostId);
  }
  // Solo las próximas: el post programado en Zernio (o su id en la red, si ya se guardó).
  return deLaRed.some(
    (p) => (!!c.postId && !!p.postId && p.postId === c.postId) || (!!c.platformPostId && !!p.platformPostId && p.platformPostId === c.platformPostId),
  );
}

/** Las reglas encendidas que coinciden con el comentario (red, publicación y palabras). */
export function reglasQueCoinciden<R extends Pick<ReglaComentario, 'activa' | 'plataformas' | 'alcance' | 'publicaciones' | 'palabras_clave' | 'coincidencia'>>(
  reglas: R[],
  c: ComentarioEntrante,
): R[] {
  return reglas.filter((r) => r.activa && cubrePublicacion(r, c) && coincidePalabras(c.texto, r.palabras_clave, r.coincidencia));
}

// ── Entrada del panel ────────────────────────────────────────────

export type ReglaEntrada = Omit<
  ReglaComentario,
  'id' | 'zernio_ids' | 'disparos' | 'ultimo_disparo_at' | 'sincronizada_at' | 'sync_error' | 'creada_por' | 'created_at' | 'updated_at'
>;

const URL_VALIDA = /^https?:\/\/[^\s/$.?#].[^\s]*$/i;

function texto(v: unknown, max: number): string {
  return String(v ?? '').trim().slice(0, max);
}

function lista(v: unknown, max: number, largo: number): string[] {
  return (Array.isArray(v) ? v : [])
    .map((x) => texto(x, largo))
    .filter(Boolean)
    .slice(0, max);
}

function limpiarPublicaciones(v: unknown): PublicacionRegla[] {
  const vistas = new Set<string>();
  const salida: PublicacionRegla[] = [];
  for (const p of Array.isArray(v) ? v : []) {
    if (!p || typeof p !== 'object') continue;
    const o = p as Record<string, unknown>;
    if (!esPlataformaRegla(o.platform) || !o.accountId) continue;
    const platformPostId = o.platformPostId ? String(o.platformPostId) : null;
    const postId = o.postId ? String(o.postId) : null;
    if (!platformPostId && !postId) continue;
    const k = `${o.platform}:${platformPostId ?? `z:${postId}`}`;
    if (vistas.has(k)) continue;
    vistas.add(k);
    salida.push({
      platform: o.platform,
      accountId: String(o.accountId),
      platformPostId,
      postId,
      permalink: o.permalink ? texto(o.permalink, 500) : null,
      preview: o.preview ? texto(o.preview, 280) : null,
      imagen: o.imagen ? texto(o.imagen, 2000) : null,
      fecha: o.fecha ? texto(o.fecha, 40) : null,
    });
    if (salida.length >= 30) break;
  }
  return salida;
}

/**
 * Valida y limpia lo que manda el editor. Los errores son de forma (nombre vacío, enlace
 * inválido); lo que falta para activarla en Zernio lo dice `problemasParaZernio`.
 */
export function limpiarRegla(cuerpo: unknown): { regla: ReglaEntrada; errores: string[] } {
  const b = (cuerpo && typeof cuerpo === 'object' ? cuerpo : {}) as Record<string, unknown>;
  const errores: string[] = [];
  const nombre = texto(b.nombre, 80);
  if (!nombre) errores.push('Ponele un nombre a la regla.');

  const plataformas = (Array.isArray(b.plataformas) ? b.plataformas : []).filter(esPlataformaRegla);
  const unicas = PLATAFORMAS_REGLA.filter((p) => plataformas.includes(p));
  if (!unicas.length) errores.push('Elegí al menos una red (Instagram o Facebook).');

  const alcance: Alcance = b.alcance === 'especificas' || b.alcance === 'proximas' ? b.alcance : 'todas';
  const coincidencia: Coincidencia = b.coincidencia === 'exacta' ? 'exacta' : 'contiene';

  const botonCrudo = (b.boton && typeof b.boton === 'object' ? b.boton : null) as Record<string, unknown> | null;
  let boton: BotonRegla | null = null;
  if (botonCrudo && (texto(botonCrudo.texto, 40) || texto(botonCrudo.url, 500))) {
    const t = texto(botonCrudo.texto, 40);
    const u = texto(botonCrudo.url, 500);
    if (!t) errores.push('El botón necesita un texto.');
    if (t.length > LIMITES.tituloBoton) errores.push(`El texto del botón puede tener hasta ${LIMITES.tituloBoton} caracteres.`);
    if (!URL_VALIDA.test(u)) errores.push('El enlace del botón tiene que empezar con https://');
    boton = { texto: t, url: u };
  }

  const a = (b.acciones && typeof b.acciones === 'object' ? b.acciones : {}) as Record<string, unknown>;
  const acciones: AccionesRegla = {
    etiquetas: limpiarPalabras(a.etiquetas).map((t) => t.slice(0, 40)),
    avisar_equipo: a.avisar_equipo === true,
    crear_tarea: a.crear_tarea === true,
    tarea_titulo: a.tarea_titulo ? texto(a.tarea_titulo, 120) : null,
    pipeline_id: a.pipeline_id ? String(a.pipeline_id) : null,
    etapa_id: a.etapa_id ? String(a.etapa_id) : null,
    ia_personaliza: a.ia_personaliza === true,
  };
  if (acciones.pipeline_id && !acciones.etapa_id) errores.push('Elegí la etapa del pipeline.');
  if (!acciones.pipeline_id) acciones.etapa_id = null;

  const mensaje = texto(b.mensaje_privado, LIMITES.dm);
  const regla: ReglaEntrada = {
    nombre,
    palabras_clave: limpiarPalabras(b.palabras_clave),
    coincidencia,
    plataformas: unicas,
    alcance,
    publicaciones: alcance === 'todas' ? [] : limpiarPublicaciones(b.publicaciones),
    respuestas_publicas: lista(b.respuestas_publicas, LIMITES.respuestasPublicas, 500),
    mensaje_privado: mensaje || null,
    variantes_dm: lista(b.variantes_dm, LIMITES.variantesDm, LIMITES.dm),
    boton,
    acciones,
    activa: b.activa === true,
  };
  return { regla, errores };
}

// ── Zernio ───────────────────────────────────────────────────────

export interface CuentaRegla {
  platform: PlataformaRegla;
  accountId: string;
  profileId: string;
  usuario: string | null;
}

export interface AutomatizacionDeseada {
  clave: string;
  accountId: string;
  platform: PlataformaRegla;
  /** Cuerpo de POST /v1/comment-automations. */
  cuerpo: Record<string, unknown>;
  firma: string;
}

/** Lo que le falta a la regla para activarla en Zernio (vacío = lista). */
export function problemasParaZernio(regla: ReglaEntrada, cuentas: CuentaRegla[]): string[] {
  const p: string[] = [];
  if (!regla.mensaje_privado?.trim()) p.push('Falta el mensaje privado: Instagram y Facebook lo exigen para responder un comentario.');
  if (regla.boton && regla.mensaje_privado && regla.mensaje_privado.length > LIMITES.dmConBoton) {
    p.push(`Con botón, el mensaje privado puede tener hasta ${LIMITES.dmConBoton} caracteres.`);
  }
  if (regla.boton && regla.boton.texto.length > LIMITES.tituloBoton) p.push(`El texto del botón puede tener hasta ${LIMITES.tituloBoton} caracteres.`);
  for (const red of regla.plataformas) {
    if (!cuentas.some((c) => c.platform === red)) p.push(`${NOMBRE_PLATAFORMA[red]} no está conectado en Zernio.`);
  }
  if (regla.alcance === 'especificas') {
    for (const red of regla.plataformas) {
      if (!regla.publicaciones.some((x) => x.platform === red && x.platformPostId)) {
        p.push(`Elegí al menos una publicación de ${NOMBRE_PLATAFORMA[red]} (o quitá ${NOMBRE_PLATAFORMA[red]} de la regla).`);
      }
    }
  }
  if (regla.alcance === 'proximas' && !regla.publicaciones.some((x) => x.postId && regla.plataformas.includes(x.platform))) {
    p.push('Elegí una publicación programada (solo las próximas).');
  }
  return p;
}

/** FNV-1a de 32 bits en hexadecimal: huella estable de un texto. */
function fnv(t: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < t.length; i++) {
    h ^= t.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

/** JSON con las claves ordenadas: el mismo contenido da siempre la misma huella. */
function jsonOrdenado(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(jsonOrdenado).join(',')}]`;
  if (v && typeof v === 'object') {
    return `{${Object.keys(v as object)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${jsonOrdenado((v as Record<string, unknown>)[k])}`)
      .join(',')}}`;
  }
  return JSON.stringify(v ?? null);
}

export function firmaCuerpo(cuerpo: Record<string, unknown>): string {
  return fnv(jsonOrdenado(cuerpo));
}

/** El cuerpo común de las automatizaciones de una regla (sin cuenta ni publicación). */
export function cuerpoBase(regla: ReglaEntrada): Record<string, unknown> {
  const [respuesta, ...otras] = regla.respuestas_publicas.map((r) => r.trim()).filter(Boolean);
  const variantes = regla.acciones.ia_personaliza ? regla.variantes_dm.map((v) => v.trim()).filter(Boolean).slice(0, LIMITES.variantesDm) : [];
  const cuerpo: Record<string, unknown> = {
    name: regla.nombre,
    trigger: 'comment',
    keywords: regla.palabras_clave,
    matchMode: regla.coincidencia === 'exacta' ? 'exact' : 'contains',
    dmMessage: (regla.mensaje_privado ?? '').trim(),
    buttons: regla.boton ? [{ type: 'url', title: regla.boton.texto.slice(0, LIMITES.tituloBoton), url: regla.boton.url }] : [],
    isActive: true,
  };
  if (variantes.length) cuerpo.dmMessageVariations = variantes;
  if (respuesta) cuerpo.commentReply = respuesta;
  if (otras.length) cuerpo.commentReplyVariations = otras.slice(0, 5);
  return cuerpo;
}

/**
 * Las automatizaciones de Zernio que la regla necesita: una por cuenta si mira todas las
 * publicaciones, una por publicación si son específicas o programadas. Cada una con una
 * clave estable (cuenta + publicación) para comparar con lo que ya existe.
 */
export function automatizacionesDeseadas(regla: ReglaEntrada, cuentas: CuentaRegla[]): AutomatizacionDeseada[] {
  const base = cuerpoBase(regla);
  const salida: AutomatizacionDeseada[] = [];
  const agregar = (clave: string, cuenta: CuentaRegla, extra: Record<string, unknown>) => {
    const cuerpo = { ...base, profileId: cuenta.profileId, accountId: cuenta.accountId, ...extra };
    salida.push({ clave, accountId: cuenta.accountId, platform: cuenta.platform, cuerpo, firma: firmaCuerpo(cuerpo) });
  };
  for (const red of regla.plataformas) {
    const deLaRed = cuentas.filter((c) => c.platform === red);
    for (const cuenta of deLaRed) {
      if (regla.alcance === 'todas') {
        agregar(`${cuenta.accountId}:*`, cuenta, {});
        continue;
      }
      for (const pub of regla.publicaciones) {
        if (pub.platform !== red || pub.accountId !== cuenta.accountId) continue;
        const titulo = pub.preview ? { postTitle: pub.preview.slice(0, 120) } : {};
        if (regla.alcance === 'especificas' && pub.platformPostId) {
          agregar(`${cuenta.accountId}:${pub.platformPostId}`, cuenta, { platformPostId: pub.platformPostId, ...titulo });
        } else if (regla.alcance === 'proximas' && pub.postId) {
          agregar(`${cuenta.accountId}:z:${pub.postId}`, cuenta, { postId: pub.postId, ...titulo });
        }
      }
    }
  }
  return salida;
}

/** PATCH no acepta cuenta ni perfil: se sacan del cuerpo. */
export function cuerpoParaActualizar(cuerpo: Record<string, unknown>): Record<string, unknown> {
  const { profileId: _p, accountId: _a, ...resto } = cuerpo;
  void _p;
  void _a;
  return resto;
}

export interface PlanSincronizacion {
  crear: AutomatizacionDeseada[];
  actualizar: { deseada: AutomatizacionDeseada; existente: ZernioIdRegla }[];
  borrar: ZernioIdRegla[];
  iguales: ZernioIdRegla[];
}

/** Qué crear, cambiar o borrar en Zernio para que quede como la regla. */
export function planSincronizacion(deseadas: AutomatizacionDeseada[], existentes: ZernioIdRegla[]): PlanSincronizacion {
  const porClave = new Map(existentes.map((e) => [e.clave, e]));
  const plan: PlanSincronizacion = { crear: [], actualizar: [], borrar: [], iguales: [] };
  for (const d of deseadas) {
    const e = porClave.get(d.clave);
    if (!e) plan.crear.push(d);
    else if (e.firma !== d.firma || !e.activa) plan.actualizar.push({ deseada: d, existente: e });
    else plan.iguales.push(e);
    porClave.delete(d.clave);
  }
  plan.borrar = [...porClave.values()];
  return plan;
}

export type EstadoZernio = 'sin_activar' | 'activa' | 'cambios' | 'pausada' | 'error';

/**
 * Cómo está la regla en Instagram/Facebook: sin activar (nunca se mandó), activa y al día,
 * con cambios sin mandar, pausada (apagada en Zernio) o con error en la última vez.
 */
export function estadoEnZernio(regla: ReglaEntrada & Pick<ReglaComentario, 'zernio_ids' | 'sync_error'>, cuentas: CuentaRegla[]): EstadoZernio {
  if (!regla.zernio_ids.length) return regla.sync_error ? 'error' : 'sin_activar';
  if (regla.sync_error) return 'error';
  if (regla.zernio_ids.every((z) => !z.activa)) return 'pausada';
  const plan = planSincronizacion(automatizacionesDeseadas(regla, cuentas), regla.zernio_ids);
  return plan.crear.length || plan.actualizar.length || plan.borrar.length ? 'cambios' : 'activa';
}

// ── Resumen para las tarjetas ────────────────────────────────────

/** "Responde en público · Manda DM con botón · Etiqueta bigday_insta · Avisa al equipo". */
export function resumenAcciones(regla: Pick<ReglaComentario, 'respuestas_publicas' | 'mensaje_privado' | 'boton' | 'acciones'>, etapa?: string | null): string[] {
  const r: string[] = [];
  const n = regla.respuestas_publicas.filter((x) => x.trim()).length;
  if (n) r.push(n > 1 ? `Responde en público (${n} variantes)` : 'Responde en público');
  if (regla.mensaje_privado?.trim()) r.push(regla.boton ? 'Manda DM con botón' : 'Manda DM');
  if (regla.acciones.ia_personaliza) r.push('DM con variaciones de IA');
  if (regla.acciones.etiquetas.length) r.push(`Etiqueta ${regla.acciones.etiquetas.join(', ')}`);
  if (regla.acciones.avisar_equipo) r.push('Avisa al equipo');
  if (regla.acciones.crear_tarea) r.push('Crea una tarea');
  if (regla.acciones.pipeline_id) r.push(etapa ? `Pipeline: ${etapa}` : 'Mueve en el pipeline');
  return r;
}

/** "Todas las publicaciones", "2 publicaciones", "Próximas: 1 programada". */
export function resumenAlcance(regla: Pick<ReglaComentario, 'alcance' | 'publicaciones' | 'plataformas'>): string {
  if (regla.alcance === 'todas') return 'Todas las publicaciones';
  const n = regla.publicaciones.filter((p) => regla.plataformas.includes(p.platform)).length;
  if (regla.alcance === 'proximas') return n ? `Próximas: ${n} programada${n === 1 ? '' : 's'}` : 'Próximas: ninguna elegida';
  return n ? `${n} publicaci${n === 1 ? 'ón' : 'ones'}` : 'Ninguna publicación elegida';
}

/** Rellena los campos personales como lo hace Zernio, para la vista previa. */
export function personalizar(t: string, quien: { nombre?: string | null; usuario?: string | null }): string {
  const nombre = quien.nombre?.trim() || quien.usuario?.trim() || '';
  const primero = nombre.split(/\s+/)[0] ?? '';
  // Un valor vacío se lleva el espacio de antes ("Hola {{first_name}}!" → "Hola!").
  const poner = (valor: string) => (m: string) => (valor ? `${m.startsWith(' ') ? ' ' : ''}${valor}` : '');
  return t
    .replace(/ ?\{\{\s*first_name\s*\}\}/g, poner(primero))
    .replace(/ ?\{\{\s*name\s*\}\}/g, poner(nombre))
    .replace(/ ?\{\{\s*username\s*\}\}/g, poner(quien.usuario?.trim() ?? ''))
    .replace(/^\s+/, '');
}
