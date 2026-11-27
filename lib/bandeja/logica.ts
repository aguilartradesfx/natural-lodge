// Lógica pura de la bandeja, compartida por el servidor y las pantallas (sin dependencias de
// servidor): sin leer, ventana de WhatsApp, de qué lado va cada burbuja, quién la escribió,
// separadores por día y qué tipo de archivo es un adjunto. Pruebas: logica.test.ts.

import type { CanalBandeja, FiltroBandeja, MensajeVista } from './tipos';

const TZ = 'America/Costa_Rica';

export const FILTROS: { id: FiltroBandeja; label: string }[] = [
  { id: 'todas', label: 'Todas' },
  { id: 'sin_responder', label: 'Sin responder' },
  { id: 'no_leidas', label: 'No leídas' },
  { id: 'archivadas', label: 'Archivadas' },
];

export const CANALES_FILTRO: CanalBandeja[] = ['whatsapp', 'instagram', 'messenger', 'correo', 'sms'];

export function leerFiltro(v: string | null | undefined): FiltroBandeja {
  return FILTROS.some((f) => f.id === v) ? (v as FiltroBandeja) : 'todas';
}

export function leerCanal(v: string | null | undefined): CanalBandeja | null {
  return CANALES_FILTRO.includes(v as CanalBandeja) ? (v as CanalBandeja) : null;
}

/**
 * Sin leer: la persona escribió después de la última vez que alguien abrió la conversación
 * en el panel. Si nunca se abrió (todo lo importado de GHL), cuenta solo si el último mensaje
 * es suyo: así lo viejo ya respondido no aparece como nuevo.
 */
export function sinLeer(o: { ultimo_entrante_at: string | null; bandeja_leida_at: string | null; ultimaDireccion: 'entrante' | 'saliente' | null }): boolean {
  if (!o.ultimo_entrante_at) return false;
  if (!o.bandeja_leida_at) return o.ultimaDireccion === 'entrante';
  return Date.parse(o.ultimo_entrante_at) > Date.parse(o.bandeja_leida_at);
}

/** WhatsApp solo deja escribir libre dentro de las 24 h siguientes al último mensaje de la persona. */
export const VENTANA_WHATSAPP_MS = 24 * 3600_000;

export function fueraDeVentana(ultimoEntrante: string | null | undefined, ahora = Date.now()): boolean {
  if (!ultimoEntrante) return true;
  return ahora - Date.parse(ultimoEntrante) > VENTANA_WHATSAPP_MS;
}

/** Cuánto le queda a la ventana de 24 h ("quedan 3 h"), o null si ya cerró. */
export function restanteVentana(ultimoEntrante: string | null | undefined, ahora = Date.now()): string | null {
  if (!ultimoEntrante) return null;
  const ms = Date.parse(ultimoEntrante) + VENTANA_WHATSAPP_MS - ahora;
  if (ms <= 0) return null;
  const h = Math.floor(ms / 3600_000);
  return h >= 1 ? `quedan ${h} h` : `quedan ${Math.max(1, Math.round(ms / 60_000))} min`;
}

export function asistentePausado(pausadoHasta: string | null | undefined, ahora = Date.now()): boolean {
  return !!pausadoHasta && Date.parse(pausadoHasta) > ahora;
}

// ── Burbujas ──

/** entrante = la persona; equipo = alguien del lodge; automatico = asistente, automatizaciones, GHL. */
export type Lado = 'entrante' | 'equipo' | 'automatico' | 'comentario';

const AUTORES_AUTOMATICOS = new Set(['bot', 'automatizacion', 'sistema', 'meta_ia']);

export function ladoDe(a: Pick<MensajeVista, 'tipo' | 'direccion' | 'autor'>): Lado {
  if (a.tipo === 'comentario') return 'comentario';
  if (a.direccion !== 'saliente') return 'entrante';
  if (a.autor && AUTORES_AUTOMATICOS.has(a.autor.toLowerCase())) return 'automatico';
  return 'equipo';
}

