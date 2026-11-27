import { notFound } from 'next/navigation';
import { requirePanel } from '@/lib/crm/panel';
import { comentariosRecientes, conversacionesCanal, datosRedes } from '@/lib/redes/analiticas';
import { periodoDe } from '@/lib/redes/metricas';
import RedesCanal, { type CanalRed } from '@/components/redes/RedesCanal';

// Redes → Instagram / Facebook / WhatsApp.

export const dynamic = 'force-dynamic';

const CANALES: Record<CanalRed, string> = { instagram: 'Instagram', facebook: 'Facebook', whatsapp: 'WhatsApp' };

export async function generateMetadata({ params }: { params: Promise<{ canal: string }> }) {
  const { canal } = await params;
  return { title: CANALES[canal as CanalRed] ? `${CANALES[canal as CanalRed]} · Redes` : 'Redes' };
}

export default async function PaginaCanal({ params, searchParams }: { params: Promise<{ canal: string }>; searchParams: Promise<{ dias?: string }> }) {
  const { canal } = await params;
  if (!(canal in CANALES)) notFound();
  const red = canal as CanalRed;
  const { db } = await requirePanel();
  const { dias } = await searchParams;
  const [d, conversaciones, comentarios] = await Promise.all([
    datosRedes(db, periodoDe(dias)),
    conversacionesCanal(db, red === 'facebook' ? 'messenger' : red),
    red === 'whatsapp' ? null : comentariosRecientes(db, red),
  ]);
  return <RedesCanal red={red} d={d} conversaciones={conversaciones} comentarios={comentarios?.comentarios ?? []} />;
}
