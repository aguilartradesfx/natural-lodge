import { requirePanel } from '@/lib/crm/panel';
import { datosComentarios } from '@/lib/redes/comentarios-datos';
import { ComentariosPantalla } from '@/components/comentarios/ComentariosPantalla';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Comenta y recibe' };

// "Comenta y recibe": reglas de comentarios con palabra clave (DM y respuesta pública por
// Zernio, acciones en el CRM) y los comentarios recientes. ?regla=<id>|nueva abre el editor;
// ?tab=recientes, los comentarios.
export default async function Comentarios({ searchParams }: { searchParams: Promise<{ regla?: string; tab?: string }> }) {
  const { db } = await requirePanel();
  const [datos, q] = await Promise.all([datosComentarios(db), searchParams]);
  return <ComentariosPantalla datos={datos} reglaAbierta={q.regla ?? null} tab={q.tab === 'recientes' ? 'recientes' : 'reglas'} />;
}
