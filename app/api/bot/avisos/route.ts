import { requireApi, cuerpoJson, errorJson } from '@/lib/crm/panel';
import { ErrorCrm, normalizarEmail, normalizarTelefono } from '@/lib/crm/contactos';
import { guardarAjuste } from '@/lib/ajustes';

export const dynamic = 'force-dynamic';

const MAXIMO = 20;

function lista(valor: unknown, normalizar: (t: string) => string | null, nombre: string): string[] {
  if (!Array.isArray(valor) || valor.length > MAXIMO) throw new ErrorCrm('datos', `Lista de ${nombre} inválida.`);
  const limpios = valor.map((x) => normalizar(String(x ?? '')));
  if (limpios.some((x) => !x)) throw new ErrorCrm('datos', `Hay un ${nombre.replace(/s$/, '')} que no es válido.`);
  return [...new Set(limpios as string[])];
}

// A quién avisar cuando el asistente pasa una conversación al equipo (ajuste avisos_equipo):
// WhatsApp con la plantilla aviso_equipo_asistente y, si está encendido, correo.
export async function PUT(req: Request) {
  const s = await requireApi();
  if ('error' in s) return s.error;
  try {
    const b = await cuerpoJson<Record<string, unknown>>(req);
    const avisos = await guardarAjuste(
      s.db,
      'avisos_equipo',
      {
        whatsapp: lista(b.whatsapp ?? [], (t) => normalizarTelefono(t), 'teléfonos'),
        correos: lista(b.correos ?? [], (t) => normalizarEmail(t), 'correos'),
      },
      s.autor,
    );
    return Response.json({ ok: true, avisos });
  } catch (e) {
    return errorJson(e);
  }
}
