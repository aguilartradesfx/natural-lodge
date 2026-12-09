// Variables de las plantillas, con la sintaxis de GHL ({{contact.first_name}}) porque así
// vienen las 10 plantillas importadas. Lógica pura: la usan el motor (al enviar), la vista
// previa de automatizaciones y el editor de plantillas (con datos de ejemplo).
//
//   {{contact.first_name}}            → "Ana"
//   {{ contact.first_name | default: "there" }} → "there" si no hay nombre
//   {{contact.checkin}}               → "January 7, 2027" (campos de la reserva, como en GHL)
//   {{contact.<clave>}}               → contactos.campos[clave] (campos personalizados)
//   #UNSUBSCRIBE#                     → enlace para darse de baja (CASL)
//
// Lo que no tiene dato queda vacío (igual que GHL) y se informa en `faltantes`.

export interface ContactoVariables {
  nombre: string | null;
  apellidos: string | null;
  email: string | null;
  telefono: string | null;
  empresa: string | null;
  pais?: string | null;
  ciudad?: string | null;
  campos?: Record<string, unknown> | null;
}

export interface ReservaVariables {
  id_reserva_principal: string;
  check_in: string | null;
  check_out: string | null;
  tipo_habitacion: string | null;
  adultos: number | null;
  ninos: number | null;
  monto_total?: number | null;
  moneda?: string | null;
}

export interface FuentesVariables {
  contacto?: ContactoVariables | null;
  reserva?: ReservaVariables | null;
  /** Variables sueltas ({{enlace_resena}}, {{location.name}}…). */
  extra?: Record<string, string | number | null | undefined>;
  /** 'en' o 'es': el formato de las fechas. */
  idioma?: string;
  /** Enlace que reemplaza #UNSUBSCRIBE#. */
  enlaceBaja?: string | null;
}

export interface ResultadoRender {
  texto: string;
  /** Variables que aparecen en el texto y no tenían dato. */
  faltantes: string[];
}

const NOMBRE_LODGE = 'Natural Lodge Caño Negro';

/** Las variables que el panel ofrece en la ayuda del editor. */
export const VARIABLES_DISPONIBLES: { variable: string; descripcion: string; ejemplo: string }[] = [
  { variable: '{{contact.first_name}}', descripcion: 'Nombre', ejemplo: 'Ana' },
  { variable: '{{contact.last_name}}', descripcion: 'Apellidos', ejemplo: 'Mora' },
  { variable: '{{contact.name}}', descripcion: 'Nombre completo', ejemplo: 'Ana Mora' },
  { variable: '{{contact.email}}', descripcion: 'Correo', ejemplo: 'ana@ejemplo.com' },
  { variable: '{{contact.phone}}', descripcion: 'Teléfono', ejemplo: '+506 8547 0437' },
  { variable: '{{contact.company_name}}', descripcion: 'Agencia o empresa', ejemplo: 'Maple Travel Co.' },
  { variable: '{{contact.id_de_reserva}}', descripcion: 'Número de reserva (Orbe)', ejemplo: 'HERXCNQ' },
  { variable: '{{contact.checkin}}', descripcion: 'Fecha de llegada', ejemplo: 'January 7, 2027' },
  { variable: '{{contact.checkout}}', descripcion: 'Fecha de salida', ejemplo: 'January 10, 2027' },
  { variable: '{{contact.tipo_de_habitacin}}', descripcion: 'Tipo de habitación', ejemplo: 'Standard Double' },
  { variable: '{{reserva.noches}}', descripcion: 'Noches', ejemplo: '3' },
  { variable: '{{reserva.huespedes}}', descripcion: 'Huéspedes (adultos + niños)', ejemplo: '2' },
  { variable: '{{enlace_resena}}', descripcion: 'Enlace para dejar una reseña en Google', ejemplo: 'https://share.google/…' },
  { variable: '{{location.name}}', descripcion: 'Nombre del lodge', ejemplo: NOMBRE_LODGE },
  { variable: '#UNSUBSCRIBE#', descripcion: 'Enlace para darse de baja (obligatorio en prospección)', ejemplo: 'https://…/baja' },
];

