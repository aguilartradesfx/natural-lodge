-- ════════════════════════════════════════════════════════════════
-- Redes + Publicaciones (paquete 7).
--
-- 1. redes_cache: copia de las lecturas de analíticas de Zernio (resumen,
--    insights de Instagram y Facebook, publicaciones con métricas). Zernio
--    limita las lecturas por segundo y Meta tarda hasta 48 h en dar números,
--    así que el panel lee de acá y refresca cada 30 minutos. Si Zernio falla,
--    el panel sigue mostrando la última lectura buena con su fecha.
-- 2. redes_actividad(dias): mensajes y comentarios por canal y por día (hora
--    de Costa Rica) a partir de `actividades`, en una sola llamada. Es lo que
--    da números a WhatsApp antes de que existan sus analíticas.
--
-- Aditiva e idempotente. RLS activado y sin políticas, como el resto.
-- ════════════════════════════════════════════════════════════════

create table if not exists public.redes_cache (
  clave          text primary key,                 -- 'resumen:30', 'instagram:30', 'posts:<cuenta>:30'…
  datos          jsonb not null default '{}'::jsonb,
  error          text,                             -- último error al refrescar (null si salió bien)
  actualizado_at timestamptz,                      -- última lectura buena
  intentado_at   timestamptz not null default now()
);

alter table public.redes_cache enable row level security;

-- ── Mensajes y comentarios por canal ─────────────────────────────
-- canal: whatsapp, instagram, messenger, comentario_instagram, comentario_facebook…
-- "bot" = respuestas del asistente (autor 'bot'); el resto de lo enviado es del
-- equipo o de automatizaciones (GHL, plantillas).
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
           coalesce(nullif(a.datos->>'cuenta_id', ''), nullif(a.datos->>'accountId', '')) as cuenta,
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
    -- WhatsApp por línea (cuando el mensaje trae la cuenta de Zernio en datos.cuenta_id).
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
