import { createAdminClient } from '@/lib/supabase/admin';
import { correrRevisionDiaria } from '@/lib/automatizaciones/diario';
import { logWorkflowError } from '@/lib/error-log';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 300;

const WORKFLOW = 'revision_diaria';

// Revisión diaria, 9 a. m. de Costa Rica (vercel.json: "0 15 * * *"). Antes era el Flujo 2:
// calculaba las etiquetas de las reservas y disparaba los webhooks entrantes de GHL. Ahora
// todo es propio (lib/automatizaciones/diario.ts): etapas de las reservas y sus mensajes,
// la secuencia de prospección, pedir reseña y lead sin respuesta. Cada automatización solo
// envía si está encendida en /automatizaciones y su canal está conectado.
// Se mantiene la ruta para no tocar el cron de Vercel (Hobby: solo crons diarios).

export async function GET(req: Request) {
  // Vercel envía Authorization: Bearer $CRON_SECRET.
  const cronSecret = process.env.CRON_SECRET;
  if (cronSecret) {
    const auth = req.headers.get('authorization') || '';
    if (auth !== `Bearer ${cronSecret}`) {
      return Response.json({ error: 'No autorizado' }, { status: 401 });
    }
  }

  try {
    const r = await correrRevisionDiaria(createAdminClient());
    if (r.errores.length) {
      await logWorkflowError({ workflow: WORKFLOW, error: new Error(r.errores.join(' | ')), context: { hoy: r.hoy } });
    }
    return Response.json({
      ok: true,
      hoy: r.hoy,
      // Mismos nombres que antes para quien mire los logs del cron.
      procesadas: r.reservas?.revisadas ?? 0,
      actualizadas: r.reservas?.cambiadas ?? 0,
      reservas: r.reservas,
      secuencia: r.secuencia,
      resenas: r.resenas,
      sinRespuesta: r.sinRespuesta,
      errores: r.errores,
    });
  } catch (err) {
    await logWorkflowError({ workflow: WORKFLOW, error: err });
    return Response.json({ error: 'Error en la revisión diaria' }, { status: 500 });
  }
}
