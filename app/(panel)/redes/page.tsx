import { requirePanel } from '@/lib/crm/panel';
import { datosRedes } from '@/lib/redes/analiticas';
import { periodoDe } from '@/lib/redes/metricas';
import RedesResumen from '@/components/redes/RedesResumen';

// Redes → Resumen: Instagram, Facebook y WhatsApp sumados y por red.

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Redes' };

export default async function PaginaRedes({ searchParams }: { searchParams: Promise<{ dias?: string }> }) {
  const { db } = await requirePanel();
  const { dias } = await searchParams;
  const d = await datosRedes(db, periodoDe(dias));
  return <RedesResumen d={d} />;
}
