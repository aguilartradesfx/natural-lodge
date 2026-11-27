import { requireApi } from '@/lib/crm/panel';
import { leerConteos } from '@/lib/crm/conteos';

export const dynamic = 'force-dynamic';

/** Conteos del menú y avisos sin leer. El panel lo pide cada minuto. */
export async function GET() {
  const s = await requireApi();
  if ('error' in s) return s.error;
  const [conteos, avisos] = await Promise.all([
    leerConteos(s.db),
    s.db
      .from('notificaciones')
      .select('id, tipo, titulo, cuerpo, enlace, created_at')
      .eq('leida', false)
      .order('created_at', { ascending: false })
      .limit(20),
  ]);
  return Response.json({ conteos, avisos: avisos.data ?? [] });
}

/** Marca avisos como leídos: { ids: string[] } o { todos: true }. */
export async function PATCH(req: Request) {
  const s = await requireApi();
  if ('error' in s) return s.error;
  const body = (await req.json().catch(() => ({}))) as { ids?: string[]; todos?: boolean };
  let q = s.db.from('notificaciones').update({ leida: true }).eq('leida', false);
  if (!body.todos) {
    if (!Array.isArray(body.ids) || !body.ids.length) return Response.json({ error: 'Faltan los ids' }, { status: 400 });
    q = q.in('id', body.ids);
  }
  const { error } = await q;
  if (error) return Response.json({ error: error.message }, { status: 500 });
  return Response.json({ ok: true });
}
