import { createHmac, timingSafeEqual } from 'node:crypto';

// Firma de los webhooks de Resend (los entrega Svix):
//   contenido firmado = `${svix-id}.${svix-timestamp}.${cuerpo crudo}`
//   firma = base64(HMAC-SHA256(contenido, base64decode(secreto sin "whsec_")))
//   svix-signature = "v1,<firma>" (puede traer varias separadas por espacio al rotar el secreto)
// Se rechaza lo que tenga más de 5 minutos de diferencia (evita reenvíos de eventos viejos).

const TOLERANCIA_S = 5 * 60;

export function firmaResendValida(cuerpo: string, cabeceras: Headers, secreto: string, ahoraS = Math.floor(Date.now() / 1000)): boolean {
  const id = cabeceras.get('svix-id');
  const ts = cabeceras.get('svix-timestamp');
  const firmas = cabeceras.get('svix-signature');
  if (!secreto || !id || !ts || !firmas) return false;
  const segundos = Number(ts);
  if (!Number.isFinite(segundos) || Math.abs(ahoraS - segundos) > TOLERANCIA_S) return false;

  let clave: Buffer;
  try {
    clave = Buffer.from(secreto.replace(/^whsec_/, ''), 'base64');
  } catch {
    return false;
  }
  if (!clave.length) return false;
  const esperada = createHmac('sha256', clave).update(`${id}.${ts}.${cuerpo}`).digest();

  return firmas.split(' ').some((f) => {
    const [version, valor] = f.split(',');
    if (version !== 'v1' || !valor) return false;
    const recibida = Buffer.from(valor, 'base64');
    return recibida.length === esperada.length && timingSafeEqual(recibida, esperada);
  });
}
