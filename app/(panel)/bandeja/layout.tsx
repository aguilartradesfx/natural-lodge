import { Suspense } from 'react';
import { requirePanel } from '@/lib/crm/panel';
import { listarBandeja } from '@/lib/bandeja/lista';
import type { ListaBandeja } from '@/lib/bandeja/tipos';
import { Disposicion } from '@/components/bandeja/Disposicion';
import { Cargando } from '@/components/panel/comun';

export const dynamic = 'force-dynamic';

// La bandeja: la lista a la izquierda (se queda montada al pasar de un chat a otro) y la
// conversación a la derecha. La primera página sin filtros viene del servidor; con filtros en
// la URL la lista se pide sola.
export default async function BandejaLayout({ children }: { children: React.ReactNode }) {
  const { db } = await requirePanel();
  let inicial: ListaBandeja | null = null;
  try {
    inicial = await listarBandeja(db, { filtro: 'todas', canal: null, q: null });
  } catch (e) {
    console.error('bandeja: no se pudo leer la lista', e);
  }
  return (
    <Suspense fallback={<Cargando />}>
      <Disposicion inicial={inicial}>{children}</Disposicion>
    </Suspense>
  );
}
