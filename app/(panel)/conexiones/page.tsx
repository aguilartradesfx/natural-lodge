import type { Metadata } from 'next';
import { requirePanel } from '@/lib/crm/panel';
import { leerConexiones } from '@/lib/bandeja/conexiones';
import { estadoCorreo } from '@/lib/correo/estado';
import { Conexiones } from '@/components/conexiones/Conexiones';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Conexiones' };

export default async function ConexionesPage() {
  const { db } = await requirePanel();
  const [datos, correo] = await Promise.all([leerConexiones(db), estadoCorreo(db)]);
  return <Conexiones datos={datos} correo={correo} />;
}
