// Armado del cuerpo de POST /v1/posts de Zernio a partir de lo que se escribe en el
// compositor, y las reglas de cada red (largo del texto, cantidad y tipo de fotos y
// videos, opciones). Todo puro: sin red ni base de datos, para probarlo contra los
// ejemplos de la documentación (docs/zernio/llms-full.txt: "Posting API", "Instagram →
// Posts, Stories & Reels", "Facebook → Posts, Stories & Reels", "Media uploads",
// "Schedule a post at a local time").

import { TZ_CR } from './horario';

export const REDES_PUBLICABLES = ['instagram', 'facebook', 'googlebusiness'] as const;
export type RedPublicable = (typeof REDES_PUBLICABLES)[number];

export const NOMBRE_RED: Record<RedPublicable, string> = {
  instagram: 'Instagram',
  facebook: 'Facebook',
  googlebusiness: 'Google Business Profile',
};

/** Largo máximo del texto por red (Zernio: Quick reference de cada plataforma). */
export const LIMITE_TEXTO: Record<RedPublicable, number> = {
  instagram: 2200,
  facebook: 63206,
  googlebusiness: 1500,
};

/** Hasta dónde se lee el texto antes del "más" / "Ver más". */
export const CORTE_VISIBLE: Partial<Record<RedPublicable, number>> = {
  instagram: 125,
  facebook: 480,
};

export const MAX_HASHTAGS_INSTAGRAM = 30;
export const MAX_COLABORADORES_INSTAGRAM = 3;

export type TipoMedio = 'image' | 'video';

export interface Medio {
  url: string;
  tipo: TipoMedio;
  nombre?: string;
  /** Ruta dentro del bucket redes-medios (para poder borrarlo). */
  ruta?: string;
  /** Texto alternativo (Instagram lo usa en fotos del feed y del carrusel). */
  alt?: string;
  tamano?: number;
}

export interface CuentaDestino {
  plataforma: RedPublicable;
  cuentaId: string;
}

export type TipoInstagram = 'feed' | 'reel' | 'story';

export interface OpcionesPublicacion {
  instagram?: {
    tipo?: TipoInstagram;
    /** Usuarios de cuentas profesionales públicas invitados como colaboradores (máx. 3). */
    colaboradores?: string[];
    /** Reels: también en el feed (por defecto sí). */
    compartirEnFeed?: boolean;
  };
  facebook?: {
    primerComentario?: string;
  };
}

export interface DatosPublicacion {
  contenido: string;
  cuentas: CuentaDestino[];
  medios: Medio[];
  opciones: OpcionesPublicacion;
}

export type ModoEnvio = 'programar' | 'publicar';

