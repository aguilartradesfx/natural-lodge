import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { enviarPlantillaWhatsApp as enviarPorZernio } from '@/lib/zernio/enviar';

// Mandar una plantilla de WhatsApp aprobada desde una automatización. El envío es del paquete 4
// (lib/zernio/enviar.ts: vuelve a leer la plantilla, exige que esté aprobada y con todos sus
// datos, abre la conversación y registra la actividad). Acá solo se adapta el nombre de campos.

export interface EnvioPlantillaWhatsApp {
  db: SupabaseClient;
  contactoId: string;
  /** Nombre de la plantilla aprobada en Meta. */
  plantilla: string;
  idioma: string;
  /** Valores de {{1}}, {{2}}… ya llenos. */
  parametros: string[];
  autor: string;
  /** Línea de WhatsApp (cuenta de Zernio). Si no viene, la que use el contacto o la primera. */
  cuentaId?: string;
}

export async function enviarPlantillaWhatsApp(e: EnvioPlantillaWhatsApp): Promise<{ actividadId: string }> {
  const r = await enviarPorZernio({
    db: e.db,
    contactoId: e.contactoId,
    nombre: e.plantilla,
    idioma: e.idioma,
    parametros: e.parametros,
    autor: e.autor,
    cuentaId: e.cuentaId,
  });
  return { actividadId: r.actividadId };
}
