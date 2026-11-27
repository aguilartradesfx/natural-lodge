-- ════════════════════════════════════════════════════════════════
-- Plataforma propia de Natural Lodge: CRM, bandeja, pipeline, tareas,
-- automatizaciones y plantillas. Reemplaza a GoHighLevel.
--
-- Todo lo que vivía en GHL (contactos, conversaciones, oportunidades,
-- notas, tareas, campos personalizados, plantillas de correo y la lista
-- de workflows) se importa acá con scripts/importar-ghl.ts, a partir del
-- respaldo de scripts/ghl-backup.mjs. Los mensajes nuevos de WhatsApp,
-- Instagram y Facebook entran por Zernio (/api/webhooks/zernio).
--
-- Igual que el resto del proyecto: RLS activado y SIN políticas. Solo el
-- service role (rutas del servidor) lee y escribe. El panel pide los datos
-- a sus propias rutas, nunca a Supabase con la llave pública.
--
-- Idempotente: se puede correr dos veces.
-- ════════════════════════════════════════════════════════════════

create extension if not exists pgcrypto;

create or replace function public.crm_set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

-- ── Equipo ───────────────────────────────────────────────────────
-- Las personas que atienden. Pueden tener o no usuario del panel
-- (auth_user_id): los 8 usuarios de GHL se importan para que las
-- asignaciones y el historial conserven el nombre.
create table if not exists public.equipo (
  id            uuid primary key default gen_random_uuid(),
  auth_user_id  uuid unique references auth.users(id) on delete set null,
  nombre        text not null,
  email         text unique,
  telefono      text,
  rol           text not null default 'agente' check (rol in ('admin','agente','solo_lectura')),
  color         text,
  activo        boolean not null default true,
  -- Recibe los avisos de escalamiento del bot (WhatsApp/correo/panel).
  recibe_avisos boolean not null default false,
  ghl_id        text unique,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

drop trigger if exists equipo_updated_at on public.equipo;
create trigger equipo_updated_at before update on public.equipo
  for each row execute function public.crm_set_updated_at();

-- ── Campos personalizados ────────────────────────────────────────
-- Definiciones. Los valores viven en contactos.campos (jsonb) bajo `clave`.
create table if not exists public.campos_personalizados (
  id         uuid primary key default gen_random_uuid(),
  clave      text not null unique,
  nombre     text not null,
  tipo       text not null default 'texto'
               check (tipo in ('texto','texto_largo','numero','moneda','fecha','lista','url')),
  opciones   jsonb not null default '[]'::jsonb,
  orden      integer not null default 0,
  ghl_id     text unique,
  created_at timestamptz not null default now()
);

-- ── Contactos ────────────────────────────────────────────────────
-- Teléfono y correo NO son únicos a propósito: muchos asesores de agencias
-- comparten el teléfono de la agencia, y GHL tenía allowDuplicateContact.
-- La deduplicación vive en el código (lib/crm/contactos.ts).
create table if not exists public.contactos (
  id                 uuid primary key default gen_random_uuid(),
  nombre             text,
  apellidos          text,
  telefono           text,                 -- E.164 (+50685470437)
  email              text,                 -- minúsculas (trigger)
  empresa            text,                 -- agencia / empresa
  tipo               text not null default 'prospecto'
                       check (tipo in ('huesped','prospecto','agencia','proveedor','otro')),
  idioma             text,                 -- es, en, …
  pais               text,
  ciudad             text,
  -- whatsapp, instagram, messenger, comentario, web, orbe, importado_ghl,
  -- importado_archivo, manual, referido… (texto libre documentado)
  origen             text not null default 'manual',
  atribucion         jsonb not null default '{}'::jsonb,
  campos             jsonb not null default '{}'::jsonb,
  etiquetas          text[] not null default '{}',
  responsable_id     uuid references public.equipo(id) on delete set null,
  foto_url           text,
  -- No contactar (correos y mensajes masivos/automáticos).
  dnd                boolean not null default false,
  -- El bot no le contesta a esta persona hasta esta fecha (alguien del
  -- equipo tomó la conversación). null = el bot puede contestar.
  bot_pausado_hasta  timestamptz,
  bot_pausado_por    text,
  -- Bandeja: la última vez que alguien del equipo la abrió y si se archivó.
  bandeja_leida_at   timestamptz,
  bandeja_archivada  boolean not null default false,
  ultimo_contacto_at timestamptz,
  ultimo_entrante_at timestamptz,
  ghl_id             text unique,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);

create index if not exists contactos_telefono_idx on public.contactos (telefono);
create index if not exists contactos_email_idx    on public.contactos (email);
create index if not exists contactos_ultimo_idx   on public.contactos (ultimo_contacto_at desc nulls last);
create index if not exists contactos_creado_idx   on public.contactos (created_at desc);
create index if not exists contactos_tipo_idx     on public.contactos (tipo);
create index if not exists contactos_etiquetas_idx on public.contactos using gin (etiquetas);

create or replace function public.contactos_normalizar()
returns trigger language plpgsql as $$
begin
  new.email     = nullif(lower(trim(coalesce(new.email, ''))), '');
  new.telefono  = nullif(trim(coalesce(new.telefono, '')), '');
  new.nombre    = nullif(trim(coalesce(new.nombre, '')), '');
  new.apellidos = nullif(trim(coalesce(new.apellidos, '')), '');
  new.empresa   = nullif(trim(coalesce(new.empresa, '')), '');
  return new;
end $$;

drop trigger if exists contactos_normalizar on public.contactos;
create trigger contactos_normalizar before insert or update on public.contactos
  for each row execute function public.contactos_normalizar();

drop trigger if exists contactos_updated_at on public.contactos;
create trigger contactos_updated_at before update on public.contactos
  for each row execute function public.crm_set_updated_at();

-- ── Canales de cada contacto (Zernio) ────────────────────────────
-- Una fila por persona y canal: con esto se responde por la conversación
-- correcta. `cuenta_id` distingue las dos líneas de WhatsApp.
create table if not exists public.contacto_canales (
  id                 uuid primary key default gen_random_uuid(),
  contacto_id        uuid not null references public.contactos(id) on delete cascade,
  canal              text not null check (canal in ('whatsapp','instagram','messenger','correo','sms')),
  proveedor          text not null default 'zernio' check (proveedor in ('zernio','ghl')),
  externo_id         text not null,          -- id del participante en la red
  conversacion_id    text,                   -- id de la conversación en Zernio
  cuenta_id          text,                   -- accountId de Zernio (línea / página)
  nombre             text,
  usuario            text,                   -- @usuario de Instagram
  foto               text,
  ultimo_entrante_at timestamptz,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  unique (proveedor, canal, externo_id)
);

create index if not exists contacto_canales_contacto_idx on public.contacto_canales (contacto_id);
create index if not exists contacto_canales_conv_idx on public.contacto_canales (conversacion_id);

drop trigger if exists contacto_canales_updated_at on public.contacto_canales;
create trigger contacto_canales_updated_at before update on public.contacto_canales
  for each row execute function public.crm_set_updated_at();

-- ── Historial (actividades) ──────────────────────────────────────
-- Mensajes, notas, llamadas, comentarios, reservas, cambios de etapa…
-- Todo lo que le pasó a un contacto, en orden.
create table if not exists public.actividades (
  id          uuid primary key default gen_random_uuid(),
  contacto_id uuid not null references public.contactos(id) on delete cascade,
  tipo        text not null
                check (tipo in ('nota','llamada','whatsapp','instagram','messenger','sms','correo',
                                'comentario','resena','reserva','cita','formulario','cambio_etapa',
                                'tarea','automatizacion','sistema')),
  direccion   text check (direccion in ('entrante','saliente')),
  contenido   text,
  datos       jsonb not null default '{}'::jsonb,   -- adjuntos, canal, cuenta, ids de origen
  -- correo de quien lo hizo, 'bot', 'sistema', 'ghl', 'automatizacion', 'zernio'
  autor       text,
  externo_id  text unique,                          -- 'ghl:<id>', 'zernio:<id>'… no duplicar
  ocurrio_at  timestamptz not null default now(),
  created_at  timestamptz not null default now()
);

create index if not exists actividades_contacto_idx on public.actividades (contacto_id, ocurrio_at desc);
create index if not exists actividades_mensajes_idx on public.actividades (ocurrio_at desc)
  where tipo in ('whatsapp','instagram','messenger','sms','correo','comentario');

-- La fecha del último contacto se mantiene sola; nunca va hacia atrás
-- (importar historial viejo no la pisa).
create or replace function public.actividades_tocar_contacto()
returns trigger language plpgsql as $$
begin
  if new.tipo not in ('sistema','cambio_etapa','tarea','automatizacion') then
    update public.contactos
       set ultimo_contacto_at = greatest(coalesce(ultimo_contacto_at, new.ocurrio_at), new.ocurrio_at),
           ultimo_entrante_at = case
             when new.direccion = 'entrante'
               then greatest(coalesce(ultimo_entrante_at, new.ocurrio_at), new.ocurrio_at)
             else ultimo_entrante_at end,
           -- Un mensaje nuevo de la persona saca la conversación del archivo.
           bandeja_archivada = case when new.direccion = 'entrante' then false else bandeja_archivada end
     where id = new.contacto_id;
  end if;
  return new;
end $$;

drop trigger if exists actividades_tocar_contacto on public.actividades;
create trigger actividades_tocar_contacto after insert on public.actividades
  for each row execute function public.actividades_tocar_contacto();

-- Bandeja: el último mensaje de cada contacto.
create or replace view public.crm_bandeja with (security_invoker = true) as
select distinct on (a.contacto_id)
       a.contacto_id, a.id as actividad_id, a.tipo, a.direccion, a.contenido, a.autor, a.ocurrio_at
  from public.actividades a
 where a.tipo in ('whatsapp','instagram','messenger','sms','correo')
 order by a.contacto_id, a.ocurrio_at desc;

revoke all on public.crm_bandeja from anon, authenticated;

-- ── Pipelines ────────────────────────────────────────────────────
create table if not exists public.pipelines (
  id          uuid primary key default gen_random_uuid(),
  nombre      text not null,
  descripcion text,
  orden       integer not null default 0,
  activo      boolean not null default true,
  ghl_id      text unique,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

drop trigger if exists pipelines_updated_at on public.pipelines;
create trigger pipelines_updated_at before update on public.pipelines
  for each row execute function public.crm_set_updated_at();

create table if not exists public.pipeline_etapas (
  id           uuid primary key default gen_random_uuid(),
  pipeline_id  uuid not null references public.pipelines(id) on delete cascade,
  nombre       text not null,
  orden        integer not null default 0,
  color        text,
  probabilidad integer check (probabilidad between 0 and 100),
  -- Una etapa "ganada" o "perdida" cierra la oportunidad al mover la tarjeta.
  tipo         text not null default 'abierta' check (tipo in ('abierta','ganada','perdida')),
  ghl_id       text unique,
  created_at   timestamptz not null default now()
);

create index if not exists pipeline_etapas_pipeline_idx on public.pipeline_etapas (pipeline_id, orden);

create table if not exists public.oportunidades (
  id                uuid primary key default gen_random_uuid(),
  pipeline_id       uuid not null references public.pipelines(id) on delete cascade,
  etapa_id          uuid not null references public.pipeline_etapas(id) on delete restrict,
  contacto_id       uuid references public.contactos(id) on delete cascade,
  nombre            text not null,
  valor             numeric(14,2),
  moneda            text not null default 'USD',
  estado            text not null default 'abierta' check (estado in ('abierta','ganada','perdida','abandonada')),
  responsable_id    uuid references public.equipo(id) on delete set null,
  fuente            text,
  cierre_estimado   date,
  motivo_perdida    text,
  orden             double precision not null default 0,   -- posición dentro de la columna
  etapa_cambiada_at timestamptz not null default now(),
  ghl_id            text unique,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

create index if not exists oportunidades_tablero_idx on public.oportunidades (pipeline_id, etapa_id, orden);
create index if not exists oportunidades_contacto_idx on public.oportunidades (contacto_id);

drop trigger if exists oportunidades_updated_at on public.oportunidades;
create trigger oportunidades_updated_at before update on public.oportunidades
  for each row execute function public.crm_set_updated_at();

-- ── Tareas ───────────────────────────────────────────────────────
create table if not exists public.tareas (
  id             uuid primary key default gen_random_uuid(),
  contacto_id    uuid references public.contactos(id) on delete cascade,
  oportunidad_id uuid references public.oportunidades(id) on delete set null,
  titulo         text not null,
  notas          text,
  vence_at       timestamptz,
  prioridad      text not null default 'normal' check (prioridad in ('baja','normal','alta')),
  hecha          boolean not null default false,
  hecha_at       timestamptz,
  responsable_id uuid references public.equipo(id) on delete set null,
  creada_por     text not null default 'sistema',
  externo_id     text unique,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

create index if not exists tareas_pendientes_idx on public.tareas (vence_at) where not hecha;
create index if not exists tareas_contacto_idx   on public.tareas (contacto_id);

drop trigger if exists tareas_updated_at on public.tareas;
create trigger tareas_updated_at before update on public.tareas
  for each row execute function public.crm_set_updated_at();

-- ── Reservas (Orbe) enlazadas al contacto ────────────────────────
alter table public.reservas_orbe add column if not exists contacto_id uuid references public.contactos(id) on delete set null;
create index if not exists reservas_orbe_contacto_idx on public.reservas_orbe (contacto_id);

-- ── Plantillas (correo y WhatsApp) ───────────────────────────────
create table if not exists public.plantillas (
  id          uuid primary key default gen_random_uuid(),
  canal       text not null check (canal in ('correo','whatsapp','mensaje')),
  nombre      text not null,
  categoria   text not null default 'general' check (categoria in ('huesped','prospeccion','general','equipo')),
  idioma      text not null default 'es',
  asunto      text,                     -- correo
  cuerpo      text not null default '', -- HTML (correo) o texto con {{variables}}
  -- WhatsApp: estado de aprobación de Meta y nombre de la plantilla en Zernio.
  estado      text not null default 'lista' check (estado in ('lista','borrador','pendiente','aprobada','rechazada')),
  externo_id  text,
  ghl_id      text unique,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

drop trigger if exists plantillas_updated_at on public.plantillas;
create trigger plantillas_updated_at before update on public.plantillas
  for each row execute function public.crm_set_updated_at();

-- ── Automatizaciones ─────────────────────────────────────────────
-- Cada fila es una automatización que el código sabe correr (lib/automatizaciones),
-- identificada por `clave`. La tabla guarda si está encendida y su configuración
-- (mensajes, plantillas, esperas), para cambiarla desde el panel sin deploy.
create table if not exists public.automatizaciones (
  id                  uuid primary key default gen_random_uuid(),
  clave               text not null unique,
  nombre              text not null,
  descripcion         text,
  categoria           text not null default 'general'
                        check (categoria in ('reservas','prospeccion','redes','bot','equipo','general')),
  disparador          text not null,      -- descripción legible del disparador
  config              jsonb not null default '{}'::jsonb,
  activa              boolean not null default false,
  -- Lo que hace falta conectar para que pueda correr ('whatsapp','correo').
  requiere            text[] not null default '{}',
  ghl_workflow_id     text,
  ghl_nombre          text,
  ejecuciones         integer not null default 0,
  ultima_ejecucion_at timestamptz,
  orden               integer not null default 0,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);

drop trigger if exists automatizaciones_updated_at on public.automatizaciones;
create trigger automatizaciones_updated_at before update on public.automatizaciones
  for each row execute function public.crm_set_updated_at();

create table if not exists public.automatizacion_ejecuciones (
  id                 uuid primary key default gen_random_uuid(),
  automatizacion_id  uuid not null references public.automatizaciones(id) on delete cascade,
  contacto_id        uuid references public.contactos(id) on delete set null,
  estado             text not null check (estado in ('ok','error','omitida')),
  detalle            text,
  datos              jsonb not null default '{}'::jsonb,
  -- Evita repetir un paso: p. ej. 'checkin_manana:<reserva>'.
  clave_unica        text unique,
  created_at         timestamptz not null default now()
);

create index if not exists automatizacion_ejecuciones_idx on public.automatizacion_ejecuciones (automatizacion_id, created_at desc);

-- Secuencias (p. ej. los 4 correos de prospección): en qué paso va cada contacto.
create table if not exists public.automatizacion_inscripciones (
  id                uuid primary key default gen_random_uuid(),
  automatizacion_id uuid not null references public.automatizaciones(id) on delete cascade,
  contacto_id       uuid not null references public.contactos(id) on delete cascade,
  oportunidad_id    uuid references public.oportunidades(id) on delete set null,
  paso              integer not null default 0,
  proximo_at        timestamptz,
  estado            text not null default 'activa' check (estado in ('activa','completada','detenida','error')),
  motivo            text,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

create unique index if not exists automatizacion_inscripciones_activa_idx
  on public.automatizacion_inscripciones (automatizacion_id, contacto_id) where estado = 'activa';
create index if not exists automatizacion_inscripciones_cola_idx
  on public.automatizacion_inscripciones (proximo_at) where estado = 'activa';

drop trigger if exists automatizacion_inscripciones_updated_at on public.automatizacion_inscripciones;
create trigger automatizacion_inscripciones_updated_at before update on public.automatizacion_inscripciones
  for each row execute function public.crm_set_updated_at();

-- ── Ajustes del panel (clave → valor) ────────────────────────────
-- Interruptores y configuración que se cambian sin deploy: canales en los que
-- contesta el bot, IA de reseñas, etc.
create table if not exists public.ajustes (
  clave       text primary key,
  valor       jsonb not null,
  updated_by  text,
  updated_at  timestamptz not null default now()
);

-- ── Avisos para el equipo (campana del panel) ────────────────────
create table if not exists public.notificaciones (
  id          uuid primary key default gen_random_uuid(),
  tipo        text not null,              -- escalamiento, comentario, resena, error, sistema…
  titulo      text not null,
  cuerpo      text,
  enlace      text,                       -- ruta del panel
  contacto_id uuid references public.contactos(id) on delete cascade,
  leida       boolean not null default false,
  created_at  timestamptz not null default now()
);

create index if not exists notificaciones_pendientes_idx on public.notificaciones (created_at desc) where not leida;

-- ── Eventos crudos de Zernio (idempotencia y depuración) ─────────
create table if not exists public.zernio_eventos (
  id           uuid primary key default gen_random_uuid(),
  evento_id    text unique,
  tipo         text,
  payload      jsonb not null,
  estado       text not null default 'recibido' check (estado in ('recibido','procesado','ignorado','duplicado','error')),
  error        text,
  recibido_at  timestamptz not null default now(),
  procesado_at timestamptz
);

create index if not exists zernio_eventos_recibido_idx on public.zernio_eventos (recibido_at desc);

-- ── Adjuntos de mensajes: bucket PRIVADO ─────────────────────────
-- Meta borra los adjuntos después de un tiempo: se bajan apenas llegan.
-- El panel los abre con enlaces firmados.
insert into storage.buckets (id, name, public, file_size_limit)
values ('crm-adjuntos', 'crm-adjuntos', false, 52428800)
on conflict (id) do update set public = false, file_size_limit = 52428800;

-- ── RLS: solo el service role ────────────────────────────────────
alter table public.equipo                        enable row level security;
alter table public.campos_personalizados         enable row level security;
alter table public.contactos                     enable row level security;
alter table public.contacto_canales              enable row level security;
alter table public.actividades                   enable row level security;
alter table public.pipelines                     enable row level security;
alter table public.pipeline_etapas               enable row level security;
alter table public.oportunidades                 enable row level security;
alter table public.tareas                        enable row level security;
alter table public.plantillas                    enable row level security;
alter table public.automatizaciones              enable row level security;
alter table public.automatizacion_ejecuciones    enable row level security;
alter table public.automatizacion_inscripciones  enable row level security;
alter table public.ajustes                       enable row level security;
alter table public.notificaciones                enable row level security;
alter table public.zernio_eventos                enable row level security;
