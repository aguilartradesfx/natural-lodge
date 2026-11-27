import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { requirePanel } from '@/lib/crm/panel';
import { aParams, leerFiltros, totalPaginas } from '@/lib/contactos/filtros';
import { listarContactos, listarEquipo, nuevosHoy, opcionesContactos } from '@/lib/contactos/lista';
import ListaContactos from '@/components/contactos/ListaContactos';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Contactos · Natural Lodge' };

export default async function PaginaContactos({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { db } = await requirePanel();
  const filtros = leerFiltros(await searchParams);
  const [pagina, opciones, equipo, hoy] = await Promise.all([listarContactos(db, filtros), opcionesContactos(db), listarEquipo(db), nuevosHoy(db)]);
  // Una página que ya no existe (se borraron contactos, URL vieja): a la última que hay.
  if (!pagina.contactos.length && pagina.total > 0 && filtros.pagina > 1) {
    redirect(`/contactos?${aParams({ ...filtros, pagina: totalPaginas(pagina.total, pagina.porPagina) }).toString()}`);
  }
  return <ListaContactos pagina={pagina} filtros={filtros} opciones={opciones} equipo={equipo} nuevosHoy={hoy} />;
}