/**
 * Quién escribió un saliente, para la etiqueta de la burbuja: "Asistente IA", el nombre de la
 * persona del equipo, "Automatización", "GHL"… null en lo que escribió el cliente.
 */
export function etiquetaAutor(
  a: Pick<MensajeVista, 'direccion' | 'autor' | 'enviado_por'>,
  equipo: { nombre: string; email: string | null }[],
): string | null {
  if (a.direccion !== 'saliente') return null;
  const autor = (a.autor ?? '').trim();
  const bajo = autor.toLowerCase();
  if (bajo === 'bot') return 'Asistente IA';
  if (bajo === 'automatizacion') return a.enviado_por === 'app_automatica' ? 'Respuesta automática del teléfono' : 'Automatización';
  if (bajo === 'ghl') return 'GHL';
  if (bajo === 'sistema') return 'Sistema';
  if (bajo === 'meta_ia') return 'IA de Meta';
  if (bajo === 'zernio') return a.enviado_por === 'zernio' ? 'Equipo · bandeja de Zernio' : 'Equipo · desde el teléfono';
  if (!autor) return 'Equipo';
  const persona = equipo.find((e) => e.email && e.email.toLowerCase() === bajo);
  if (persona) return persona.nombre;
  return autor.includes('@') ? autor.split('@')[0] : autor;
}

/** Quién pausó al asistente, en palabras ("Ana", "desde la app de WhatsApp"…). */
export function motivoPausaTexto(por: string | null | undefined, equipo: { nombre: string; email: string | null }[]): string {
  const p = (por ?? '').trim();
  if (!p) return '';
  const red: Record<string, string> = { whatsapp: 'WhatsApp', instagram: 'Instagram', messenger: 'Messenger' };
  if (p.startsWith('app:')) return `le escribieron desde la app de ${red[p.slice(4)] ?? 'la red'}`;
  if (p.startsWith('zernio:')) return 'le escribieron desde la bandeja de Zernio';
  const persona = equipo.find((e) => e.email && e.email.toLowerCase() === p.toLowerCase());
  const nombre = persona?.nombre.split(/\s+/)[0] ?? (p.includes('@') ? p.split('@')[0] : p);
  return `lo pausó ${nombre}`;
}

// ── Días ──

/** "2026-11-11" en Costa Rica. */
export function claveDia(iso: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date(iso));
}

/** Separador del chat: "Hoy", "Ayer", "lun 3 nov", "3 nov 2025". */
export function etiquetaDia(clave: string, ahora = new Date()): string {
  const hoy = claveDia(ahora.toISOString());
  if (clave === hoy) return 'Hoy';
  if (clave === claveDia(new Date(ahora.getTime() - 86_400_000).toISOString())) return 'Ayer';
  const mismoAnio = clave.slice(0, 4) === hoy.slice(0, 4);
  const [y, m, d] = clave.split('-').map(Number);
  return new Intl.DateTimeFormat('es-CR', { timeZone: 'UTC', day: 'numeric', month: 'short', ...(mismoAnio ? { weekday: 'short' } : { year: 'numeric' }) })
    .format(new Date(Date.UTC(y, m - 1, d, 12)))
    .replace(/[.,]/g, '');
}

/** Agrupa mensajes (ya en orden) por día de Costa Rica. */
export function agruparPorDia<T extends { ocurrio_at: string }>(mensajes: T[]): { clave: string; items: T[] }[] {
  const out: { clave: string; items: T[] }[] = [];
  for (const m of mensajes) {
    const k = claveDia(m.ocurrio_at);
    const ultimo = out[out.length - 1];
    if (ultimo && ultimo.clave === k) ultimo.items.push(m);
    else out.push({ clave: k, items: [m] });
  }
  return out;
}

