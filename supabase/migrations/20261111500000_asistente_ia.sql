-- Paquete 5: Asistente IA en Zernio.
-- Aditiva e idempotente: se puede correr varias veces.

-- ── chatbot_logs: el registro que lee el ciclo de revisión ───────
-- El bot nuevo guarda acá lo que no tenía columna: el mensaje que disparó el turno y el
-- que salió, cuántos mensajes juntó, el idioma, las herramientas que usó (pasar al
-- equipo, registrar consulta), los tokens (con los leídos de caché) y los errores.
-- contact_id pasa a ser el id del contacto del CRM (uuid como texto); los logs viejos
-- conservan el id de GHL.
alter table public.chatbot_logs add column if not exists detalle jsonb;

-- Anti-bucle (respuestas a la misma persona en los últimos minutos) y estadísticas de /bot.
create index if not exists idx_chatbot_logs_contact_created on public.chatbot_logs (contact_id, created_at desc);
create index if not exists idx_chatbot_logs_created on public.chatbot_logs (created_at desc);

-- Tareas que deja el bot al pasar una conversación al equipo (una abierta por contacto).
create index if not exists tareas_bot_abiertas_idx on public.tareas (contacto_id) where creada_por = 'bot' and not hecha;
