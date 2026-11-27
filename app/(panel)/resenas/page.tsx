import { requirePanel } from '@/lib/crm/panel';
import { datosResenas } from '@/lib/resenas/datos';
import { ResenasPantalla, type TabResenas } from '@/components/resenas/ResenasPantalla';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Reseñas' };

const TABS: TabResenas[] = ['pendientes', 'borradores', 'respondidas', 'todas', 'google'];

// Reseñas de Google y Facebook con la IA de reseñas (ajuste resenas_ia) y el perfil de
// Google Business Profile. ?tab=borradores|respondidas|todas|google.
export default async function Resenas({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const { db } = await requirePanel();
  const [datos, q] = await Promise.all([datosResenas(db), searchParams]);
  const tab = TABS.includes(q.tab as TabResenas) ? (q.tab as TabResenas) : 'pendientes';
  return <ResenasPantalla datos={datos} tab={tab} />;
}
