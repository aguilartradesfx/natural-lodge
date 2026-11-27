import type { Metadata } from 'next';
import { requirePanel } from '@/lib/crm/panel';
import { listReviews, type RuleRow } from '@/lib/reviews';
import { listVersions, type PromptVersion } from '@/lib/prompt-versions';
import { RULE_AGENT_KEYS } from '@/lib/review-constants';
import { ReviewWorkspace, type NombresRevision } from '@/components/review/ReviewWorkspace';
import type { PromptAgente } from '@/components/bot/tipos';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Revisión · Asistente IA' };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function RevisionPage() {
  const { db } = await requirePanel();

  const [reviews, { data: rules }, { data: prompts }] = await Promise.all([
    listReviews({ limit: 200 }),
    db.from('nlcn_learned_rules').select('*').in('status', ['propuesta', 'aprobada']).order('created_at', { ascending: false }),
    db.from('nlcn_agent_prompts').select('*').order('agent_key'),
  ]);

  // Historial por agente. Son consultas chicas (20 filas por agente como tope).
  const versionesPorAgente: Record<string, PromptVersion[]> = {};
  await Promise.all(
    RULE_AGENT_KEYS.map(async (key) => {
      versionesPorAgente[key] = await listVersions(key);
    }),
  );

  // Nombres: las revisiones nuevas guardan el id del contacto del CRM; las de la época de
  // GHL, el id de GHL (que quedó en contactos.ghl_id al importar).
  const ids = [...new Set(reviews.map((r) => r.contact_id).filter((x): x is string => !!x))];
  const uuids = ids.filter((i) => UUID.test(i));
  const ghl = ids.filter((i) => !UUID.test(i));
  const nombres: NombresRevision = {};
  const [porId, porGhl] = await Promise.all([
    uuids.length ? db.from('contactos').select('id, nombre, apellidos, empresa, ghl_id').in('id', uuids) : Promise.resolve({ data: [] }),
    ghl.length ? db.from('contactos').select('id, nombre, apellidos, empresa, ghl_id').in('ghl_id', ghl) : Promise.resolve({ data: [] }),
  ]);
  type Fila = { id: string; nombre: string | null; apellidos: string | null; empresa: string | null; ghl_id: string | null };
  for (const c of [...((porId.data ?? []) as Fila[]), ...((porGhl.data ?? []) as Fila[])]) {
    const nombre = [c.nombre, c.apellidos].filter(Boolean).join(' ').trim() || c.empresa || '';
    if (!nombre) continue;
    nombres[c.id] = { nombre, id: c.id };
    if (c.ghl_id) nombres[c.ghl_id] = { nombre, id: c.id };
  }

  const orden: Record<string, number> = { ventas: 0, soporte: 1, bigday: 2 };
  const lista = ((prompts ?? []) as PromptAgente[]).sort((a, b) => (orden[a.agent_key] ?? 9) - (orden[b.agent_key] ?? 9));

  return <ReviewWorkspace initialReviews={reviews} initialRules={(rules || []) as RuleRow[]} prompts={lista} initialVersions={versionesPorAgente} nombres={nombres} />;
}
