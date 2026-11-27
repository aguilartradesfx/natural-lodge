import { requireApi, errorJson, cuerpoJson } from '@/lib/crm/panel';
import { ErrorCrm } from '@/lib/crm/contactos';
import { generarVariaciones } from '@/lib/redes/comentarios-ia';

// Variaciones con IA del DM o de la respuesta pública (no manda nada: las devuelve al editor).

export const maxDuration = 60;

export async function POST(req: Request) {
  const s = await requireApi();
  if ('error' in s) return s.error;
  try {
    const b = await cuerpoJson<Record<string, unknown>>(req);
    const tipo = b.tipo === 'publica' ? 'publica' : 'dm';
    const base = String(b.base ?? '').trim();
    if (!base) throw new ErrorCrm('datos', tipo === 'dm' ? 'Escribí primero el mensaje privado.' : 'Escribí primero una respuesta pública.');
    const cantidad = Math.max(1, Math.min(5, Number(b.cantidad) || 3));
    const palabras = Array.isArray(b.palabras) ? b.palabras.map(String).slice(0, 20) : [];
    return Response.json({ variaciones: await generarVariaciones({ tipo, base: base.slice(0, 1000), palabras, cantidad }) });
  } catch (e) {
    return errorJson(e);
  }
}