/** Suma lo nuevo a lo que ya está, sin repetidos y del más viejo al más nuevo. */
export function fusionarMensajes(prev: MensajeVista[], nuevos: MensajeVista[]): MensajeVista[] {
  if (!nuevos.length) return prev;
  const porId = new Map(prev.map((a) => [a.id, a]));
  let cambio = false;
  for (const a of nuevos) {
    const viejo = porId.get(a.id);
    if (viejo && mismoContenido(viejo, a)) continue;
    porId.set(a.id, a);
    cambio = true;
  }
  if (!cambio) return prev;
  return [...porId.values()].sort((a, b) => Date.parse(a.ocurrio_at) - Date.parse(b.ocurrio_at) || a.created_at.localeCompare(b.created_at));
}

const sinFirma = (u: string) => u.split('?')[0];

function mismoContenido(a: MensajeVista, b: MensajeVista): boolean {
  return (
    a.contenido === b.contenido &&
    a.transcripcion === b.transcripcion &&
    a.entrega === b.entrega &&
    a.adjuntos.map((x) => sinFirma(x.url)).join('|') === b.adjuntos.map((x) => sinFirma(x.url)).join('|')
  );
}

// ── Archivos ──

export type ClaseArchivo = 'imagen' | 'audio' | 'video' | 'archivo';

function extension(url: string): string {
  try {
    return (/\.([a-z0-9]{2,5})$/i.exec(new URL(url).pathname)?.[1] ?? '').toLowerCase();
  } catch {
    return '';
  }
}

export function claseArchivo(url: string, mime?: string | null): ClaseArchivo {
  const m = (mime ?? '').toLowerCase();
  if (m.startsWith('image/')) return 'imagen';
  if (m.startsWith('audio/')) return 'audio';
  if (m.startsWith('video/')) return 'video';
  if (m && m !== 'application/octet-stream') return 'archivo';
  const ext = extension(url);
  if (['jpg', 'jpeg', 'png', 'webp', 'gif'].includes(ext)) return 'imagen';
  if (['ogg', 'oga', 'opus', 'mp3', 'm4a', 'aac', 'wav', 'amr'].includes(ext)) return 'audio';
  if (['mp4', 'mov', 'webm', '3gp'].includes(ext)) return 'video';
  return 'archivo';
}

/** Solo URLs http(s): nada de `javascript:` en un href que viene de datos importados. */
export function esEnlaceSeguro(s: unknown): s is string {
  return typeof s === 'string' && /^https?:\/\/\S+$/i.test(s.trim());
}

/** Texto de la vista previa en la lista. */
export function vistaPrevia(o: { contenido: string | null; asunto: string | null; adjuntos: number; tipo: CanalBandeja }): string {
  const t = (o.contenido ?? '').replace(/\s+/g, ' ').trim();
  if (o.tipo === 'correo' && o.asunto) return t ? `${o.asunto} — ${t}` : o.asunto;
  if (t) return t;
  if (o.adjuntos) return o.adjuntos > 1 ? `📎 ${o.adjuntos} adjuntos` : '📎 Adjunto';
  return 'Mensaje sin texto';
}

// ── Líneas de WhatsApp ──

/** "+50685470437" → "+506 8547 0437" (sin depender de las piezas del panel). */
export function formatoTel(tel: string | null | undefined): string {
  if (!tel) return '';
  const limpio = tel.startsWith('+') ? tel : `+${tel.replace(/\D/g, '')}`;
  const cr = /^\+506(\d{4})(\d{4})$/.exec(limpio);
  if (cr) return `+506 ${cr[1]} ${cr[2]}`;
  const na = /^\+1(\d{3})(\d{3})(\d{4})$/.exec(limpio);
  if (na) return `+1 ${na[1]} ${na[2]} ${na[3]}`;
  return limpio;
}

/** Nombre de una línea de WhatsApp: su número si se conoce; si no, "Línea 1", "Línea 2". */
export function etiquetaLinea(cuenta: { telefono?: string | null; nombre?: string | null } | null, indice: number): string {
  if (cuenta?.telefono) return formatoTel(cuenta.telefono);
  return `Línea ${indice + 1}`;
}
