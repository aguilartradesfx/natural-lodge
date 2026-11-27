import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { requirePanel } from '@/lib/crm/panel';
import { ErrorCrm } from '@/lib/crm/contactos';
import { leerConversacion } from '@/lib/bandeja/conversacion';
import { Conversacion } from '@/components/bandeja/Conversacion';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Conversación · Bandeja' };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function ConversacionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const { db } = await requirePanel();
  let datos;
  try {
    datos = await leerConversacion(db, id);
  } catch (e) {
    if (e instanceof ErrorCrm && e.codigo === 'no_encontrado') notFound();
    throw e;
  }
  // `key`: pasar de un chat a otro arranca de cero en vez de mezclar estados.
  return <Conversacion key={id} id={id} inicial={datos} />;
}
