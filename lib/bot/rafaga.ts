// Ráfagas: la gente escribe en varios mensajes seguidos ("Hola" / "quería saber" / "¿tienen
// campo para el 12?"). Si el bot contesta cada uno por separado manda respuestas que se
// pisan y repiten preguntas. Cada mensaje entrante espera unos segundos (bot_config.
// espera_segundos) y solo el ÚLTIMO de la ráfaga hace contestar al bot, con todo lo que
// llegó desde el último mensaje que salió del lodge (del bot o de una persona del equipo).
//
// Todo acá es lógica pura sobre filas de `actividades`: sin base, sin reloj, sin IA.

import { esAutomaticaDeLaApp } from '@/lib/zernio/respuestas-automaticas';

/** Canales por los que el bot conversa (los de Zernio). */
export const CANALES_CHAT = ['whatsapp', 'instagram', 'messenger'] as const;

/** Tipos de actividad que cuentan como mensajes de una conversación para el historial. */
export const TIPOS_CONVERSACION = ['whatsapp', 'instagram', 'messenger', 'sms'] as const;

export interface FilaMensaje {
  id: string;
  tipo: string;
  direccion: 'entrante' | 'saliente' | null;
  contenido: string | null;
  datos: Record<string, unknown> | null;
  autor: string | null;
  ocurrio_at: string;
  created_at?: string | null;
}

/** Hasta dónde mira hacia atrás una ráfaga: mensajes más viejos ya no se juntan. */
export const VENTANA_RAFAGA_MS = 24 * 60 * 60 * 1000;
/** Tope de mensajes juntados en un turno. */
export const MAX_PENDIENTES = 12;

function ms(iso: string | null | undefined): number {
  const t = Date.parse(iso ?? '');
  return Number.isFinite(t) ? t : 0;
}

/** Orden cronológico estable: fecha del mensaje, después fecha de guardado, después id. */
export function ordenCronologico(a: FilaMensaje, b: FilaMensaje): number {
  return ms(a.ocurrio_at) - ms(b.ocurrio_at) || ms(a.created_at) - ms(b.created_at) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}

const PICTO = /\p{Extended_Pictographic}/u;
// Lo que puede acompañar a un emoji sin ser texto: modificadores de tono, selector de
// variación, unión (ZWJ), indicadores regionales (banderas), espacios.
const ADORNO_EMOJI = /[\p{Extended_Pictographic}\u{1F3FB}-\u{1F3FF}\u{FE0F}\u{FE0E}\u{200D}\u{1F1E6}-\u{1F1FF}\u{20E3}\s]/gu;

/** "👍", "😍😍", "🙌🏻🙏🏻": solo emojis. "?" o "ok" no cuentan: eso sí espera respuesta. */
export function esSoloEmoji(texto: string | null | undefined): boolean {
  const t = (texto ?? '').trim();
  if (!t || !PICTO.test(t)) return false;
  return t.replace(ADORNO_EMOJI, '') === '';
}

/** Adjuntos que trae una actividad, en la forma que sea que los guardó la bandeja. */
export interface AdjuntoActividad {
  url: string | null;
  bucket: string | null;
  path: string | null;
  mime: string | null;
  nombre: string | null;
}

function str(v: unknown): string | null {
  return typeof v === 'string' && v.trim() ? v.trim() : null;
}

export function adjuntosDe(datos: Record<string, unknown> | null | undefined): AdjuntoActividad[] {
  const d = datos ?? {};
  const salida: AdjuntoActividad[] = [];
  const listas = [d.adjuntos_privados, d.adjuntos, d.attachments];
  for (const lista of listas) {
    if (!Array.isArray(lista)) continue;
    for (const a of lista as unknown[]) {
      if (typeof a === 'string') {
        salida.push({ url: a, bucket: null, path: null, mime: null, nombre: null });
        continue;
      }
      if (!a || typeof a !== 'object') continue;
      const o = a as Record<string, unknown>;
      salida.push({
        url: str(o.url) ?? str(o.publica) ?? str(o.fileUrl),
        bucket: str(o.bucket),
        path: str(o.path) ?? str(o.ruta),
        mime: str(o.tipo) ?? str(o.mime) ?? str(o.mimeType) ?? str(o.contentType),
        nombre: str(o.nombre) ?? str(o.name) ?? str(o.filename),
      });
    }
  }
  return salida.filter((a) => a.url || a.path);
}

