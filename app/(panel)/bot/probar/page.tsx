import type { Metadata } from 'next';
import { requirePanel } from '@/lib/crm/panel';
import { Probador } from '@/components/bot/Probador';
import type { PromptAgente } from '@/components/bot/tipos';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Probar · Asistente IA' };

export default async function PaginaProbar() {
  const { db } = await requirePanel();
  const { data } = await db.from('nlcn_agent_prompts').select('agent_key, display_name, description, system_prompt, updated_at, updated_by, is_enabled, keywords, is_event');
  const orden: Record<string, number> = { ventas: 0, soporte: 1, bigday: 2 };
  const prompts = ((data ?? []) as PromptAgente[]).sort((a, b) => (orden[a.agent_key] ?? 9) - (orden[b.agent_key] ?? 9));
  return <Probador prompts={prompts} />;
}
