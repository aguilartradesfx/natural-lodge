import { requirePanel } from '@/lib/crm/panel';
import { listarPlantillasCorreo } from '@/lib/plantillas/datos';
import { PlantillasPantalla } from '@/components/plantillas/PlantillasPantalla';
import { ErrorCaja } from '@/components/panel/comun';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Plantillas' };

// Plantillas de correo (base propia, importadas de GHL) y de WhatsApp (Meta, por Zernio).
export default async function PlantillasPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { db } = await requirePanel();
  const sp = await searchParams;
  const pestana = sp.tab === 'whatsapp' ? 'whatsapp' : 'correo';
  const datos = await listarPlantillasCorreo(db).catch((e: unknown) => (e instanceof Error ? e.message : 'No se pudieron cargar las plantillas.'));
  if (typeof datos === 'string') return <ErrorCaja mensaje={datos} />;
  return <PlantillasPantalla plantillas={datos.plantillas} usos={datos.usos} pestana={pestana} />;
}
