import { requirePanel } from '@/lib/crm/panel';
import { esVista, leerResumenReservas, listarReservas, proximasLlegadas, type ReservaFila, type ResumenReservas } from '@/lib/reservas/consultas';
import { claveDiaCR, esPrueba, sumarDias } from '@/lib/reservas/estadia';
import { ListaReservas } from '@/components/reservas/ListaReservas';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Reservas' };

const LIMITE = 60;
const LIMITE_MAX = 600;

function texto(v: string | string[] | undefined): string {
  return (Array.isArray(v) ? v[0] : v) ?? '';
}

// Reservas del lodge (tabla reservas_orbe, llegan solas desde Orbe). La vista, la búsqueda
// y cuántas se muestran vienen en la URL: ?vista=hoy|proximas|pasadas|canceladas|todas&q=&mas=
export default async function ReservasPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { db } = await requirePanel();
  const sp = await searchParams;
  const hoy = claveDiaCR(new Date());
  const q = texto(sp.q).trim().slice(0, 80);
  const pedido = Number.parseInt(texto(sp.mas), 10);
  const limite = Number.isFinite(pedido) ? Math.min(LIMITE_MAX, Math.max(LIMITE, pedido)) : LIMITE;

  const [resumen, proxima] = await Promise.all([
    leerResumenReservas(db).catch((e: unknown): ResumenReservas | null => {
      console.error('reservas: resumen', e);
      return null;
    }),
    proximasLlegadas(db, sumarDias(hoy, 1), 4)
      .then((filas): ReservaFila | null => filas.find((r) => !esPrueba(r)) ?? null)
      .catch(() => null),
  ]);

  // Sin vista elegida: "Hoy" si hay movimiento hoy; si no, las próximas.
  const vistaPedida = texto(sp.vista);
  const vista = esVista(vistaPedida) ? vistaPedida : resumen?.vistas.hoy ? 'hoy' : 'proximas';

  let filas: ReservaFila[] = [];
  let hayMas = false;
  let error: string | null = null;
  try {
    const lista = await listarReservas(db, { vista, q, limite, hoy });
    filas = lista.filas;
    hayMas = lista.hayMas;
  } catch (e) {
    error = e instanceof Error ? e.message : 'No se pudieron leer las reservas.';
  }

  return <ListaReservas d={{ hoy, vista, q, limite, resumen, proxima, filas, hayMas, error }} />;
}
