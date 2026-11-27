-- ════════════════════════════════════════════════════════════════
-- Paquete 2: Contactos, ficha de contacto y usuarios.
--
-- 1. crm_contactos_opciones(): las etiquetas y los orígenes que existen, con
--    cuántos contactos tiene cada uno. Alimenta los filtros de /contactos y las
--    sugerencias de etiquetas de la ficha (una llamada en vez de leer 1.500 filas).
-- 2. crm_unir_contactos(...): une dos fichas duplicadas en UNA transacción.
--    Todo lo que apunta al contacto que se va (historial, tareas, oportunidades,
--    canales, reservas, avisos, reseñas… cualquier tabla con FK a contactos, también
--    las que se agreguen después) pasa al que queda; se completan sus datos vacíos
--    (el plan lo arma lib/contactos/unir.ts) y se borra el otro. Si algo falla, no
--    cambia nada.
--
-- Aditiva e idempotente: solo crea o reemplaza funciones.
-- ════════════════════════════════════════════════════════════════

create or replace function public.crm_contactos_opciones()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'etiquetas', coalesce((
      select jsonb_agg(jsonb_build_object('etiqueta', t, 'n', n) order by n desc, t)
        from (select t, count(*) as n from public.contactos, unnest(etiquetas) as t group by t) x
    ), '[]'::jsonb),
    'origenes', coalesce((
      select jsonb_agg(jsonb_build_object('origen', origen, 'n', n) order by n desc, origen)
        from (select origen, count(*) as n from public.contactos group by origen) y
    ), '[]'::jsonb)
  );
$$;

revoke all on function public.crm_contactos_opciones() from public, anon, authenticated;
grant execute on function public.crm_contactos_opciones() to service_role;

-- p_cambios: solo las columnas del contacto que queda que hay que cambiar (las arma
-- planUnion en lib/contactos/unir.ts). Las claves que no vienen no se tocan.
create or replace function public.crm_unir_contactos(
  p_principal   uuid,
  p_otro        uuid,
  p_cambios     jsonb,
  p_autor       text,
  p_nombre_otro text
)
returns jsonb
language plpgsql
set search_path = public
as $$
declare
  v_ref     record;
  v_n       bigint;
  v_movidos jsonb := '{}'::jsonb;
  v_otro    public.contactos;
  v_c       jsonb := coalesce(p_cambios, '{}'::jsonb);
