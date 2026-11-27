import { requireApi, errorJson, cuerpoJson } from '@/lib/crm/panel';
import { ErrorCrm } from '@/lib/crm/contactos';
import { guardarAjuste, leerAjuste, type AjustesResenasIa } from '@/lib/ajustes';
import { PISO_AUTO } from '@/lib/resenas/ia';

// La tarjeta "IA de reseñas": el interruptor que pidió el cliente, el modo, el mínimo de
// estrellas para publicar sola, indicaciones extra y la firma (ajuste resenas_ia).

export async function GET() {
  const s = await requireApi();
  if ('error' in s) return s.error;
  return Response.json(await leerAjuste(s.db, 'resenas_ia'));
}

export async function PUT(req: Request) {
  const s = await requireApi();
  if ('error' in s) return s.error;
  try {
    const b = await cuerpoJson<Record<string, unknown>>(req);
    const cambios: Partial<AjustesResenasIa> = {};
    if (typeof b.activa === 'boolean') cambios.activa = b.activa;
    if (b.modo !== undefined) {
      if (b.modo !== 'auto' && b.modo !== 'borrador') throw new ErrorCrm('datos', 'Modo inválido.');
      cambios.modo = b.modo;
    }
    if (b.minimo_estrellas_auto !== undefined) {
      const n = Math.round(Number(b.minimo_estrellas_auto));
      if (!Number.isFinite(n) || n < PISO_AUTO || n > 5) throw new ErrorCrm('datos', `El mínimo para publicar sola va de ${PISO_AUTO} a 5 estrellas.`);
      cambios.minimo_estrellas_auto = n;
    }
    if (typeof b.instrucciones === 'string') cambios.instrucciones = b.instrucciones.trim().slice(0, 2000);
    if (typeof b.firma === 'string') cambios.firma = b.firma.trim().slice(0, 120);
    if (!Object.keys(cambios).length) throw new ErrorCrm('datos', 'No hay nada que guardar.');
    return Response.json(await guardarAjuste(s.db, 'resenas_ia', cambios, s.autor));
  } catch (e) {
    return errorJson(e);
  }
}
