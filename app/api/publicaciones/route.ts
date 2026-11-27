import { cuerpoJson, errorJson, requireApi } from '@/lib/crm/panel';
import { ErrorCrm } from '@/lib/crm/contactos';
import { enviarPublicacion, guardarBorrador, leerEntrada } from '@/lib/redes/publicaciones';

// Compositor de Publicaciones.
//   POST { accion: 'borrador' | 'programar' | 'publicar', id?, titulo?, contenido, cuentas, medios,
//          opciones, programadaPara?, dryRun? }
// - borrador: se guarda en redes_publicaciones (no va a Zernio).
// - programar / publicar: POST /v1/posts en Zernio (o PUT si se edita una programada).
// - dryRun: true → devuelve el payload que se mandaría, sin tocar Zernio ni la tabla.

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
// "Publicar ahora" publica durante la llamada (un video puede tardar).
export const maxDuration = 300;

export async function POST(req: Request) {
  const s = await requireApi();
  if ('error' in s) return s.error;
  try {
    const b = await cuerpoJson<Record<string, unknown>>(req);
    const entrada = leerEntrada(b);
    const accion = b.accion;
    if (accion === 'borrador') {
      if (b.dryRun === true) return Response.json({ dryRun: true, entrada });
      const fila = await guardarBorrador(s.db, s.autor, entrada);
      return Response.json({ fila });
    }
    if (accion !== 'programar' && accion !== 'publicar') throw new ErrorCrm('datos', 'Acción desconocida.');
    const r = await enviarPublicacion(s.db, s.autor, entrada, accion, { dryRun: b.dryRun === true });
    return Response.json(r);
  } catch (e) {
    return errorJson(e);
  }
}
