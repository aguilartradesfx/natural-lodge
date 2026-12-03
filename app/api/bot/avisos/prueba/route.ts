import { requireApi, cuerpoJson, errorJson } from '@/lib/crm/panel';
import { ErrorCrm, normalizarTelefono } from '@/lib/crm/contactos';
import { leerAjuste } from '@/lib/ajustes';
import { enviarAvisoDePrueba } from '@/lib/bot/acciones';

export const dynamic = 'force-dynamic';

const MOTIVOS: Record<string, string> = {
  sin_whatsapp: 'No hay una línea de WhatsApp conectada en Conexiones.',
  sin_plantilla: 'No se encontró la plantilla del aviso (aviso_equipo_asistente) en la línea del lodge.',
  plantilla_pending: 'Meta todavía está revisando la plantilla del aviso. Probá de nuevo en un rato.',
  plantilla_rejected: 'Meta rechazó la plantilla del aviso.',
  plantilla_paused: 'Meta pausó la plantilla del aviso.',
};

// "Probar" en Sistema → Avisos: un WhatsApp de prueba con la plantilla del aviso. Solo a
// números que ya están en la pantalla (Usuarios o agregados): no es un envío libre.
export async function POST(req: Request) {
  const s = await requireApi();
  if ('error' in s) return s.error;
  try {
    const b = await cuerpoJson<Record<string, unknown>>(req);
    const telefono = normalizarTelefono(String(b.telefono ?? ''));
    if (!telefono) throw new ErrorCrm('datos', 'El teléfono no es válido.');

    const [{ data, error }, avisos] = await Promise.all([s.db.from('equipo').select('nombre, telefono').eq('activo', true), leerAjuste(s.db, 'avisos_equipo')]);
    if (error) throw new Error(error.message);
    const conocidos = [
      ...((data ?? []) as { nombre: string; telefono: string | null }[]).map((p) => ({ nombre: p.nombre, telefono: normalizarTelefono(p.telefono) })),
      ...(avisos.numeros ?? []).map((n) => ({ nombre: n.nombre, telefono: normalizarTelefono(n.telefono) })),
    ];
    const quien = conocidos.find((c) => c.telefono === telefono);
    if (!quien) throw new ErrorCrm('datos', 'Ese número no está en la lista de avisos.');

    const r = await enviarAvisoDePrueba(telefono, quien.nombre);
    if (!r.avisados.length) {
      const motivo = r.omitido ? (MOTIVOS[r.omitido] ?? `No se pudo enviar (${r.omitido}).`) : 'WhatsApp no aceptó el mensaje. Revisá que el número esté bien escrito.';
      return Response.json({ ok: false, error: motivo }, { status: 409 });
    }
    return Response.json({ ok: true, telefono });
  } catch (e) {
    return errorJson(e);
  }
}
