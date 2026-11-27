import { createAdminClient } from '@/lib/supabase/admin';
import { registrarActividad } from '@/lib/crm/contactos';
import { firmaBajaValida } from '@/lib/correo/baja';
import { detenerInscripcionDe } from '@/lib/automatizaciones/secuencia';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Darse de baja de los correos (CASL). El enlace (#UNSUBSCRIBE# en las plantillas) lleva el id
// del contacto y una firma (lib/correo/baja.ts). GET muestra una página con un botón; POST hace
// la baja. Con dos pasos, los antivirus de correo que abren todos los enlaces no dan de baja a
// nadie por error. Vive bajo /api/webhooks porque esa ruta es pública (proxy.ts).

function pagina(titulo: string, cuerpo: string, estado = 200): Response {
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${titulo}</title><style>
body{margin:0;background:#f4f8ee;font-family:Arial,Helvetica,sans-serif;color:#1e2d14}
main{max-width:460px;margin:12vh auto;padding:32px;background:#fff;border-radius:16px;box-shadow:0 12px 32px -18px rgba(20,28,16,.25)}
h1{font-size:22px;margin:0 0 12px}p{line-height:1.55;color:#4b5a40;margin:0 0 14px}
button{background:#141613;color:#fff;border:0;border-radius:999px;padding:12px 22px;font-size:15px;cursor:pointer}
small{color:#7c8176}</style></head><body><main>${cuerpo}<p><small>Caño Negro Lodge · Caño Negro, Los Chiles, Alajuela, Costa Rica</small></p></main></body></html>`;
  return new Response(html, { status: estado, headers: { 'Content-Type': 'text/html; charset=utf-8' } });
}

function parametros(url: URL, form?: FormData): { c: string; f: string } {
  return {
    c: String(form?.get('c') ?? url.searchParams.get('c') ?? ''),
    f: String(form?.get('f') ?? url.searchParams.get('f') ?? ''),
  };
}

const INVALIDO = () => pagina('Link not valid', '<h1>This link is not valid</h1><p>Reply to the email with "unsubscribe" and we will remove you right away.</p>', 400);

export async function GET(req: Request) {
  const url = new URL(req.url);
  const { c, f } = parametros(url);
  if (!firmaBajaValida(c, f)) return INVALIDO();
  return pagina(
    'Unsubscribe',
    `<h1>Unsubscribe</h1><p>Click the button and we will stop sending you emails from Caño Negro Lodge.</p>
<form method="post"><input type="hidden" name="c" value="${encodeURIComponent(c)}"><input type="hidden" name="f" value="${encodeURIComponent(f)}">
<button type="submit">Unsubscribe me</button></form>`,
  );
}

export async function POST(req: Request) {
  const url = new URL(req.url);
  let form: FormData | undefined;
  try {
    form = await req.formData();
  } catch {
    form = undefined;
  }
  const { c, f } = parametros(url, form);
  const contactoId = decodeURIComponent(c);
  if (!firmaBajaValida(contactoId, decodeURIComponent(f))) return INVALIDO();

  const db = createAdminClient();
  const { data, error } = await db.from('contactos').update({ dnd: true }).eq('id', contactoId).select('id').maybeSingle();
  if (error) {
    console.error('baja: no se pudo marcar no contactar', error);
    return pagina('Something went wrong', '<h1>Something went wrong</h1><p>Please reply to the email with "unsubscribe" and we will remove you.</p>', 500);
  }
  if (data) {
    await detenerInscripcionDe(db, contactoId, 'Se dio de baja con el enlace del correo').catch((e) => console.error('baja: no se pudo detener la secuencia', e));
    await registrarActividad(db, {
      contacto_id: contactoId,
      tipo: 'sistema',
      contenido: 'Se dio de baja de los correos con el enlace: quedó en "no contactar".',
      autor: 'sistema',
    }).catch(() => {});
  }
  return pagina('Unsubscribed', '<h1>You are unsubscribed</h1><p>You will not receive more emails from us. Thank you for your time.</p>');
}
