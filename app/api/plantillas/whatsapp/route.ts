import { cuerpoJson, errorJson, requireApi } from '@/lib/crm/panel';
import { ErrorCrm } from '@/lib/crm/contactos';
import { crearPlantillaWhatsApp, listarPlantillasWhatsApp } from '@/lib/plantillas/whatsapp';
import type { BorradorWhatsApp } from '@/lib/plantillas/reglas';

export const dynamic = 'force-dynamic';

// GET  /api/plantillas/whatsapp → plantillas de Meta de cada línea conectada (lectura en vivo).
// POST /api/plantillas/whatsapp → manda una plantilla nueva a revisión de Meta. Solo la llama el
// botón "Enviar a revisión de Meta" del panel.

export async function GET() {
  const s = await requireApi();
  if ('error' in s) return s.error;
  try {
    return Response.json(await listarPlantillasWhatsApp());
  } catch (e) {
    return errorJson(e);
  }
}

export async function POST(req: Request) {
  const s = await requireApi();
  if ('error' in s) return s.error;
  try {
    const b = await cuerpoJson<Partial<BorradorWhatsApp> & { cuentaId?: string }>(req);
    if (!b.cuentaId) throw new ErrorCrm('datos', 'Elegí la línea de WhatsApp.');
    const borrador: BorradorWhatsApp = {
      nombre: String(b.nombre ?? ''),
      categoria: b.categoria === 'UTILITY' ? 'UTILITY' : 'MARKETING',
      idioma: b.idioma === 'en' ? 'en' : 'es',
      encabezado: String(b.encabezado ?? ''),
      cuerpo: String(b.cuerpo ?? ''),
      ejemplos: Array.isArray(b.ejemplos) ? b.ejemplos.map((x) => String(x ?? '')) : [],
      pie: String(b.pie ?? ''),
    };
    return Response.json({ plantilla: await crearPlantillaWhatsApp(b.cuentaId, borrador) }, { status: 201 });
  } catch (e) {
    return errorJson(e);
  }
}
