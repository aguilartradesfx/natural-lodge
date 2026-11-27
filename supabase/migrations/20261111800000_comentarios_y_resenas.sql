-- ════════════════════════════════════════════════════════════════
-- "Comenta y recibe" y Reseñas (paquete 8). Aditiva e idempotente.
--
-- reglas_comentarios:
--   variantes_dm     → variaciones del DM que la IA propone y el equipo edita;
--                      Zernio las rota (dmMessageVariations, hasta 5).
--   sincronizada_at  → última vez que la regla se mandó a Zernio con éxito.
--   sync_error       → por qué falló la última sincronización (null si salió bien).
--
-- resenas:
--   eliminada_at     → Google dejó de devolver la reseña (review.deleted). La fila
--                      queda con estado 'ignorada' para no contarla como pendiente.
--
-- Borrador "Avistamiento": la regla de GHL de la dinámica Big Day Caño Negro
-- (mayo 2026), replicada a partir de los comentarios importados: palabra
-- "avistamiento", Instagram, las dos publicaciones del Big Day y la etiqueta
-- bigday_insta. Queda APAGADA y sin sincronizar; el texto del DM lo escribe el
-- equipo antes de activarla.
-- ════════════════════════════════════════════════════════════════

alter table public.reglas_comentarios add column if not exists variantes_dm    text[] not null default '{}';
alter table public.reglas_comentarios add column if not exists sincronizada_at timestamptz;
alter table public.reglas_comentarios add column if not exists sync_error      text;

alter table public.resenas add column if not exists eliminada_at timestamptz;

create index if not exists resenas_publicada_idx on public.resenas (publicada_at desc);

insert into public.reglas_comentarios
  (nombre, palabras_clave, coincidencia, plataformas, alcance, publicaciones,
   respuestas_publicas, mensaje_privado, boton, acciones, activa, creada_por)
select
  'Avistamiento',
  '{avistamiento}',
  'contiene',
  '{instagram}',
  'especificas',
  '[
    {"platform":"instagram","accountId":"6af4b1507d0307ebf8dbd7a2","platformPostId":"18123512986711750",
     "permalink":"https://www.instagram.com/p/DYDpH5mjiwW/",
     "preview":"🐦🌿 BIG DAY CAÑO NEGRO · Viví el birding donde cada avistamiento cuenta",
     "fecha":"2026-05-08T00:05:14.000Z"},
    {"platform":"instagram","accountId":"6af4b1507d0307ebf8dbd7a2","platformPostId":"17947016148171151",
     "permalink":"https://www.instagram.com/p/DYIKyDqEU2Y/",
     "preview":"🐦🌿 BIG DAY CAÑO NEGRO · Viví el birding donde cada avistamiento cuenta",
     "fecha":"2026-05-09T18:16:18.000Z"}
  ]'::jsonb,
  '{}',
  null,
  null,
  '{"etiquetas":["bigday_insta"],"avisar_equipo":false,"crear_tarea":false,"ia_personaliza":false}'::jsonb,
  false,
  'importado_ghl'
where not exists (select 1 from public.reglas_comentarios where nombre = 'Avistamiento');
