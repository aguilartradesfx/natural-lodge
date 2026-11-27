import { requireApi, cuerpoJson, errorJson } from '@/lib/crm/panel';
import { ErrorCrm } from '@/lib/crm/contactos';
import { applyPromptChange } from '@/lib/prompt-versions';
import { isRuleAgentKey } from '@/lib/review-constants';

export const dynamic = 'force-dynamic';

/** "a, b , c" → ["a","b","c"], sin vacíos ni duplicados. */
function palabras(v: unknown): string[] {
  const lista = Array.isArray(v) ? v.map(String) : String(v ?? '').split(',');
  return [...new Set(lista.map((p) => p.trim().toLowerCase()).filter(Boolean))].slice(0, 60);
}

// Guarda el prompt de un agente desde el editor o el asistente de prompts.
// Si el texto cambió, pasa por nlcn_apply_prompt_version: queda una versión en el
// historial (antes las ediciones a mano no dejaban versión y no se podían deshacer).
// Nombre, palabras y encendido solo se aceptan para el agente de evento.
export async function PATCH(req: Request, { params }: { params: Promise<{ agentKey: string }> }) {
  const s = await requireApi();
  if ('error' in s) return s.error;
  try {
    const { agentKey } = await params;
    if (!isRuleAgentKey(agentKey)) throw new ErrorCrm('datos', 'Ese agente no existe.');
    const b = await cuerpoJson<{ system_prompt?: unknown; display_name?: unknown; keywords?: unknown; is_enabled?: unknown; resumen?: unknown }>(req);

    const { data: actual, error } = await s.db.from('nlcn_agent_prompts').select('*').eq('agent_key', agentKey).maybeSingle();
    if (error) throw new Error(error.message);
    if (!actual) throw new ErrorCrm('no_encontrado', 'Ese agente no existe.');

    let versionNumber: number | null = null;
    if (b.system_prompt !== undefined) {
      const texto = typeof b.system_prompt === 'string' ? b.system_prompt.trim() : '';
      if (!texto) throw new ErrorCrm('datos', 'El prompt no puede quedar vacío.');
      if (texto.length > 60_000) throw new ErrorCrm('datos', 'El prompt es demasiado largo (máximo 60.000 caracteres).');
      if (texto !== String(actual.system_prompt ?? '').trim()) {
        const resumen = typeof b.resumen === 'string' && b.resumen.trim() ? b.resumen.trim().slice(0, 200) : 'Editado a mano desde el panel';
        const r = await applyPromptChange({ agentKey, systemPrompt: texto, ruleIds: [], changeSummary: resumen, userEmail: s.autor });
        versionNumber = r.versionNumber;
      }
    }

    const evento: Record<string, unknown> = {};
    if (b.display_name !== undefined || b.keywords !== undefined || b.is_enabled !== undefined) {
      if (actual.is_event !== true) throw new ErrorCrm('datos', 'Solo el agente de evento tiene nombre, palabras y encendido propios.');
      if (b.display_name !== undefined) {
        const nombre = String(b.display_name ?? '').trim().slice(0, 80);
        if (!nombre) throw new ErrorCrm('datos', 'El evento necesita un nombre.');
        evento.display_name = nombre;
      }
      if (b.keywords !== undefined) evento.keywords = palabras(b.keywords);
      if (b.is_enabled !== undefined) {
        if (typeof b.is_enabled !== 'boolean') throw new ErrorCrm('datos', 'El encendido del evento tiene que ser sí o no.');
        evento.is_enabled = b.is_enabled;
      }
      evento.updated_by = s.autor;
      const { error: e2 } = await s.db.from('nlcn_agent_prompts').update(evento).eq('agent_key', agentKey);
      if (e2) throw new Error(e2.message);
    }

    const { data: fila, error: e3 } = await s.db.from('nlcn_agent_prompts').select('*').eq('agent_key', agentKey).single();
    if (e3) throw new Error(e3.message);
    return Response.json({ ok: true, prompt: fila, versionNumber });
  } catch (e) {
    return errorJson(e);
  }
}
