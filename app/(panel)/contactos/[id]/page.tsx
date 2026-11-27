import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { requirePanel } from '@/lib/crm/panel';
import { nombreCompleto } from '@/lib/crm/contactos';
import { UUID } from '@/lib/contactos/cambios';
import { cargarFicha } from '@/lib/contactos/ficha';
import FichaContacto from '@/components/contactos/FichaContacto';

export const dynamic = 'force-dynamic';

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  if (!UUID.test(id)) return { title: 'Contacto · Natural Lodge' };
  const { db } = await requirePanel();
  const { data } = await db.from('contactos').select('nombre, apellidos, empresa, email, telefono').eq('id', id).maybeSingle();
  return { title: `${data ? nombreCompleto(data) : 'Contacto'} · Natural Lodge` };
}

export default async function PaginaFicha({ params }: Props) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const { db } = await requirePanel();
  const datos = await cargarFicha(db, id);
  if (!datos) notFound();
  // key: pasar de una ficha a otra (p. ej. después de unir) arranca de cero.
  return <FichaContacto key={datos.contacto.id} datos={datos} />;
}
