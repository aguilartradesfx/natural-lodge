import type { Metadata } from 'next';
import { requirePanel } from '@/lib/crm/panel';
import { listarUsuarios } from '@/lib/contactos/equipo';
import Usuarios from '@/components/usuarios/Usuarios';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Usuarios · Natural Lodge' };

export default async function PaginaUsuarios() {
  const { db, user } = await requirePanel();
  const personas = await listarUsuarios(db);
  return <Usuarios personas={personas} yoId={user.id} yoEmail={user.email ?? ''} />;
}
