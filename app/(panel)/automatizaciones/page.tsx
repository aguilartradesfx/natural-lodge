import { requirePanel } from '@/lib/crm/panel';
import { listarAutomatizaciones } from '@/lib/automatizaciones/datos';
import { ListaAutomatizaciones } from '@/components/automatizaciones/ListaAutomatizaciones';
import { ErrorCaja } from '@/components/panel/comun';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Automatizaciones' };

// Lo que pasa solo: las automatizaciones que reemplazan a los workflows de GHL.
export default async function AutomatizacionesPage() {
  const { db } = await requirePanel();
  const datos = await listarAutomatizaciones(db).catch((e: unknown) => (e instanceof Error ? e.message : 'No se pudieron cargar las automatizaciones.'));
  if (typeof datos === 'string') return <ErrorCaja mensaje={datos} />;
  return <ListaAutomatizaciones {...datos} />;
}
