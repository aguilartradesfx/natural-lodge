import { requireApi, errorJson } from '@/lib/crm/panel';
import { ErrorCrm } from '@/lib/crm/contactos';
import { leerAjuste } from '@/lib/ajustes';
import { redactarRespuestaResena } from '@/lib/resenas/ia';
import type { Resena } from '@/lib/resenas/mapeo';

// "Sugerir con IA": Claude redacta la respuesta y queda como borrador para editar. No
// publica nada (funciona aunque la IA de reseñas esté apagada: es a pedido).

export const maxDuration = 60;

type Ctx = { params: Promise<{ id: string }> };

export async function POST(_req: Request, { params }: Ctx) {
  const s = await requireApi();
  if ('error' in s) return s.error;
  try {
    const { id } = await params;
    const { data, error } = await s.db.from('resenas').select('*').eq('id', id).maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) throw new ErrorCrm('no_encontrado', 'La reseña no existe.');
    const resena = data as Resena;
    const ajustes = await leerAjuste(s.db, 'resenas_ia');
    const { respuesta, idioma } = await redactarRespuestaResena(s.db, resena, ajustes);
    if (resena.estado !== 'respondida') {
      const { error: e2 } = await s.db.from('resenas').update({ borrador_ia: respuesta, estado: 'borrador_ia' }).eq('id', id);
      if (e2) throw new Error(e2.message);
    }
    return Response.json({ respuesta, idioma });
  } catch (e) {
    return errorJson(e);
  }
}
