// Ingreso al panel desde el teléfono (2026-12-03): Jessica no podía entrar con una clave que
// sí funcionaba. Lo típico al copiarla de un WhatsApp o escribirla en el celular: un espacio al
// final, o el autocorrector cambiando un guion por uno largo. Si la clave falla y tiene algo
// de eso, el login reintenta una vez con la versión corregida. Las mayúsculas no se tocan.

const GUIONES_LARGOS = /[‐-―−]/g;

/** La clave sin espacios en los bordes y con guiones comunes; null si no había nada que corregir. */
export function claveCorregida(clave: string): string | null {
  const limpia = clave.trim().replace(GUIONES_LARGOS, '-');
  return limpia && limpia !== clave ? limpia : null;
}
