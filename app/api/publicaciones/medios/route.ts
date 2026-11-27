import { randomBytes } from 'node:crypto';
import { cuerpoJson, errorJson, requireApi } from '@/lib/crm/panel';
import { ErrorCrm } from '@/lib/crm/contactos';
import { problemaArchivo, rutaArchivo, tipoMedioDeMime } from '@/lib/redes/payload';

// Fotos y videos de las publicaciones, en el bucket PÚBLICO redes-medios.
//
// POST { nombre, tipo, tamano } → { ruta, token, url, tipo }: una URL firmada de subida
// (createSignedUploadUrl, vale 2 h). El navegador sube el archivo DIRECTO a Supabase Storage
// con ese token, así un video de 200 MB no pasa por esta función (Vercel corta los cuerpos
// de más de 4,5 MB). La dirección pública es la que se manda a Zernio en mediaItems (Zernio
// copia el archivo a su almacenamiento al crear el post y acepta URLs de Supabase).
//
// DELETE { ruta } → borra un archivo subido que ya no se usa (no se borra si alguna
// publicación guardada lo tiene).

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const BUCKET = 'redes-medios';

export async function POST(req: Request) {
  const s = await requireApi();
  if ('error' in s) return s.error;
  try {
    const b = await cuerpoJson<{ nombre?: string; tipo?: string; tamano?: number }>(req);
    const nombre = String(b.nombre ?? 'archivo').slice(0, 200);
    const tipo = String(b.tipo ?? '');
    const tamano = Number(b.tamano ?? 0);
    const problema = problemaArchivo({ tipo, tamano, nombre });
    if (problema) throw new ErrorCrm('datos', problema);
    const ruta = rutaArchivo(nombre, new Date(), randomBytes(6).toString('hex'));
    const { data, error } = await s.db.storage.from(BUCKET).createSignedUploadUrl(ruta);
    if (error || !data) throw new ErrorCrm('conexion', `No se pudo preparar la subida: ${error?.message ?? 'sin respuesta'}`);
    const url = s.db.storage.from(BUCKET).getPublicUrl(ruta).data.publicUrl;
    return Response.json({ ruta, token: data.token, url, tipo: tipoMedioDeMime(tipo) });
  } catch (e) {
    return errorJson(e);
  }
}

export async function DELETE(req: Request) {
  const s = await requireApi();
  if ('error' in s) return s.error;
  try {
    const b = await cuerpoJson<{ ruta?: string }>(req);
    const ruta = String(b.ruta ?? '');
    if (!/^publicaciones\/\d{4}\/\d{2}\/[a-z0-9-]+\.[a-z0-9]{1,5}$/.test(ruta)) throw new ErrorCrm('datos', 'Archivo desconocido.');
    const { count, error: e1 } = await s.db
      .from('redes_publicaciones')
      .select('id', { count: 'exact', head: true })
      // jsonb @> '[{"ruta": …}]': contains() con un arreglo arma un literal de arreglo de Postgres, no JSON.
      .filter('medios', 'cs', JSON.stringify([{ ruta }]));
    if (e1) throw new Error(e1.message || e1.details || e1.code || 'consulta de medios');
    if ((count ?? 0) > 0) return Response.json({ ok: true, enUso: true });
    const { error } = await s.db.storage.from(BUCKET).remove([ruta]);
    if (error) throw new Error(error.message);
    return Response.json({ ok: true });
  } catch (e) {
    return errorJson(e);
  }
}
