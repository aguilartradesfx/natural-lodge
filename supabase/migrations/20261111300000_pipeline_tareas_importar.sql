-- Paquete 3: Pipeline + Tareas + Importar.
-- Aditiva e idempotente: se puede correr varias veces sin duplicar nada.

-- ── Notas de la oportunidad ──────────────────────────────────────
-- La hoja de la oportunidad tiene un campo de notas libres (qué se habló, qué falta).
alter table public.oportunidades add column if not exists notas text;

-- ── Segundo pipeline: ventas directas a huéspedes ────────────────
-- El pipeline importado de GHL es de alianzas con agencias (B2B). Las consultas de
-- huéspedes que llegan por WhatsApp, Instagram o la web se siguen en uno propio,
-- vacío al empezar.
insert into public.pipelines (nombre, descripcion, orden)
select 'Ventas directas (huéspedes)',
       'Consultas de huéspedes que escriben directo (WhatsApp, Instagram, sitio web) hasta que reservan.',
       1
 where not exists (select 1 from public.pipelines where nombre = 'Ventas directas (huéspedes)');

with p as (
  select id from public.pipelines where nombre = 'Ventas directas (huéspedes)' limit 1
), etapas(nombre, orden, color, tipo) as (
  values
    ('Consulta nueva',     0, '#E7F0F6', 'abierta'),
    ('Cotización enviada', 1, '#FDF1DC', 'abierta'),
    ('Negociando',         2, '#F3E8FD', 'abierta'),
    ('Reservó',            3, '#EEF8D6', 'ganada'),
    ('No reservó',         4, '#F0F1EC', 'perdida')
)
insert into public.pipeline_etapas (pipeline_id, nombre, orden, color, tipo)
select p.id, e.nombre, e.orden, e.color, e.tipo
  from p cross join etapas e
 where not exists (
   select 1 from public.pipeline_etapas x where x.pipeline_id = p.id and x.nombre = e.nombre
 );

-- ── Campos del importador que no tenían dónde ir ─────────────────
-- Los archivos de prospectos traen sitio web y provincia/estado; GHL los guardaba en
-- campos estándar, el CRM propio no tiene columnas para eso.
insert into public.campos_personalizados (clave, nombre, tipo, orden)
values ('sitio_web', 'Sitio web', 'url', 800),
       ('provincia', 'Provincia / estado', 'texto', 850)
on conflict (clave) do nothing;

-- ── Índice para el tablero de tareas ─────────────────────────────
create index if not exists tareas_hechas_idx on public.tareas (hecha_at desc) where hecha;
