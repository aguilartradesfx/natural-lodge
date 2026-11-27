import { requirePanel } from '@/lib/crm/panel';
import { datosPublicaciones } from '@/lib/redes/calendario';
import Publicaciones from '@/components/publicaciones/Publicaciones';

// Publicaciones: subir, programar y seguir los posts de Instagram y Facebook.

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Publicaciones' };

export default async function PaginaPublicaciones({ searchParams }: { searchParams: Promise<{ nueva?: string; vista?: string }> }) {
  const { db } = await requirePanel();
  const { nueva, vista } = await searchParams;
  const d = await datosPublicaciones(db);
  return (
    <Publicaciones
      items={d.items}
      cuentas={d.cuentas}
      avisos={d.avisos}
      abrirNueva={nueva === '1'}
      vistaInicial={vista === 'semana' || vista === 'lista' ? vista : 'mes'}
    />
  );
}
