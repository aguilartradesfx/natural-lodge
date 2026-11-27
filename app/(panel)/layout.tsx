import { requirePanel } from '@/lib/crm/panel';
import { leerConteos } from '@/lib/crm/conteos';
import { Estructura, type AvisoPanel } from '@/components/panel/Estructura';

export const dynamic = 'force-dynamic';

// Todo lo que está bajo app/(panel) lleva la barra lateral, la barra superior y,
// en el teléfono, el encabezado y la barra inferior. Sin sesión, a /login.
export default async function PanelLayout({ children }: { children: React.ReactNode }) {
  const { user, db } = await requirePanel();
  const [conteos, avisos] = await Promise.all([
    leerConteos(db),
    db
      .from('notificaciones')
      .select('id, tipo, titulo, cuerpo, enlace, created_at')
      .eq('leida', false)
      .order('created_at', { ascending: false })
      .limit(20),
  ]);

  return (
    <Estructura email={user.email ?? ''} conteosIniciales={conteos} avisosIniciales={(avisos.data ?? []) as AvisoPanel[]}>
      {children}
    </Estructura>
  );
}
