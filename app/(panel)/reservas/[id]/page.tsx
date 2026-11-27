import { notFound } from 'next/navigation';
import { requirePanel } from '@/lib/crm/panel';
import { esIdReserva, leerFichaReserva } from '@/lib/reservas/consultas';
import { claveDiaCR, nombreHuesped } from '@/lib/reservas/estadia';
import { FichaReserva } from '@/components/reservas/FichaReserva';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!esIdReserva(id)) return { title: 'Reserva' };
  const { db } = await requirePanel();
  const { data } = await db.from('reservas_orbe').select('nombre, apellido, email, id_reserva_principal').eq('id', id).maybeSingle();
  return { title: data ? `Reserva de ${nombreHuesped(data)}` : 'Reserva' };
}

// Ficha de una reserva de Orbe: estadía, huésped, datos, línea de tiempo y otras reservas.
export default async function ReservaPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { db } = await requirePanel();
  const ficha = await leerFichaReserva(db, id);
  if (!ficha) notFound();
  const ahora = new Date();
  return <FichaReserva d={ficha} ahora={ahora.toISOString()} hoy={claveDiaCR(ahora)} />;
}