// Avisos que pone WhatsApp en lugar de un mensaje (no los escribió la persona): un mensaje
// que todavía no se descifra, uno borrado, uno de una sola vista. El 11 de noviembre dos
// "This message is currently unavailable." llegaron como mensajes y el bot los contestó.
const AVISOS_WHATSAPP = [
  /^this message is currently unavailable\.?$/i,
  /^waiting for this message\.?( this may take a while\.?)?$/i,
  /^this message was deleted\.?$/i,
  /^you deleted this message\.?$/i,
  /^este mensaje no est[aá] disponible( por ahora| en este momento)?\.?$/i,
  /^se elimin[oó] este mensaje\.?$/i,
  /^esperando (el|este) mensaje\.?( esto puede tomar (un|algo de) tiempo\.?)?$/i,
];

/** ¿Es un aviso de WhatsApp (mensaje no disponible, borrado, esperando) y no algo que escribió la persona? */
export function esAvisoDeWhatsApp(texto: string | null | undefined): boolean {
  const t = (texto ?? '').trim();
  return !!t && AVISOS_WHATSAPP.some((re) => re.test(t));
}

/** Autores que NO son una persona del equipo: el bot, las automatizaciones, el API y la IA de Meta. */
const AUTORES_AUTOMATICOS = new Set(['bot', 'automatizacion', 'sistema', 'meta_ia']);

/** ¿Este mensaje del lodge lo escribió una persona del equipo (panel, app del teléfono, bandeja de Zernio, GHL)? */
export function escritoPorElEquipo(f: Pick<FilaMensaje, 'direccion' | 'autor'> & Partial<Pick<FilaMensaje, 'contenido' | 'datos'>>): boolean {
  if (f.direccion !== 'saliente') return false;
  // El mensaje de ausencia de la app del teléfono sale "desde la app" pero no lo escribió nadie.
  if (esAutomaticaDeLaApp({ direccion: f.direccion, contenido: f.contenido ?? null, datos: f.datos ?? null })) return false;
  const autor = (f.autor ?? '').trim().toLowerCase();
  return !!autor && !AUTORES_AUTOMATICOS.has(autor);
}

/**
 * ¿Una persona del equipo lleva esta conversación? Sí, si alguien del equipo le escribió a
 * esta persona en las últimas `horas`. Entonces el bot no se mete, aunque nadie lo haya
 * pausado a mano y aunque el propio bot haya contestado después.
 *
 * Por qué no alcanza con la pausa (contactos.bot_pausado_hasta): esa la pone un evento en
 * vivo de Zernio. El historial importado de GHL, un envío desde otro lugar o un evento que
 * no llegó la dejan vacía. El 11 de noviembre Lorena coordinaba una llamada con una
 * candidata y el bot viejo se metió dos veces con respuestas sin sentido.
 */
export function equipoAtiende(filas: FilaMensaje[], ahora: number, horas: number): boolean {
  if (!(horas > 0)) return false;
  const limite = ahora - horas * 3600_000;
  return filas.some((f) => escritoPorElEquipo(f) && ms(f.ocurrio_at) >= limite && ms(f.ocurrio_at) <= ahora);
}

/** ¿Es una reacción o un sticker que no pide respuesta? */
export function esReaccion(f: Pick<FilaMensaje, 'contenido' | 'datos'>): boolean {
  const d = f.datos ?? {};
  if (d.sticker || d.reaccion || d.reaction) return !str(f.contenido) || esSoloEmoji(f.contenido);
  return esSoloEmoji(f.contenido);
}

/**
 * Cómo se lee una actividad ya guardada, para el historial o para el turno. null = no hay
 * nada que leer. `textoMedia` (lo que el bot ya sacó de una foto o un audio) gana sobre todo.
 */
