-- ════════════════════════════════════════════════════════════════
-- Paquete 1 · Inicio + Reservas.
--
-- Dos funciones de solo lectura que arman, en una sola llamada cada una,
-- los agregados del resumen del día (rpc inicio_resumen) y de la pantalla
-- de reservas (rpc reservas_resumen): series diarias, conteos por canal,
-- llegadas, salidas y huéspedes en casa.
--
-- "Hoy" es la fecha de Costa Rica (UTC−6 fijo, sin horario de verano).
-- Las reservas de prueba (agente_origen con test/mock/demo, o códigos
-- TEST-/MOCK-/DEMO-) no cuentan en los indicadores; las canceladas tampoco.
-- La misma regla vive en lib/reservas/estadia.ts (esPrueba, canalReserva).
--
-- Igual que crm_conteos: security definer, solo el service role la llama.
-- Aditiva e idempotente: se puede correr dos veces.
-- ════════════════════════════════════════════════════════════════

-- ── Resumen del día ──────────────────────────────────────────────
create or replace function public.inicio_resumen()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  with lim as (
    select h.hoy, (h.hoy::timestamp at time zone 'America/Costa_Rica') as hoy_ini
      from (select (now() at time zone 'America/Costa_Rica')::date as hoy) h
  ),
  dias as (
    select (lim.hoy - g)::date as dia from lim, generate_series(0, 29) as g
  ),
  -- Mensajes de conversación de los últimos 60 días (30 + los 30 anteriores, para comparar).
  msgs as (
    select (a.ocurrio_at at time zone 'America/Costa_Rica')::date as dia,
           a.tipo, a.direccion, a.contacto_id, a.autor
      from public.actividades a, lim
     where a.tipo in ('whatsapp','instagram','messenger','sms','correo')
       and a.ocurrio_at >= lim.hoy_ini - interval '59 days'
  ),
  nuevos as (
    select (c.created_at at time zone 'America/Costa_Rica')::date as dia
      from public.contactos c, lim
     where c.created_at >= lim.hoy_ini - interval '29 days'
  )
  select jsonb_build_object(
    'hoy', (select hoy from lim),

    -- Mensajes entrantes por día, 30 días (el último es hoy), con ceros.
    'serie_entrantes', (
      select coalesce(jsonb_agg(jsonb_build_object('dia', d.dia, 'n', coalesce(m.n, 0)) order by d.dia), '[]'::jsonb)
        from dias d
        left join (select dia, count(*) as n from msgs where direccion = 'entrante' group by dia) m on m.dia = d.dia
    ),
    'entrantes_prev_30', (
      select count(*) from msgs, lim where direccion = 'entrante' and dia < lim.hoy - 29
    ),
    'personas_hoy', (
      select count(distinct contacto_id) from msgs, lim where direccion = 'entrante' and dia = lim.hoy
    ),
    'personas_30d', (
      select count(distinct contacto_id) from msgs, lim where direccion = 'entrante' and dia >= lim.hoy - 29
    ),

    -- Por canal, 30 días: recibidos y enviados.
    'por_canal', (
      select coalesce(jsonb_agg(jsonb_build_object('canal', tipo, 'entrantes', ent, 'salientes', sal) order by ent desc, sal desc), '[]'::jsonb)
        from (
          select tipo,
                 count(*) filter (where direccion = 'entrante') as ent,
                 count(*) filter (where direccion = 'saliente') as sal
            from msgs, lim
           where dia >= lim.hoy - 29
           group by tipo
        ) t
    ),

    -- Contactos nuevos por día, 30 días.
    'serie_contactos', (
      select coalesce(jsonb_agg(jsonb_build_object('dia', d.dia, 'n', coalesce(n.n, 0)) order by d.dia), '[]'::jsonb)
        from dias d
        left join (select dia, count(*) as n from nuevos group by dia) n on n.dia = d.dia
    ),
    'contactos_total', (select count(*) from public.contactos),

    -- El asistente IA: respuestas (actividades del bot) y escalamientos.
    'bot_serie', (
      select coalesce(jsonb_agg(jsonb_build_object('dia', d.dia, 'n', coalesce(m.n, 0)) order by d.dia), '[]'::jsonb)
        from dias d
        left join (select dia, count(*) as n from msgs where autor = 'bot' group by dia) m on m.dia = d.dia
       where d.dia >= (select hoy from lim) - 13
    ),
    'bot_conversaciones_7d', (
      select count(distinct contacto_id) from msgs, lim where autor = 'bot' and dia >= lim.hoy - 6
    ),
    'bot_ultima_at', (
      select max(a.ocurrio_at) from public.actividades a where a.autor = 'bot'
    ),
    'escalamientos_7d', (
      select count(*) from public.chatbot_logs l, lim
       where l.created_at >= lim.hoy_ini - interval '6 days'
         and (l.transferir_a_ventas is true or l.agente_usado = 'escalamiento')
    ),
    'escalamientos_prev_7d', (
      select count(*) from public.chatbot_logs l, lim
       where l.created_at >= lim.hoy_ini - interval '13 days'
         and l.created_at < lim.hoy_ini - interval '6 days'
         and (l.transferir_a_ventas is true or l.agente_usado = 'escalamiento')
    ),

    -- Bandeja: quién espera respuesta (misma regla que crm_conteos).
    'bandeja', (
      select count(*) from public.crm_bandeja b
        join public.contactos c on c.id = b.contacto_id
       where b.direccion = 'entrante' and not c.bandeja_archivada
    ),
    'esperan', (
      select coalesce(jsonb_agg(to_jsonb(x) order by x.ocurrio_at desc), '[]'::jsonb)
        from (
          select b.contacto_id, b.tipo, b.contenido, b.ocurrio_at,
                 c.nombre, c.apellidos, c.empresa, c.telefono, c.email, c.foto_url, c.tipo as tipo_contacto
            from public.crm_bandeja b
            join public.contactos c on c.id = b.contacto_id
           where b.direccion = 'entrante' and not c.bandeja_archivada
           order by b.ocurrio_at desc
           limit 6
        ) x
    ),

    -- Tareas.
    'tareas_vencidas', (
      select count(*) from public.tareas, lim where not hecha and vence_at < lim.hoy_ini
    ),
    'tareas_hoy', (
      select count(*) from public.tareas, lim
       where not hecha and vence_at >= lim.hoy_ini and vence_at < lim.hoy_ini + interval '1 day'
    ),
    'tareas_pendientes', (select count(*) from public.tareas where not hecha),

    -- Oportunidades B2B.
    'oportunidades_abiertas', (select count(*) from public.oportunidades where estado = 'abierta'),
    'oportunidades_valor', (select coalesce(sum(valor), 0) from public.oportunidades where estado = 'abierta'),
    'oportunidades_con_valor', (select count(*) from public.oportunidades where estado = 'abierta' and valor is not null and valor > 0),
    'oportunidades_nuevas_30d', (
      select count(*) from public.oportunidades, lim where created_at >= lim.hoy_ini - interval '29 days'
    ),
    'oportunidades_nuevas_prev_30d', (
      select count(*) from public.oportunidades, lim
       where created_at >= lim.hoy_ini - interval '59 days' and created_at < lim.hoy_ini - interval '29 days'
    )
  );
