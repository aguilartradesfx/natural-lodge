import { requirePanel } from '@/lib/crm/panel';
import { leerResumenInicio } from '@/lib/inicio/resumen';
import { ResumenInicio } from '@/components/inicio/ResumenInicio';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Inicio' };

// Inicio: el resumen del día (mensajes, reservas, tareas, contactos y el asistente IA).
export default async function Inicio() {
  const { db } = await requirePanel();
  const datos = await leerResumenInicio(db);
  return <ResumenInicio datos={datos} />;
}