/** Datos de ejemplo para ver una plantilla sin un contacto real. */
export const FUENTES_EJEMPLO: FuentesVariables = {
  contacto: {
    nombre: 'Ana',
    apellidos: 'Mora',
    email: 'ana@ejemplo.com',
    telefono: '+50685470437',
    empresa: 'Maple Travel Co.',
    campos: {},
  },
  reserva: {
    id_reserva_principal: 'HERXCNQ',
    check_in: '2027-01-07T15:00:00-06:00',
    check_out: '2027-01-10T11:00:00-06:00',
    tipo_habitacion: 'Standard Double',
    adultos: 2,
    ninos: 0,
  },
  extra: { enlace_resena: 'https://share.google/y7YgMPDyVm0QUVQyr' },
  enlaceBaja: '#baja-de-ejemplo',
};

export function escaparHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

/** "2027-01-07T15:00:00-06:00" → "January 7, 2027" (en) o "7 de enero de 2027" (es). */
export function fechaLegible(valor: string | null | undefined, idioma = 'en'): string {
  if (!valor) return '';
  const t = new Date(valor);
  if (Number.isNaN(t.getTime())) return String(valor);
  const es = idioma.toLowerCase().startsWith('es');
  return new Intl.DateTimeFormat(es ? 'es-CR' : 'en-US', {
    timeZone: 'America/Costa_Rica',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(t);
}

function texto(v: unknown): string {
  if (v === null || v === undefined) return '';
  if (typeof v === 'string') return v.trim();
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  if (Array.isArray(v)) return v.map(texto).filter(Boolean).join(', ');
  return '';
}

/**
 * "JOE" → "Joe", "maría josé" → "María José", "DE LA CRUZ-O'NEIL" → "De La Cruz-O'Neil".
 * Orbe y las agencias mandan los nombres en mayúsculas; si ya vienen mezclados, se respetan.
 */
export function nombrePropio(s: string): string {
  if (!/\p{L}/u.test(s) || (s !== s.toUpperCase() && s !== s.toLowerCase())) return s;
  return s.toLowerCase().replace(/(^|[\s\-'’])(\p{L})/gu, (_m, antes: string, letra: string) => antes + letra.toUpperCase());
}

// Códigos de habitación de Orbe → nombre (canonegrolodge.com/rooms: Standard y Superior).
const HABITACIONES: Record<string, { en: string; es: string }> = {
  STAN: { en: 'Standard Room', es: 'Habitación Estándar' },
  SUP: { en: 'Superior Room', es: 'Habitación Superior' },
  SUP_DOUBLE: { en: 'Superior Room (two double beds)', es: 'Habitación Superior (dos camas dobles)' },
};

/** Nombre de la habitación para el huésped; un código desconocido queda como viene. */
export function habitacionLegible(codigo: string, idioma = 'en'): string {
  const c = codigo.trim().toUpperCase();
  const h = HABITACIONES[c] ?? (c.startsWith('SUP') ? HABITACIONES.SUP : c.startsWith('STAN') ? HABITACIONES.STAN : null);
  if (!h) return codigo.trim();
  return idioma.toLowerCase().startsWith('es') ? h.es : h.en;
}

function nochesEntre(ci: string | null, co: string | null): string {
  if (!ci || !co) return '';
  const a = Date.parse(ci);
  const b = Date.parse(co);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return '';
  return String(Math.max(0, Math.round((b - a) / 86_400_000)));
}

/** Diccionario variable → valor (sin las llaves). */
export function diccionario(f: FuentesVariables): Record<string, string> {
  const c = f.contacto;
  const r = f.reserva;
  const idioma = f.idioma ?? 'en';
  const d: Record<string, string> = {};

  // Campos personalizados primero: los fijos de abajo los pisan.
  for (const [k, v] of Object.entries(c?.campos ?? {})) d[`contact.${k}`] = texto(v);

  const nombre = nombrePropio(texto(c?.nombre));
  const apellidos = nombrePropio(texto(c?.apellidos));
  const completo = [nombre, apellidos].filter(Boolean).join(' ');
  Object.assign(d, {
    'contact.first_name': nombre,
    'contact.last_name': apellidos,
    'contact.name': completo,
    'contact.full_name': completo,
    'contact.email': texto(c?.email),
    'contact.phone': texto(c?.telefono),
    'contact.company_name': texto(c?.empresa),
    'contact.country': texto(c?.pais),
    'contact.city': texto(c?.ciudad),
    'location.name': NOMBRE_LODGE,
  });

  if (r) {
    const huespedes = (r.adultos ?? 0) + (r.ninos ?? 0);
    const habitacion = habitacionLegible(texto(r.tipo_habitacion), idioma);
    Object.assign(d, {
      // Los nombres de los campos personalizados de GHL, tal como los usan las plantillas.
      'contact.id_de_reserva': texto(r.id_reserva_principal),
      'contact.checkin': fechaLegible(r.check_in, idioma),
      'contact.checkout': fechaLegible(r.check_out, idioma),
      'contact.tipo_de_habitacin': habitacion,
      'contact.tipo_de_habitacion': habitacion,
      'reserva.id': texto(r.id_reserva_principal),
      'reserva.check_in': fechaLegible(r.check_in, idioma),
      'reserva.check_out': fechaLegible(r.check_out, idioma),
      'reserva.habitacion': habitacion,
      'reserva.adultos': r.adultos === null || r.adultos === undefined ? '' : String(r.adultos),
      'reserva.ninos': r.ninos === null || r.ninos === undefined ? '' : String(r.ninos),
      'reserva.huespedes': huespedes ? String(huespedes) : '',
      'reserva.noches': nochesEntre(r.check_in, r.check_out),
    });
  }

  for (const [k, v] of Object.entries(f.extra ?? {})) d[k] = texto(v);
  return d;
}

// {{ variable }} o {{ variable | default: "texto" }} (comillas simples o dobles).
const RE_VARIABLE = /\{\{\s*([a-zA-Z0-9_.]+)\s*(?:\|\s*default\s*:\s*(?:"([^"]*)"|'([^']*)'))?\s*\}\}/g;

/** Las variables que usa un texto (sin repetir, en orden de aparición). */
export function variablesUsadas(t: string): string[] {
  const vistas = new Set<string>();
  for (const m of t.matchAll(RE_VARIABLE)) vistas.add(m[1]);
  return [...vistas];
}

/**
 * Reemplaza las variables. `html: true` escapa los valores (un apellido con "<" no rompe el
 * correo) y reemplaza #UNSUBSCRIBE#.
 */
export function renderizar(t: string, f: FuentesVariables, opciones: { html?: boolean } = {}): ResultadoRender {
  const d = diccionario(f);
  const faltantes = new Set<string>();
  let salida = (t ?? '').replace(RE_VARIABLE, (_m, nombre: string, def1?: string, def2?: string) => {
    const valor = d[nombre] ?? '';
    const defecto = def1 ?? def2;
    if (!valor) {
      if (defecto === undefined) faltantes.add(nombre);
      const v = defecto ?? '';
      return opciones.html ? escaparHtml(v) : v;
    }
    return opciones.html ? escaparHtml(valor) : valor;
  });
  if (opciones.html && salida.includes('#UNSUBSCRIBE#')) {
    if (f.enlaceBaja) salida = salida.split('#UNSUBSCRIBE#').join(escaparHtml(f.enlaceBaja));
    else faltantes.add('#UNSUBSCRIBE#');
  }
  return { texto: salida, faltantes: [...faltantes] };
}

/** ¿La plantilla trae su propio enlace de baja? */
export function tieneEnlaceBaja(html: string): boolean {
  return html.includes('#UNSUBSCRIBE#');
}

/**
 * Pie de baja para correos de prospección cuya plantilla no lo trae (Correo 1 y 2 de GHL:
 * GHL lo agregaba solo). CASL exige identificar al remitente y un modo simple de darse de baja.
 */
export function agregarPieBaja(html: string, enlaceBaja: string): string {
  const pie =
    `<div style="max-width:600px;margin:0 auto;padding:14px 24px 24px;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:1.5;color:#777;">` +
    `Caño Negro Lodge · Caño Negro, Los Chiles, Alajuela, Costa Rica<br>` +
    `You received this message because your agency is listed publicly as a travel advisor. ` +
    `<a href="${escaparHtml(enlaceBaja)}" style="color:#777;">Unsubscribe</a></div>`;
  const i = html.toLowerCase().lastIndexOf('</body>');
  return i >= 0 ? `${html.slice(0, i)}${pie}${html.slice(i)}` : `${html}${pie}`;
}

/** Texto plano de un HTML de correo (para el historial y la parte text/plain). */
export function htmlATexto(html: string): string {
  return (html ?? '')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<head[\s\S]*?<\/head>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|tr|h[1-6]|li|table)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/[ \t]+/g, ' ')
    .replace(/\s*\n\s*/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
