import 'server-only';

// Cliente mínimo de la API de Resend (https://api.resend.com). Lanza con el mensaje de
// Resend cuando la respuesta no es 2xx.

export const RESEND_API = 'https://api.resend.com';

export function resendConfigurado(): boolean {
  return !!process.env.RESEND_API_KEY;
}

export async function resend<T = Record<string, unknown>>(ruta: string, init: RequestInit = {}): Promise<T> {
  const clave = process.env.RESEND_API_KEY;
  if (!clave) throw new Error('Falta RESEND_API_KEY en el servidor.');
  const resp = await fetch(`${RESEND_API}${ruta}`, {
    ...init,
    headers: { Authorization: `Bearer ${clave}`, 'Content-Type': 'application/json', ...(init.headers ?? {}) },
  });
  const j = (await resp.json().catch(() => null)) as Record<string, unknown> | null;
  if (!resp.ok) throw new Error(`Resend ${resp.status}: ${String(j?.message ?? j?.error ?? resp.statusText)}`);
  return j as T;
}
