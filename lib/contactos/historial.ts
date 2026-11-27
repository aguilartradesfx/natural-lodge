// Historial de la ficha: qué tipos entran en cada filtro, quién escribió cada cosa y
// los adjuntos de un mensaje. Lógica pura (vitest), la usan el servidor y el panel.

import type { Actividad, Equipo, TipoActividad } from '@/lib/crm/tipos';

export type FiltroHistorial = 'todo' | 'mensajes' | 'notas' | 'sistema';

export const FILTROS_HISTORIAL: { id: FiltroHistorial; label: string }[] = [
  { id: 'todo', label: 'Todo' },
  { id: 'mensajes', label: 'Mensajes' },
  { id: 'notas', label: 'Notas' },
  { id: 'sistema', label: 'Sistema' },
];

/** Lo que se ve como burbuja de conversación (lo que escribió la persona o se le escribió). */
export const TIPOS_BURBUJA: TipoActividad[] = ['whatsapp', 'instagram', 'messenger', 'sms', 'correo', 'comentario', 'resena'];
const TIPOS_NOTA: TipoActividad[] = ['nota', 'llamada'];
const TODOS: TipoActividad[] = [
  'nota',
  'llamada',
  'whatsapp',
  'instagram',
  'messenger',
  'sms',
  'correo',
  'comentario',
  'resena',
  'reserva',
  'cita',
  'formulario',
  'cambio_etapa',
  'tarea',
  'automatizacion',
  'sistema',
];
const TIPOS_SISTEMA = TODOS.filter((t) => !TIPOS_BURBUJA.includes(t) && !TIPOS_NOTA.includes(t));

/** Tipos de actividad de un filtro; null = todos. */
export function tiposDeFiltro(f: FiltroHistorial): TipoActividad[] | null {
  if (f === 'mensajes') return TIPOS_BURBUJA;
  if (f === 'notas') return TIPOS_NOTA;
  if (f === 'sistema') return TIPOS_SISTEMA;
  return null;
}

export function leerFiltroHistorial(v: string | null | undefined): FiltroHistorial {
  return v === 'mensajes' || v === 'notas' || v === 'sistema' ? v : 'todo';
}

export const POR_PAGINA_HISTORIAL = 30;

/**
 * Cursor del historial: la actividad más vieja que ya se trajo. Con fecha e id juntos
 * no se saltan actividades que comparten la misma hora (pasa con lo importado).
 */
export function cursorDe(a: Pick<Actividad, 'id' | 'ocurrio_at'>): string {
  return `${a.ocurrio_at}|${a.id}`;
}

export function leerCursor(v: string | null | undefined): { fecha: string; id: string } | null {
  if (!v) return null;
  const i = v.lastIndexOf('|');
  if (i <= 0) return null;
  const fecha = v.slice(0, i);
  const id = v.slice(i + 1);
  if (Number.isNaN(Date.parse(fecha)) || !/^[0-9a-f-]{36}$/i.test(id)) return null;
  return { fecha, id };
}

/** Filtro `or` de PostgREST para "más viejo que el cursor" (orden ocurrio_at desc, id desc). */
export function filtroAntesDe(c: { fecha: string; id: string }): string {
  // Las comillas dobles protegen el ":" y el "+" de la fecha dentro del filtro.
  return `ocurrio_at.lt."${c.fecha}",and(ocurrio_at.eq."${c.fecha}",id.lt.${c.id})`;
}

export type ClaseAutor = 'bot' | 'equipo' | 'automatizacion' | 'importado' | 'sistema';

/** Quién escribió: 'bot' = Asistente IA, un correo = esa persona del equipo, etc. */
export function autorDe(autor: string | null | undefined, equipo: Pick<Equipo, 'email' | 'nombre'>[]): { texto: string; clase: ClaseAutor } | null {
  if (!autor) return null;
  const a = autor.trim().toLowerCase();
  if (!a) return null;
  if (a === 'bot') return { texto: 'Asistente IA', clase: 'bot' };
  if (a === 'automatizacion' || a === 'automatización') return { texto: 'Automatización', clase: 'automatizacion' };
  if (a === 'ghl') return { texto: 'GHL', clase: 'importado' };
  if (a === 'importador') return { texto: 'Importado', clase: 'importado' };
  if (a === 'sistema' || a === 'zernio') return { texto: 'Sistema', clase: 'sistema' };
  if (a.includes('@')) {
    const p = equipo.find((e) => e.email?.toLowerCase() === a);
    return { texto: p?.nombre ?? autor, clase: 'equipo' };
  }
  return { texto: autor, clase: 'sistema' };
}

/** Solo URLs http(s): nada de `javascript:` en un href que viene de datos importados. */
export function esEnlace(s: unknown): s is string {
  return typeof s === 'string' && /^https?:\/\/\S+$/i.test(s.trim());
}

export type ClaseAdjunto = 'imagen' | 'video' | 'audio' | 'documento' | 'archivo';

/** Los adjuntos de una actividad (GHL los guardó como URLs sueltas en datos.adjuntos). */
export function adjuntosDe(datos: Record<string, unknown> | null | undefined): { url: string; clase: ClaseAdjunto; nombre: string }[] {
  const x = datos?.adjuntos;
  if (!Array.isArray(x)) return [];
  return x
    .map((u) => (typeof u === 'string' ? u : u && typeof u === 'object' && 'url' in u ? (u as { url: unknown }).url : null))
    .filter(esEnlace)
    .map((url) => ({ url: url.trim(), clase: claseAdjunto(url), nombre: nombreAdjunto(url) }));
}

function extension(url: string): string {
  try {
    return (/\.([a-z0-9]{2,5})$/i.exec(new URL(url).pathname)?.[1] ?? '').toLowerCase();
  } catch {
    return '';
  }
}

export function claseAdjunto(url: string): ClaseAdjunto {
  const e = extension(url);
  if (['jpg', 'jpeg', 'png', 'webp', 'gif', 'heic'].includes(e)) return 'imagen';
  if (['mp4', 'mov', 'webm', '3gp'].includes(e)) return 'video';
  if (['ogg', 'oga', 'opus', 'mp3', 'm4a', 'aac', 'wav', 'amr'].includes(e)) return 'audio';
  if (['pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'txt', 'csv'].includes(e)) return 'documento';
  return 'archivo';
}

/** Los adjuntos importados tienen nombre de hash: se dice qué son, no el hash. */
export function nombreAdjunto(url: string): string {
  const clase = claseAdjunto(url);
  const e = extension(url);
  let nombre = '';
  try {
    nombre = decodeURIComponent(new URL(url).pathname.split('/').filter(Boolean).pop() ?? '');
  } catch {
    nombre = '';
  }
  const pareceHash = !nombre || /^[0-9a-f-]{16,}\.[a-z0-9]+$/i.test(nombre);
  if (!pareceHash) return nombre;
  if (clase === 'imagen') return 'Imagen';
  if (clase === 'video') return 'Video';
  if (clase === 'audio') return 'Nota de voz';
  if (e === 'pdf') return 'Documento PDF';
  return e ? `Archivo .${e}` : 'Archivo adjunto';
}
