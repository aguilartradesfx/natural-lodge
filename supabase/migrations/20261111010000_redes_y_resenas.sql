-- ════════════════════════════════════════════════════════════════
-- Redes: publicaciones programadas, reglas de "comenta X" y reseñas.
--
-- Zernio publica y programa (POST /v1/posts con scheduledFor), manda el DM
-- de los comentarios con palabra clave (POST /v1/comment-automations) y
-- trae las reseñas de Google Business Profile y Facebook (/v1/inbox/reviews).
-- Estas tablas son la copia del panel: borradores, qué se programó, las
-- acciones del CRM que Zernio no hace (etiquetar, avisar, crear tarea) y el
-- historial de respuestas de la IA.
--
-- RLS activado y sin políticas, como el resto. Idempotente.
-- ════════════════════════════════════════════════════════════════

-- ── Publicaciones ────────────────────────────────────────────────
create table if not exists public.redes_publicaciones (
  id              uuid primary key default gen_random_uuid(),
  titulo          text,                               -- nombre interno
  contenido       text not null default '',           -- texto/caption
  plataformas     text[] not null default '{}',       -- instagram, facebook, googlebusiness…
  cuentas         jsonb not null default '[]'::jsonb, -- [{platform, accountId}]
  medios          jsonb not null default '[]'::jsonb, -- [{url, tipo:'image'|'video', nombre}]
  opciones        jsonb not null default '{}'::jsonb, -- por plataforma: primer comentario, reel/story…
  estado          text not null default 'borrador'
                    check (estado in ('borrador','programada','publicando','publicada','parcial','fallida','cancelada')),
  programada_para timestamptz,
  publicada_at    timestamptz,
  zernio_post_id  text unique,
  resultados      jsonb not null default '{}'::jsonb, -- por plataforma: permalink, error
  error           text,
  creada_por      text,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create index if not exists redes_publicaciones_calendario_idx on public.redes_publicaciones (programada_para);

drop trigger if exists redes_publicaciones_updated_at on public.redes_publicaciones;
create trigger redes_publicaciones_updated_at before update on public.redes_publicaciones
  for each row execute function public.crm_set_updated_at();

-- Las fotos y videos que se suben desde el panel: bucket PÚBLICO (Instagram
-- y Facebook los bajan por URL).
insert into storage.buckets (id, name, public, file_size_limit)
values ('redes-medios', 'redes-medios', true, 524288000)
on conflict (id) do nothing;

-- ── "Comenta X" (reglas de comentarios) ──────────────────────────
-- Una regla: cuando alguien comenta <palabra> en <estas publicaciones>,
-- pasa <esto>. El DM y la respuesta pública los manda Zernio (una
-- automatización por cuenta, ids en zernio_ids); las acciones del CRM las
-- hace /api/webhooks/zernio al recibir comment.received.
create table if not exists public.reglas_comentarios (
  id                 uuid primary key default gen_random_uuid(),
  nombre             text not null,
  palabras_clave     text[] not null default '{}',     -- vacío = cualquier comentario
  coincidencia       text not null default 'contiene' check (coincidencia in ('contiene','exacta')),
  plataformas        text[] not null default '{instagram,facebook}',
  alcance            text not null default 'todas' check (alcance in ('todas','especificas','proximas')),
  publicaciones      jsonb not null default '[]'::jsonb, -- [{platform, accountId, platformPostId, permalink, preview, imagen}]
  respuestas_publicas text[] not null default '{}',     -- se rota entre variantes
  mensaje_privado    text,                              -- DM
  boton              jsonb,                             -- {texto, url}
  -- Acciones del CRM: {etiquetas:[], avisar_equipo:bool, crear_tarea:bool,
  -- pipeline_id, etapa_id, ia_personaliza:bool}
  acciones           jsonb not null default '{}'::jsonb,
  activa             boolean not null default true,
  zernio_ids         jsonb not null default '[]'::jsonb, -- [{accountId, automationId}]
  disparos           integer not null default 0,
  ultimo_disparo_at  timestamptz,
  creada_por         text,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);

drop trigger if exists reglas_comentarios_updated_at on public.reglas_comentarios;
create trigger reglas_comentarios_updated_at before update on public.reglas_comentarios
  for each row execute function public.crm_set_updated_at();

-- ── Reseñas (Google Business Profile y Facebook) ─────────────────
create table if not exists public.resenas (
  id                uuid primary key default gen_random_uuid(),
  zernio_review_id  text not null unique,
  plataforma        text not null,                     -- googlebusiness, facebook
  cuenta_id         text,
  autor             text,
  autor_foto        text,
  calificacion      integer check (calificacion between 1 and 5),
  texto             text,
  publicada_at      timestamptz,
  respuesta         text,
  respondida_at     timestamptz,
  respondida_por    text,                              -- 'ia' o el correo de quien respondió
  -- pendiente → respondida; borrador_ia = la IA propuso y espera aprobación.
  estado            text not null default 'pendiente'
                      check (estado in ('pendiente','borrador_ia','respondida','ignorada')),
  borrador_ia       text,
  contacto_id       uuid references public.contactos(id) on delete set null,
  datos             jsonb not null default '{}'::jsonb,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

create index if not exists resenas_estado_idx on public.resenas (estado, publicada_at desc);

drop trigger if exists resenas_updated_at on public.resenas;
create trigger resenas_updated_at before update on public.resenas
  for each row execute function public.crm_set_updated_at();

alter table public.redes_publicaciones enable row level security;
alter table public.reglas_comentarios  enable row level security;
alter table public.resenas             enable row level security;