export function textoDeActividad(f: Pick<FilaMensaje, 'contenido' | 'datos'>): string | null {
  const d = (f.datos ?? {}) as Record<string, unknown>;
  const cache = str(d.bot_texto);
  if (cache) return cache;
  if (d.sticker === 'like') return '👍';
  if (d.sticker) return str(f.contenido) ?? '[sticker]';
  const reaccion = str(d.reaccion) ?? str(d.reaction);
  if (reaccion && !str(f.contenido)) return reaccion;
  const transcripcion = str(d.transcripcion);
  if (transcripcion) {
    const texto = str(f.contenido);
    const t = `[Nota de voz, transcrita]: ${transcripcion}`;
    return texto && !texto.includes(transcripcion) ? `${texto}\n${t}` : t;
  }
  const texto = str(f.contenido);
  if (texto && !esAvisoDeWhatsApp(texto)) return texto;
  const adjuntos = adjuntosDe(d);
  if (adjuntos.length === 0) return null;
  const mime = adjuntos[0].mime ?? '';
  if (mime.startsWith('image/')) return '[imagen]';
  if (mime.startsWith('audio/')) return '[nota de voz]';
  if (mime.startsWith('video/')) return '[video]';
  return '[archivo adjunto]';
}

export type DecisionRafaga =
  | { responder: true; pendientes: FilaMensaje[] }
  | { responder: false; motivo: 'llego_otro' | 'sin_pendientes' | 'solo_reaccion' };

/**
 * Lo que el bot tiene que contestar en este turno, o por qué no le toca.
 *
 * @param filas Mensajes recientes del contacto (cualquier orden), incluido el que disparó el turno.
 * @param actividadId El mensaje entrante que disparó este turno.
 */
export function decidirRafaga(filas: FilaMensaje[], actividadId: string, ahora: number): DecisionRafaga {
  const ordenadas = [...filas].filter((f) => (CANALES_CHAT as readonly string[]).includes(f.tipo)).sort(ordenCronologico);
  const entrantes = ordenadas.filter((f) => f.direccion === 'entrante' && textoDeActividad(f) !== null);

  // Llegó otro mensaje después de este: ese turno contesta todo junto.
  const ultima = entrantes[entrantes.length - 1];
  if (!ultima || ultima.id !== actividadId) return { responder: false, motivo: 'llego_otro' };

  // Lo que llegó desde el último mensaje que salió del lodge (bot, equipo o automatización).
  // El mensaje de ausencia de la app del teléfono no corta: no contestó nada de lo preguntado.
  let corte = -1;
  for (let i = ordenadas.length - 1; i >= 0; i--) {
    if (ordenadas[i].direccion === 'saliente' && !esAutomaticaDeLaApp(ordenadas[i])) {
      corte = i;
      break;
    }
  }
  const desde = corte >= 0 ? ms(ordenadas[corte].ocurrio_at) : 0;
  const ultimaSaliente = corte >= 0 ? ordenadas[corte] : null;

  const pendientes = entrantes
    .filter((f) => ordenadas.indexOf(f) > corte && ms(f.ocurrio_at) >= desde && ahora - ms(f.ocurrio_at) <= VENTANA_RAFAGA_MS)
    .slice(-MAX_PENDIENTES);
  if (pendientes.length === 0) return { responder: false, motivo: 'sin_pendientes' };

  // Un 👍, un 😍 o un sticker que cierra la conversación no se contesta. Antes el bot
  // respondía "Con gusto" o "¡Que tenga buen día!" a cada uno. Si lo último que salió
  // fue una pregunta, el emoji sí es una respuesta y se contesta.
  if (pendientes.every(esReaccion)) {
    const pregunto = /\?\s*$/.test((ultimaSaliente?.contenido ?? '').trim());
    if (!pregunto) return { responder: false, motivo: 'solo_reaccion' };
  }

  return { responder: true, pendientes };
}

/** Lo que el agente lee como el mensaje del huésped en este turno: uno por línea. */
export function unirPendientes(textos: string[]): string {
  return textos
    .map((t) => t.trim())
    .filter(Boolean)
    .join('\n');
}
