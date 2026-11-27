-- Ajustes de integración entre paquetes (11 nov 2026).
--
-- redes_actividad: la bandeja (lib/zernio/mensajes.ts, enviar.ts) guarda la cuenta de Zernio
-- de cada mensaje en datos.cuenta; la función de Redes solo miraba datos.cuenta_id, así que
-- las dos líneas de WhatsApp no se iban a poder separar. Ahora lee las tres claves.

create or replace function public.redes_actividad(p_dias integer default 30)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  with lim as (
    select (date_trunc('day', now() at time zone 'America/Costa_Rica')
              - make_interval(days => greatest(least(coalesce(p_dias, 30), 366), 1) - 1))
             at time zone 'America/Costa_Rica' as desde
  ),
  base as (
    select a.contacto_id,
           a.direccion,
           a.autor,
           case when a.tipo = 'comentario'
                then 'comentario_' || coalesce(nullif(a.datos->>'plataforma', ''), 'otro')
                else a.tipo end as canal,
           coalesce(nullif(a.datos->>'cuenta_id', ''), nullif(a.datos->>'cuenta', ''), nullif(a.datos->>'accountId', '')) as cuenta,
           to_char(a.ocurrio_at at time zone 'America/Costa_Rica', 'YYYY-MM-DD') as dia
      from public.actividades a, lim
     where a.tipo in ('whatsapp', 'instagram', 'messenger', 'comentario')
       and a.ocurrio_at >= lim.desde
  )
  select jsonb_build_object(
    'desde', (select desde from lim),
    'canales', coalesce((
      select jsonb_object_agg(canal, datos) from (
        select canal, jsonb_build_object(
                 'recibidos', count(*) filter (where direccion = 'entrante'),
                 'enviados',  count(*) filter (where direccion = 'saliente'),
                 'personas',  count(distinct contacto_id) filter (where direccion = 'entrante'),
                 'bot',       count(*) filter (where direccion = 'saliente' and autor = 'bot')
               ) as datos
          from base group by canal
      ) t), '{}'::jsonb),
    'serie', coalesce((
      select jsonb_agg(jsonb_build_object('dia', dia, 'canal', canal, 'recibidos', n) order by dia)
        from (select dia, canal, count(*) as n from base where direccion = 'entrante' group by dia, canal) s
      ), '[]'::jsonb),
    -- WhatsApp por línea (la cuenta de Zernio del mensaje: datos.cuenta, que es lo que guarda
    -- lib/zernio/mensajes.ts y enviar.ts; cuenta_id/accountId por compatibilidad).
    'whatsapp_lineas', coalesce((
      select jsonb_object_agg(cuenta, datos) from (
        select cuenta, jsonb_build_object(
                 'recibidos', count(*) filter (where direccion = 'entrante'),
                 'enviados',  count(*) filter (where direccion = 'saliente'),
                 'personas',  count(distinct contacto_id) filter (where direccion = 'entrante')
               ) as datos
          from base where canal = 'whatsapp' and cuenta is not null group by cuenta
      ) w), '{}'::jsonb),
    -- Quién espera respuesta: el último mensaje del contacto es entrante (30 días).
    'esperan', coalesce((
      select jsonb_object_agg(tipo, n) from (
        select b.tipo, count(*) as n
          from public.crm_bandeja b
          join public.contactos c on c.id = b.contacto_id
         where b.direccion = 'entrante'
           and not c.bandeja_archivada
           and b.ocurrio_at >= now() - interval '30 days'
           and b.tipo in ('whatsapp', 'instagram', 'messenger')
         group by b.tipo
      ) e), '{}'::jsonb),
    -- Contactos nuevos que llegaron por cada canal en el periodo.
    'nuevos', coalesce((
      select jsonb_object_agg(origen, n) from (
        select c.origen, count(*) as n
          from public.contactos c, lim
         where c.created_at >= lim.desde
           and c.origen in ('whatsapp', 'instagram', 'messenger', 'comentario')
         group by c.origen
      ) o), '{}'::jsonb)
  );
$$;

revoke all on function public.redes_actividad(integer) from public, anon, authenticated;
grant execute on function public.redes_actividad(integer) to service_role;
