-- Conteos del menú del panel en una sola llamada (rpc crm_conteos).
-- "Hoy" y "vencidas" se calculan con la hora de Costa Rica.

create or replace function public.crm_conteos()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  with limites as (
    select (date_trunc('day', now() at time zone 'America/Costa_Rica') at time zone 'America/Costa_Rica') as hoy_inicio
  )
  select jsonb_build_object(
    'bandeja', (
      select count(*) from public.crm_bandeja b
        join public.contactos c on c.id = b.contacto_id
       where b.direccion = 'entrante' and not c.bandeja_archivada
    ),
    'tareas_vencidas', (
      select count(*) from public.tareas, limites
       where not hecha and vence_at < limites.hoy_inicio
    ),
    'tareas_hoy', (
      select count(*) from public.tareas, limites
       where not hecha and vence_at >= limites.hoy_inicio and vence_at < limites.hoy_inicio + interval '1 day'
    ),
    'resenas', (select count(*) from public.resenas where estado in ('pendiente','borrador_ia')),
    'revision', (select count(*) from public.nlcn_conversation_reviews where status = 'pendiente'),
    'notificaciones', (select count(*) from public.notificaciones where not leida)
  );
$$;

revoke all on function public.crm_conteos() from public, anon, authenticated;
grant execute on function public.crm_conteos() to service_role;