$$;

revoke all on function public.inicio_resumen() from public, anon, authenticated;
grant execute on function public.inicio_resumen() to service_role;

-- ── Reservas ─────────────────────────────────────────────────────
create or replace function public.reservas_resumen()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  with lim as (
    select (now() at time zone 'America/Costa_Rica')::date as hoy
  ),
  r as (
    select x.*,
           (x.check_in  at time zone 'America/Costa_Rica')::date as din,
           (x.check_out at time zone 'America/Costa_Rica')::date as dout,
           coalesce(x.estado, '') = 'Cancel' as cancelada,
           (coalesce(x.agente_origen, '') ~* '(test|mock|demo)'
             or coalesce(x.id_reserva_principal, '') ~* '^(test|mock|demo)-') as prueba,
           case
             when x.email ilike '%@guest.booking.com' then 'booking'
             when x.email ilike '%expediapartnercentral.com' then 'expedia'
             when x.tipo_canal_venta = '7' then 'web'
             when x.tipo_canal_venta = '1' then 'gds'
             when x.tipo_canal_venta = '2' then 'ota'
             else 'otro'
           end as canal,
           coalesce(x.adultos, 0) + coalesce(x.ninos, 0) as personas,
           greatest(coalesce(x.cantidad_habitaciones, 1), 1) as habitaciones
      from public.reservas_orbe x
  ),
  -- Las que cuentan para los indicadores: con fechas, no canceladas, no de prueba.
  act as (
    select r.* from r where not cancelada and not prueba and din is not null and dout is not null
  ),
  mes as (
    select date_trunc('month', lim.hoy)::date as ini,
           (date_trunc('month', lim.hoy) + interval '1 month')::date as fin,
           (date_trunc('month', lim.hoy) - interval '1 month')::date as ini_prev
      from lim
  )
  select jsonb_build_object(
    'hoy', (select hoy from lim),

    'llegan_hoy',        (select count(*) from act, lim where din = lim.hoy),
    'personas_llegan',   (select coalesce(sum(personas), 0) from act, lim where din = lim.hoy),
    'se_van_hoy',        (select count(*) from act, lim where dout = lim.hoy and din < lim.hoy),
    'personas_se_van',   (select coalesce(sum(personas), 0) from act, lim where dout = lim.hoy and din < lim.hoy),
    'se_quedan',         (select count(*) from act, lim where din < lim.hoy and dout > lim.hoy),
    -- Duermen en el lodge esta noche: llegaron antes o llegan hoy, y se van después de hoy.
    'en_casa',           (select count(*) from act, lim where din <= lim.hoy and dout > lim.hoy),
    'personas_en_casa',  (select coalesce(sum(personas), 0) from act, lim where din <= lim.hoy and dout > lim.hoy),
    'habitaciones_en_casa', (select coalesce(sum(habitaciones), 0) from act, lim where din <= lim.hoy and dout > lim.hoy),

    'llegadas_7d',       (select count(*) from act, lim where din >= lim.hoy and din <= lim.hoy + 6),
    'personas_7d',       (select coalesce(sum(personas), 0) from act, lim where din >= lim.hoy and din <= lim.hoy + 6),
    'llegadas_prev_7d',  (select count(*) from act, lim where din >= lim.hoy - 7 and din < lim.hoy),
    'serie_llegadas', (
      select coalesce(jsonb_agg(jsonb_build_object('dia', d.dia, 'n', coalesce(a.n, 0)) order by d.dia), '[]'::jsonb)
        from (select (lim.hoy + g)::date as dia from lim, generate_series(0, 6) as g) d
        left join (select din, count(*) as n from act group by din) a on a.din = d.dia
    ),

    -- Llegadas del mes en curso y del anterior (por fecha de check-in).
    'mes', (
      select jsonb_build_object(
        'inicio', mes.ini,
        'reservas', count(act.id),
        'noches', coalesce(sum((dout - din) * habitaciones), 0),
        'personas', coalesce(sum(personas), 0),
        'valor', coalesce(sum(monto_total) filter (where coalesce(moneda, 'USD') = 'USD'), 0)
      )
        from mes left join act on act.din >= mes.ini and act.din < mes.fin
       group by mes.ini
    ),
    'mes_anterior', (
      select jsonb_build_object(
        'inicio', mes.ini_prev,
        'reservas', count(act.id),
        'noches', coalesce(sum((dout - din) * habitaciones), 0),
        'personas', coalesce(sum(personas), 0),
        'valor', coalesce(sum(monto_total) filter (where coalesce(moneda, 'USD') = 'USD'), 0)
      )
        from mes left join act on act.din >= mes.ini_prev and act.din < mes.ini
       group by mes.ini_prev
    ),

    -- Lo reservado por mes de llegada: el anterior, el actual y los cuatro siguientes.
    'meses', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'mes', to_char(m.ini, 'YYYY-MM'),
               'reservas', coalesce(a.n, 0),
               'noches', coalesce(a.noches, 0),
               'valor', coalesce(a.valor, 0)) order by m.ini), '[]'::jsonb)
        from (
          select (date_trunc('month', lim.hoy) + make_interval(months => g))::date as ini
            from lim, generate_series(-1, 4) as g
        ) m
        left join (
          select date_trunc('month', din)::date as ini,
                 count(*) as n,
                 sum((dout - din) * habitaciones) as noches,
                 sum(monto_total) filter (where coalesce(moneda, 'USD') = 'USD') as valor
            from act group by 1
        ) a on a.ini = m.ini
    ),

    -- De dónde vienen (todas las reservas activas que no son de prueba).
    'canales', (
      select coalesce(jsonb_agg(jsonb_build_object('canal', canal, 'reservas', n, 'valor', valor) order by n desc, canal), '[]'::jsonb)
        from (
          select canal, count(*) as n,
                 coalesce(sum(monto_total) filter (where coalesce(moneda, 'USD') = 'USD'), 0) as valor
            from act group by canal
        ) c
    ),

    -- Cuántas hay en cada vista de /reservas (incluye las de prueba, que se ven marcadas).
    'vistas', (
      select jsonb_build_object(
        'hoy',        count(*) filter (where not cancelada and din <= lim.hoy and dout >= lim.hoy),
        'proximas',   count(*) filter (where not cancelada and din > lim.hoy),
        'pasadas',    count(*) filter (where not cancelada and dout < lim.hoy),
        'canceladas', count(*) filter (where cancelada),
        'todas',      count(*)
      )
        from r, lim
    )
  );
$$;

revoke all on function public.reservas_resumen() from public, anon, authenticated;
grant execute on function public.reservas_resumen() to service_role;

-- La ficha de una reserva busca lo que corrieron las automatizaciones para ella.
create index if not exists automatizacion_ejecuciones_reserva_idx
  on public.automatizacion_ejecuciones ((datos->>'reserva_id'));
