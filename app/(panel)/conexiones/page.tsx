import type { Metadata } from 'next';
import { requirePanel } from '@/lib/crm/panel';
import { leerConexiones } from '@/lib/bandeja/conexiones';
import { Conexiones } from '@/components/conexiones/Conexiones';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Conexiones' };

export default async function ConexionesPage() {
  const { db } = await requirePanel();
  const datos = await leerConexiones(db);
  return <Conexiones datos={datos} />;
}
