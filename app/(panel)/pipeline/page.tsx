import type { Metadata } from 'next';
import { requirePanel } from '@/lib/crm/panel';
import { leerEquipo, leerPipelines, leerTarjetas } from '@/lib/pipeline/datos';
import { Tablero } from '@/components/pipeline/Tablero';
import { Vacio } from '@/components/panel/comun';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Pipeline' };

// Tablero de oportunidades. El pipeline elegido va en la URL (?p=<id>); sin él, el
// primero (Travel Agency Partnerships).
export default async function PipelinePage({ searchParams }: { searchParams: Promise<{ p?: string | string[] }> }) {
  const { db, user } = await requirePanel();
  const { p } = await searchParams;
  const pipelines = await leerPipelines(db);
  if (!pipelines.length) {
    return <Vacio texto="Todavía no hay ningún pipeline." />;
  }
  const elegido = pipelines.find((x) => x.id === (Array.isArray(p) ? p[0] : p)) ?? pipelines[0];
  const [tarjetas, equipo] = await Promise.all([leerTarjetas(db, elegido.id), leerEquipo(db)]);

  return (
    <Tablero
      pipelines={pipelines}
      pipelineId={elegido.id}
      tarjetas={tarjetas}
      equipo={equipo}
      email={user.email ?? ''}
      ahoraIso={new Date().toISOString()}
    />
  );
}
