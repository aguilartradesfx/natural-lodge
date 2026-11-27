-- ════════════════════════════════════════════════════════════════
-- Bandeja del panel (paquete 4): la lista de conversaciones en una sola
-- llamada (rpc crm_bandeja_lista), con filtros, búsqueda, conteos y el
-- punto de "sin leer".
--
-- Una fila por contacto con su último mensaje (WhatsApp, Instagram,
-- Messenger, SMS o correo), el más reciente arriba. Con canal, el último
-- mensaje de ese canal.
--
-- Filtros:
--   todas          no archivadas
--   sin_responder  el último mensaje es de la persona (igual que crm_conteos)
--   no_leidas      escribió después de la última vez que se abrió en el panel
--                  (si nunca se abrió: el último mensaje es suyo)
--   archivadas     archivadas
-- Sin canal ni búsqueda, los correos de prospección que nadie contestó (el
-- último es un correo saliente y la persona nunca escribió) no llenan la
-- lista: se ven con el filtro "Correo" o buscando a la persona.
--
-- Solo lectura. Idempotente.
-- ════════════════════════════════════════════════════════════════

create or replace function public.crm_bandeja_lista(
  p_filtro text default 'todas',
  p_canal  text default null,
  p_q      text default null,
  p_limite integer default 40,
  p_offset integer default 0
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_q       text := nullif(trim(coalesce(p_q, '')), '');
  v_like    text;
  v_digitos text;
  v_canal   text := nullif(trim(coalesce(p_canal, '')), '');
  v_filtro  text := coalesce(nullif(p_filtro, ''), 'todas');
  v_res     jsonb;
begin
  if v_q is not null then
    v_like := '%' || replace(replace(replace(v_q, '\', '\\'), '%', '\%'), '_', '\_') || '%';
    v_digitos := regexp_replace(v_q, '\D', '', 'g');
    if length(v_digitos) < 4 then v_digitos := null; end if;
  end if;

  with ultimo as (
    select distinct on (a.contacto_id)
           a.contacto_id, a.id as actividad_id, a.tipo, a.direccion, a.contenido, a.autor, a.ocurrio_at,
           a.datos ->> 'asunto' as asunto,
           (case when jsonb_typeof(a.datos -> 'adjuntos') = 'array' then jsonb_array_length(a.datos -> 'adjuntos') else 0 end
            + case when jsonb_typeof(a.datos -> 'adjuntos_privados') = 'array' then jsonb_array_length(a.datos -> 'adjuntos_privados') else 0 end) as adjuntos
      from public.actividades a
     where a.tipo in ('whatsapp','instagram','messenger','sms','correo')
       and (v_canal is null or a.tipo = v_canal)
     order by a.contacto_id, a.ocurrio_at desc
  ),
  base as (
    select u.*,
           c.nombre, c.apellidos, c.telefono, c.email, c.empresa, c.tipo as tipo_contacto, c.foto_url,
           c.bandeja_leida_at, c.bandeja_archivada, c.ultimo_entrante_at, c.bot_pausado_hasta,
           (c.ultimo_entrante_at is not null and
             case when c.bandeja_leida_at is null then u.direccion = 'entrante'
                  else c.ultimo_entrante_at > c.bandeja_leida_at end) as sin_leer
      from ultimo u
      join public.contactos c on c.id = u.contacto_id
     where (v_q is null
            or c.nombre ilike v_like or c.apellidos ilike v_like
            or (coalesce(c.nombre, '') || ' ' || coalesce(c.apellidos, '')) ilike v_like
            or c.email ilike v_like or c.empresa ilike v_like
            or (v_digitos is not null and regexp_replace(coalesce(c.telefono, ''), '\D', '', 'g') like '%' || v_digitos || '%'))
       and not (v_canal is null and v_q is null and u.tipo = 'correo' and u.direccion is distinct from 'entrante' and c.ultimo_entrante_at is null)
  ),
  filtrada as (
    select * from base b
     where case v_filtro
             when 'archivadas'    then b.bandeja_archivada
             when 'sin_responder' then not b.bandeja_archivada and b.direccion = 'entrante'
             when 'no_leidas'     then not b.bandeja_archivada and b.sin_leer
             else not b.bandeja_archivada
           end
  ),
  pagina as (
    select f.*,
           (select cc.foto from public.contacto_canales cc
             where cc.contacto_id = f.contacto_id and cc.foto is not null
             order by cc.updated_at desc limit 1) as foto_canal
      from filtrada f
     order by f.ocurrio_at desc
     limit greatest(1, least(coalesce(p_limite, 40), 200))
    offset greatest(0, coalesce(p_offset, 0))
  )
  select jsonb_build_object(
    'filas', coalesce((select jsonb_agg(to_jsonb(p) order by p.ocurrio_at desc) from pagina p), '[]'::jsonb),
    'total', (select count(*) from filtrada),
    'conteos', jsonb_build_object(
      'todas',         (select count(*) from base where not bandeja_archivada),
      'sin_responder', (select count(*) from base where not bandeja_archivada and direccion = 'entrante'),
      'no_leidas',     (select count(*) from base where not bandeja_archivada and sin_leer),
      'archivadas',    (select count(*) from base where bandeja_archivada)
    )
  ) into v_res;

  return v_res;
end $$;

revoke all on function public.crm_bandeja_lista(text, text, text, integer, integer) from public, anon, authenticated;
grant execute on function public.crm_bandeja_lista(text, text, text, integer, integer) to service_role;

