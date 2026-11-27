import { notFound } from 'next/navigation';
import { requirePanel } from '@/lib/crm/panel';
import { detalleAutomatizacion } from '@/lib/automatizaciones/datos';
import { DetalleAutomatizacion } from '@/components/automatizaciones/DetalleAutomatizacion';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: Promise<{ clave: string }> }) {
  const { clave } = await params;
  const { db } = await requirePanel();
  const { data } = await db.from('automatizaciones').select('nombre').eq('clave', clave).maybeSingle();
  return { title: data?.nombre ?? 'Automatización' };
}

export default async function AutomatizacionPage({ params }: { params: Promise<{ clave: string }> }) {
  const { clave } = await params;
  const { db } = await requirePanel();
  const datos = await detalleAutomatizacion(db, clave);
  if (!datos) notFound();
  return <DetalleAutomatizacion datos={datos} />;
}