export interface Problema {
  red: RedPublicable | null;
  nivel: 'error' | 'aviso';
  mensaje: string;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Obj = Record<string, any>;

/** Caracteres como los ve una persona: un emoji cuenta como uno. */
export function contarCaracteres(texto: string): number {
  return Array.from(texto ?? '').length;
}

export function contarHashtags(texto: string): number {
  return (texto.match(/(^|\s)#[\p{L}\p{N}_]+/gu) ?? []).length;
}

export function tipoInstagram(o: OpcionesPublicacion): TipoInstagram {
  return o.instagram?.tipo ?? 'feed';
}

/** "@usuario, otra_cuenta" → ["usuario", "otra_cuenta"], sin repetidos ni vacíos. */
export function limpiarColaboradores(lista: string[] | undefined): string[] {
  const vistos = new Set<string>();
  for (const c of lista ?? []) {
    const u = c.trim().replace(/^@+/, '').toLowerCase();
    if (u) vistos.add(u);
  }
  return [...vistos];
}

export function redesDe(d: Pick<DatosPublicacion, 'cuentas'>): RedPublicable[] {
  return REDES_PUBLICABLES.filter((r) => d.cuentas.some((c) => c.plataforma === r));
}

/**
 * Lo que impide publicar (nivel "error") y lo que conviene saber (nivel "aviso"), por red.
 * Las mismas reglas corren en el compositor (en vivo) y en el servidor antes de llamar a Zernio.
 */
export function validarPublicacion(d: DatosPublicacion): Problema[] {
  const p: Problema[] = [];
  const err = (red: RedPublicable | null, mensaje: string) => p.push({ red, nivel: 'error', mensaje });
  const aviso = (red: RedPublicable | null, mensaje: string) => p.push({ red, nivel: 'aviso', mensaje });

  const texto = d.contenido ?? '';
  const largo = contarCaracteres(texto);
  const fotos = d.medios.filter((m) => m.tipo === 'image').length;
  const videos = d.medios.filter((m) => m.tipo === 'video').length;
  const redes = redesDe(d);

  if (!d.cuentas.length) err(null, 'Elegí al menos una red donde publicar.');
  const repetidas = redes.filter((r) => d.cuentas.filter((c) => c.plataforma === r).length > 1);
  for (const r of repetidas) err(r, `Elegí una sola cuenta de ${NOMBRE_RED[r]}.`);
  if (!texto.trim() && !d.medios.length) err(null, 'Escribí el texto o agregá una foto o un video.');

  for (const r of redes) {
    if (largo > LIMITE_TEXTO[r]) {
      err(r, `El texto tiene ${largo.toLocaleString('es-CR')} caracteres y ${NOMBRE_RED[r]} acepta hasta ${LIMITE_TEXTO[r].toLocaleString('es-CR')}.`);
    }
  }

  if (redes.includes('instagram')) {
    const tipo = tipoInstagram(d.opciones);
    const colab = limpiarColaboradores(d.opciones.instagram?.colaboradores);
    if (!d.medios.length) err('instagram', 'Instagram necesita al menos una foto o un video.');
    if (tipo === 'feed') {
      if (d.medios.length > 20) err('instagram', 'Un carrusel de Instagram lleva hasta 20 fotos o videos.');
      if (d.medios.length === 1 && videos === 1) aviso('instagram', 'Un solo video en Instagram sale como Reel.');
    }
    if (tipo === 'reel') {
      if (videos !== 1 || fotos > 0) err('instagram', 'Un Reel lleva un solo video vertical (9:16), sin fotos.');
    }
    if (tipo === 'story') {
      if (d.medios.length > 1) aviso('instagram', 'La historia usa solo la primera foto o video.');
      if (texto.trim()) aviso('instagram', 'Las historias no muestran el texto.');
      if (colab.length) aviso('instagram', 'Las historias no llevan colaboradores: no se van a invitar.');
    }
    if (colab.length > MAX_COLABORADORES_INSTAGRAM) err('instagram', `Instagram permite hasta ${MAX_COLABORADORES_INSTAGRAM} colaboradores.`);
    const hashtags = contarHashtags(texto);
    if (hashtags > MAX_HASHTAGS_INSTAGRAM) err('instagram', `Instagram acepta hasta ${MAX_HASHTAGS_INSTAGRAM} hashtags (hay ${hashtags}).`);
    const corte = CORTE_VISIBLE.instagram!;
    if (tipo !== 'story' && largo > corte) aviso('instagram', `Se leen los primeros ${corte} caracteres antes del "más": que el comienzo enganche.`);
  }

  if (redes.includes('facebook')) {
    if (fotos > 0 && videos > 0) err('facebook', 'Facebook no mezcla fotos y videos en una misma publicación.');
    if (videos > 1) err('facebook', 'Facebook acepta un solo video por publicación.');
    if (fotos > 10) err('facebook', 'Facebook acepta hasta 10 fotos por publicación.');
    const pc = d.opciones.facebook?.primerComentario ?? '';
    if (contarCaracteres(pc) > 8000) err('facebook', 'El primer comentario es demasiado largo (máx. 8.000 caracteres).');
  }

  if (redes.includes('googlebusiness')) {
    if (videos > 0) err('googlebusiness', 'Google Business Profile no acepta videos.');
    if (fotos > 1) aviso('googlebusiness', 'Google Business Profile usa solo la primera foto.');
    if (!texto.trim()) err('googlebusiness', 'Google Business Profile necesita texto.');
  }

  return p;
}

export function hayErrores(p: Problema[]): boolean {
  return p.some((x) => x.nivel === 'error');
}

function itemMedio(m: Medio): Obj {
  const it: Obj = { type: m.tipo, url: m.url };
  if (m.tipo === 'image' && m.alt?.trim()) it.altText = m.alt.trim().slice(0, 1000);
  return it;
}

/** La entrada de `platforms[]` para una cuenta, con sus opciones propias. */
function entradaPlataforma(c: CuentaDestino, d: DatosPublicacion): Obj {
  const e: Obj = { platform: c.plataforma, accountId: c.cuentaId };
  const psd: Obj = {};
  if (c.plataforma === 'instagram') {
    const tipo = tipoInstagram(d.opciones);
    const colab = limpiarColaboradores(d.opciones.instagram?.colaboradores);
    if (tipo === 'story') {
      psd.contentType = 'story';
      // Una historia publica un solo medio: se le manda el primero como customMedia.
      if (d.medios.length > 1) e.customMedia = [itemMedio(d.medios[0])];
    } else {
      if (colab.length) psd.collaborators = colab.slice(0, MAX_COLABORADORES_INSTAGRAM);
      if (tipo === 'reel' && d.opciones.instagram?.compartirEnFeed === false) psd.shareToFeed = false;
    }
  }
  if (c.plataforma === 'facebook') {
    const pc = d.opciones.facebook?.primerComentario?.trim();
    if (pc) psd.firstComment = pc;
  }
  if (c.plataforma === 'googlebusiness') {
    const primera = d.medios.find((m) => m.tipo === 'image');
    if (d.medios.length > 1 && primera) e.customMedia = [itemMedio(primera)];
  }
  if (Object.keys(psd).length) e.platformSpecificData = psd;
  return e;
}

/** Contenido, medios y cuentas: lo común a crear y a editar. */
function cuerpoBase(d: DatosPublicacion): Obj {
  const cuerpo: Obj = {
    content: d.contenido ?? '',
    platforms: d.cuentas.map((c) => entradaPlataforma(c, d)),
  };
  if (d.medios.length) cuerpo.mediaItems = d.medios.map(itemMedio);
  return cuerpo;
}

/**
 * Cuerpo de POST /v1/posts.
 *  - programar: `scheduledFor` en UTC ("…Z", así Zernio ignora `timezone`) + `timezone`
 *    America/Costa_Rica para que el calendario de Zernio muestre la hora local.
 *  - publicar: `publishNow: true`.
 * `metadata.publicacionId` vuelve en cada webhook post.* → se ubica la fila sin buscar.
 */
export function construirPayloadPost(
  d: DatosPublicacion,
  opts: { modo: ModoEnvio; programadaPara?: string | null; publicacionId?: string | null },
): Obj {
  const cuerpo = cuerpoBase(d);
  if (opts.modo === 'programar') {
    if (!opts.programadaPara) throw new Error('Falta la fecha de publicación.');
    cuerpo.scheduledFor = new Date(opts.programadaPara).toISOString();
    cuerpo.timezone = TZ_CR;
  } else {
    cuerpo.publishNow = true;
  }
  if (opts.publicacionId) cuerpo.metadata = { publicacionId: opts.publicacionId };
  return cuerpo;
}

/**
 * Cuerpo de PUT /v1/posts/{id} para editar una publicación programada: se manda todo
 * (texto, medios y `platforms`, porque cada namespace enviado reemplaza al guardado).
 */
export function construirPayloadEdicion(d: DatosPublicacion, programadaPara: string): Obj {
  return { ...cuerpoBase(d), scheduledFor: new Date(programadaPara).toISOString(), timezone: TZ_CR };
}

/** Cuerpo de PUT /v1/posts/{id} para mover una publicación programada (arrastrar en el calendario). */
export function payloadReprogramar(programadaPara: string): Obj {
  return { scheduledFor: new Date(programadaPara).toISOString(), timezone: TZ_CR };
}

// ── Archivos que se suben desde el compositor ──

export const TIPOS_IMAGEN = ['image/jpeg', 'image/png', 'image/webp'] as const;
export const TIPOS_VIDEO = ['video/mp4', 'video/quicktime'] as const;
export const MAX_IMAGEN_BYTES = 15 * 1024 * 1024;
export const MAX_VIDEO_BYTES = 300 * 1024 * 1024;

export function tipoMedioDeMime(mime: string): TipoMedio | null {
  if ((TIPOS_IMAGEN as readonly string[]).includes(mime)) return 'image';
  if ((TIPOS_VIDEO as readonly string[]).includes(mime)) return 'video';
  return null;
}

/** Por qué no se puede subir un archivo (o null). */
export function problemaArchivo(a: { tipo: string; tamano: number; nombre?: string }): string | null {
  const t = tipoMedioDeMime(a.tipo);
  const n = a.nombre ? `"${a.nombre}"` : 'El archivo';
  if (!t) return `${n} no es una foto JPG, PNG o WebP ni un video MP4 o MOV.`;
  if (a.tamano <= 0) return `${n} está vacío.`;
  if (t === 'image' && a.tamano > MAX_IMAGEN_BYTES) return `${n} pesa más de 15 MB. Achicalo antes de subirlo.`;
  if (t === 'video' && a.tamano > MAX_VIDEO_BYTES) return `${n} pesa más de 300 MB (el máximo de Instagram para Reels).`;
  return null;
}

/** Nombre seguro para guardar en el bucket: "publicaciones/2026/11/<aleatorio>-foto-del-rio.jpg". */
export function rutaArchivo(nombre: string, ahora: Date, aleatorio: string): string {
  const punto = nombre.lastIndexOf('.');
  const ext = (punto > 0 ? nombre.slice(punto + 1) : '').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 5) || 'bin';
  const base = (punto > 0 ? nombre.slice(0, punto) : nombre)
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40) || 'archivo';
  const y = ahora.getUTCFullYear();
  const m = String(ahora.getUTCMonth() + 1).padStart(2, '0');
  return `publicaciones/${y}/${m}/${aleatorio}-${base}.${ext}`;
}