begin
  if p_principal is null or p_otro is null or p_principal = p_otro then
    raise exception 'union: hay que elegir dos contactos distintos';
  end if;

  perform 1 from public.contactos where id = p_principal for update;
  if not found then
    raise exception 'union: el contacto principal no existe';
  end if;
  select * into v_otro from public.contactos where id = p_otro for update;
  if not found then
    raise exception 'union: el otro contacto ya no existe';
  end if;

  -- Si los dos van en la misma secuencia, sigue la del que queda (el índice único
  -- de inscripciones activas no deja tener dos).
  update public.automatizacion_inscripciones i
     set estado = 'detenida', motivo = 'Contacto unido con otro'
   where i.contacto_id = p_otro
     and i.estado = 'activa'
     and exists (
       select 1 from public.automatizacion_inscripciones j
        where j.contacto_id = p_principal and j.automatizacion_id = i.automatizacion_id and j.estado = 'activa'
     );

  -- Todo lo que apunta al que se va pasa al que queda.
  for v_ref in
    select c.conrelid::regclass as tabla, a.attname as columna
      from pg_constraint c
      join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
     where c.contype = 'f'
       and c.confrelid = 'public.contactos'::regclass
       and array_length(c.conkey, 1) = 1
  loop
    execute format('update %s set %I = $1 where %I = $2', v_ref.tabla, v_ref.columna, v_ref.columna)
      using p_principal, p_otro;
    get diagnostics v_n = row_count;
    if v_n > 0 then
      v_movidos := v_movidos || jsonb_build_object(
        v_ref.tabla::text,
        coalesce((v_movidos ->> v_ref.tabla::text)::bigint, 0) + v_n
      );
    end if;
  end loop;

  -- Primero se borra el otro (libera su ghl_id, que es único) y después se completa el que queda.
  delete from public.contactos where id = p_otro;

  update public.contactos set
    nombre             = case when v_c ? 'nombre'             then v_c ->> 'nombre'                          else nombre end,
    apellidos          = case when v_c ? 'apellidos'          then v_c ->> 'apellidos'                       else apellidos end,
    telefono           = case when v_c ? 'telefono'           then v_c ->> 'telefono'                        else telefono end,
    email              = case when v_c ? 'email'              then v_c ->> 'email'                           else email end,
    empresa            = case when v_c ? 'empresa'            then v_c ->> 'empresa'                         else empresa end,
    tipo               = case when v_c ? 'tipo'               then v_c ->> 'tipo'                            else tipo end,
    idioma             = case when v_c ? 'idioma'             then v_c ->> 'idioma'                          else idioma end,
    pais               = case when v_c ? 'pais'               then v_c ->> 'pais'                            else pais end,
    ciudad             = case when v_c ? 'ciudad'             then v_c ->> 'ciudad'                          else ciudad end,
    origen             = case when v_c ? 'origen'             then v_c ->> 'origen'                          else origen end,
    foto_url           = case when v_c ? 'foto_url'           then v_c ->> 'foto_url'                        else foto_url end,
    responsable_id     = case when v_c ? 'responsable_id'     then (v_c ->> 'responsable_id')::uuid          else responsable_id end,
    dnd                = case when v_c ? 'dnd'                then (v_c ->> 'dnd')::boolean                  else dnd end,
    bot_pausado_hasta  = case when v_c ? 'bot_pausado_hasta'  then (v_c ->> 'bot_pausado_hasta')::timestamptz  else bot_pausado_hasta end,
    bot_pausado_por    = case when v_c ? 'bot_pausado_por'    then v_c ->> 'bot_pausado_por'                 else bot_pausado_por end,
    bandeja_leida_at   = case when v_c ? 'bandeja_leida_at'   then (v_c ->> 'bandeja_leida_at')::timestamptz   else bandeja_leida_at end,
    ultimo_contacto_at = case when v_c ? 'ultimo_contacto_at' then (v_c ->> 'ultimo_contacto_at')::timestamptz else ultimo_contacto_at end,
    ultimo_entrante_at = case when v_c ? 'ultimo_entrante_at' then (v_c ->> 'ultimo_entrante_at')::timestamptz else ultimo_entrante_at end,
    ghl_id             = case when v_c ? 'ghl_id'             then v_c ->> 'ghl_id'                          else ghl_id end,
    created_at         = case when v_c ? 'created_at'         then (v_c ->> 'created_at')::timestamptz         else created_at end,
    etiquetas          = case when v_c ? 'etiquetas'
                              then array(select jsonb_array_elements_text(v_c -> 'etiquetas'))
                              else etiquetas end,
    campos             = case when v_c ? 'campos'             then v_c -> 'campos'                           else campos end,
    atribucion         = case when v_c ? 'atribucion'         then v_c -> 'atribucion'                       else atribucion end
  where id = p_principal;

  insert into public.actividades (contacto_id, tipo, contenido, datos, autor)
  values (
    p_principal,
    'sistema',
    format('Se unió con la ficha duplicada de %s.', coalesce(nullif(p_nombre_otro, ''), 'otro contacto')),
    jsonb_build_object(
      'accion', 'union',
      'movidos', v_movidos,
      'campos_completados', (select coalesce(jsonb_agg(k), '[]'::jsonb) from jsonb_object_keys(v_c) k),
      'otro', jsonb_build_object(
        'id', v_otro.id, 'nombre', v_otro.nombre, 'apellidos', v_otro.apellidos,
        'email', v_otro.email, 'telefono', v_otro.telefono, 'empresa', v_otro.empresa,
        'origen', v_otro.origen, 'ghl_id', v_otro.ghl_id, 'creado', v_otro.created_at
      )
    ),
    p_autor
  );

  return v_movidos;
end $$;

revoke all on function public.crm_unir_contactos(uuid, uuid, jsonb, text, text) from public, anon, authenticated;
grant execute on function public.crm_unir_contactos(uuid, uuid, jsonb, text, text) to service_role;
