import type { Metadata } from 'next';
import { requirePanel } from '@/lib/crm/panel';
import { leerEquipo } from '@/lib/pipeline/datos';
import { leerTareas } from '@/lib/tareas/datos';
import { Tareas } from '@/components/tareas/Tareas';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Tareas' };

// Tareas del equipo: pendientes agrupadas por vencimiento (hora de Costa Rica) y hechas.
export default async function TareasPage() {
  const { db, user } = await requirePanel();
  const [{ tareas, hechasTotal }, equipo] = await Promise.all([leerTareas(db), leerEquipo(db)]);
  return <Tareas tareas={tareas} hechasTotal={hechasTotal} equipo={equipo} email={user.email ?? ''} ahoraIso={new Date().toISOString()} />;
}
