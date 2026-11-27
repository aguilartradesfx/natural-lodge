import 'server-only';
import { createHmac, timingSafeEqual } from 'node:crypto';

// Cliente base de Zernio (https://docs.zernio.com): un API para publicar en redes,
// la bandeja de WhatsApp / Instagram / Messenger, comentarios, reseñas de Google
// Business Profile y Facebook, automatizaciones de comentarios y analíticas.
//
// Documentación completa para consultar: docs/zernio/llms-full.txt (copia local).
// Base: https://zernio.com/api/v1 · Auth: Bearer ZERNIO_API_KEY.

export const ZERNIO_BASE = 'https://zernio.com/api/v1';

export type PlataformaZernio =
  | 'instagram'
  | 'facebook'
  | 'whatsapp'
  | 'googlebusiness'
  | 'tiktok'
  | 'youtube'
  | 'linkedin'
  | 'twitter'
  | 'threads'
  | 'pinterest';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Obj = Record<string, any>;

export function zernioConfigurado(): boolean {
  return !!process.env.ZERNIO_API_KEY;
}

export class ErrorZernio extends Error {
  constructor(
    mensaje: string,
    public estado: number,
    public cuerpo: unknown,
  ) {
    super(mensaje);
    this.name = 'ErrorZernio';
  }
}

/** Llama al API de Zernio. Lanza ErrorZernio con el mensaje del API si no es 2xx. */
export async function zernio<T = Obj>(ruta: string, init: RequestInit = {}): Promise<T> {
  const key = process.env.ZERNIO_API_KEY;
  if (!key) throw new ErrorZernio('Falta ZERNIO_API_KEY', 0, null);
  const r = await fetch(`${ZERNIO_BASE}${ruta}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${key}`,
      ...(init.body && !(init.body instanceof FormData) ? { 'Content-Type': 'application/json' } : {}),
      ...(init.headers ?? {}),
    },
    cache: 'no-store',
  });
  const texto = await r.text();
  let json: unknown = null;
  try {
    json = texto ? JSON.parse(texto) : null;
  } catch {
    /* respuesta no JSON */
  }
  if (!r.ok) {
    const j = json as { error?: string | { message?: string }; message?: string } | null;
    const msg =
      (typeof j?.error === 'string' ? j.error : j?.error?.message) ?? j?.message ?? texto.slice(0, 300) ?? r.statusText;
    throw new ErrorZernio(`Zernio ${r.status}: ${msg}`, r.status, json);
  }
  return json as T;
}

export interface CuentaZernio {
  id: string;
  plataforma: string;
  usuario: string | null;
  nombre: string | null;
  foto: string | null;
  url: string | null;
  activa: boolean;
  seguidores: number | null;
  necesitaReconexion: boolean;
  /** WhatsApp: número de la línea. */
  telefono: string | null;
  crudo: Obj;
}

let cacheCuentas: { at: number; cuentas: CuentaZernio[] } | null = null;

/** Cuentas conectadas en Zernio (caché de 5 minutos por instancia). */
export async function cuentasZernio(opts: { fresco?: boolean } = {}): Promise<CuentaZernio[]> {
  if (!opts.fresco && cacheCuentas && Date.now() - cacheCuentas.at < 5 * 60_000) return cacheCuentas.cuentas;
  const r = await zernio<Obj>('/accounts');
  const lista: Obj[] = r?.accounts ?? r?.data ?? [];
  const cuentas = lista.map(
    (a): CuentaZernio => ({
      id: String(a._id ?? a.id ?? ''),
      plataforma: String(a.platform ?? '').toLowerCase(),
      usuario: a.username ?? null,
      nombre: a.displayName ?? a.name ?? null,
      foto: a.profilePicture ?? null,
      url: a.profileUrl ?? null,
      activa: a.isActive !== false && a.enabled !== false,
      seguidores: typeof a.followersCount === 'number' ? a.followersCount : null,
      necesitaReconexion: a.needsReconnection === true,
      telefono: a.metadata?.phoneNumber ?? a.metadata?.displayPhoneNumber ?? a.phoneNumber ?? null,
      crudo: a,
    }),
  );
  cacheCuentas = { at: Date.now(), cuentas };
  return cuentas;
}

/** Las cuentas activas de una plataforma (WhatsApp puede tener dos líneas). */
export async function cuentasDe(plataforma: PlataformaZernio): Promise<CuentaZernio[]> {
  return (await cuentasZernio()).filter((c) => c.plataforma === plataforma && c.activa);
}

/** HMAC-SHA256 en hexadecimal del cuerpo crudo (cabecera X-Zernio-Signature). */
export function firmaZernioValida(cuerpo: string, firma: string | null | undefined, secreto: string): boolean {
  if (!firma) return false;
  const esperada = createHmac('sha256', secreto).update(cuerpo).digest('hex');
  const a = Buffer.from(esperada);
  const b = Buffer.from(firma.trim().toLowerCase().replace(/^sha256=/, ''));
  return a.length === b.length && timingSafeEqual(a, b);
}
