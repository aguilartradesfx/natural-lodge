import type { Metadata } from 'next';
import { requirePanel } from '@/lib/crm/panel';
import { leerAjuste } from '@/lib/ajustes';
import { listVersions, type PromptVersion } from '@/lib/prompt-versions';
import { RULE_AGENT_KEYS } from '@/lib/review-constants';
import { calcularEstadisticas, type FilaEstadistica } from '@/lib/bot/estadisticas';
import { cuentasDe, cuentasZernio } from '@/lib/zernio/cliente';
import { listarPlantillasWhatsApp } from '@/lib/zernio/enviar';
import { PLANTILLA_AVISO_EQUIPO } from '@/lib/bot/avisos';
import { PanelBot, type Conexiones, type EstadoBot } from '@/components/bot/PanelBot';
import type { MiembroAviso, PromptAgente } from '@/components/bot/tipos';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Agentes · Asistente IA' };

/** Cuentas de Zernio por canal. Si Zernio no contesta en 4 s, la pantalla igual carga. */
async function conexiones(): Promise<Conexiones> {
  try {
    const cuentas = await Promise.race([cuentasZernio(), new Promise<never>((_, no) => setTimeout(() => no(new Error('tiempo')), 4000))]);
    const activas = cuentas.filter((c) => c.activa);
    return {
      whatsapp: activas.filter((c) => c.plataforma === 'whatsapp').length,
      instagram: activas.filter((c) => c.plataforma === 'instagram').length,
      messenger: activas.filter((c) => c.plataforma === 'facebook').length,
    };
  } catch {
    return null;
  }
}

/** Desde cuándo se leen los registros (un día de más por la zona horaria). */
/** Estado en Meta de la plantilla del aviso al equipo; null si no existe o Zernio no contesta. */
async function estadoPlantillaAviso(): Promise<string | null> {
  try {
    const leer = async () => {
      const cuenta = (await cuentasDe('whatsapp'))[0]?.id;
      if (!cuenta) return null;
      const { plantillas } = await listarPlantillasWhatsApp(cuenta);
      return plantillas.find((p) => p.nombre === PLANTILLA_AVISO_EQUIPO.nombre && p.idioma === PLANTILLA_AVISO_EQUIPO.idioma)?.estado ?? null;
    };
    return await Promise.race([leer(), new Promise<never>((_, no) => setTimeout(() => no(new Error('tiempo')), 4000))]);
  } catch {
    return null;
  }
}

function desdeHace(dias: number): string {
  return new Date(Date.now() - dias * 86_400_000).toISOString();
}

export default async function PaginaBot() {
  const { db } = await requirePanel();
  const desde = desdeHace(8);

  const [estado, canales, config, avisos, prompts, logs, cuentas, equipo, plantilla] = await Promise.all([
    db.from('nlcn_bot_state').select('is_enabled, updated_at, updated_by').eq('id', 1).maybeSingle(),
    leerAjuste(db, 'bot_canales'),
    leerAjuste(db, 'bot_config'),
    leerAjuste(db, 'avisos_equipo'),
    db.from('nlcn_agent_prompts').select('*').order('agent_key'),
    db
      .from('chatbot_logs')
      .select('created_at, enviado, agente_usado, transferir_a_ventas, contact_id, phone')
      .gte('created_at', desde)
      .order('created_at', { ascending: false })
      .limit(5000),
    conexiones(),
    db.from('equipo').select('id, nombre, telefono, email').eq('activo', true).order('nombre'),
    estadoPlantillaAviso(),
  ]);

  const versiones: Record<string, PromptVersion[]> = {};
  await Promise.all(
    RULE_AGENT_KEYS.map(async (k) => {
      versiones[k] = await listVersions(k).catch(() => []);
    }),
  );

  // Ventas primero (el que más contesta), Soporte, y el evento al final.
  const orden: Record<string, number> = { ventas: 0, soporte: 1, bigday: 2 };
  const lista = ((prompts.data ?? []) as PromptAgente[]).sort((a, b) => (orden[a.agent_key] ?? 9) - (orden[b.agent_key] ?? 9));

  return (
    <PanelBot
      estadoInicial={(estado.data as EstadoBot | null) ?? { is_enabled: true, updated_at: null, updated_by: null }}
      canalesIniciales={canales}
      prompts={lista}
      versiones={versiones}
      estadisticas={calcularEstadisticas((logs.data ?? []) as FilaEstadistica[], new Date(desdeHace(0)))}
      conexiones={cuentas}
      configInicial={config}
      avisosEquipo={{ equipo: (equipo.data ?? []) as MiembroAviso[], avisos: { correos: avisos.correos ?? [], whatsapp: avisos.whatsapp ?? [] }, plantilla }}
    />
  );
}
