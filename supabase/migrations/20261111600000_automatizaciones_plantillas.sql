-- ════════════════════════════════════════════════════════════════
-- Paquete 6: automatizaciones, plantillas, revisión diaria, Orbe y correo.
--
--  - automatizacion_sumar_ejecucion(): suma una ejecución sin carreras.
--  - Dos automatizaciones nuevas, APAGADAS: "Pedir una reseña en Google" y
--    "Conversación sin respuesta".
--  - La plantilla de correo "Pedir reseña" (editable en /plantillas).
--
-- Aditiva e idempotente: se puede correr dos veces y no toca lo importado.
-- ════════════════════════════════════════════════════════════════

create or replace function public.automatizacion_sumar_ejecucion(p_id uuid)
returns void language sql security definer set search_path = public as $$
  update public.automatizaciones
     set ejecuciones = ejecuciones + 1,
         ultima_ejecucion_at = now()
   where id = p_id;
$$;

revoke all on function public.automatizacion_sumar_ejecucion(uuid) from public, anon, authenticated;

-- ── Automatizaciones nuevas (apagadas) ───────────────────────────
insert into public.automatizaciones (clave, nombre, descripcion, categoria, disparador, config, activa, requiere, orden)
values
  ('pedir_resena',
   'Pedir una reseña en Google',
   'Unos días después de la salida, un recordatorio corto para dejar una reseña en Google. Complementa al correo de agradecimiento (que ya trae el enlace) y solo corre con Google Business conectado, para que las reseñas lleguen a Reseñas.',
   'reservas',
   'Pasaron unos días desde el check-out (revisión diaria, 9 a. m.)',
   '{"dias_despues_checkout": 3, "plantilla_correo": "Pedir reseña", "plantilla_whatsapp": null, "enlace_resena": "https://share.google/y7YgMPDyVm0QUVQyr"}'::jsonb,
   false,
   array['correo','google'],
   47),
  ('lead_sin_respuesta',
   'Conversación sin respuesta',
   'Si alguien escribió por WhatsApp, Instagram o Messenger y lleva más de unas horas hábiles sin que nadie le conteste, se crea una tarea para responderle y llega un aviso a la campana.',
   'equipo',
   'Un mensaje lleva más de 4 horas hábiles sin respuesta (revisión diaria, 9 a. m.)',
   '{"horas": 4, "hora_inicio": 7, "hora_fin": 19, "max_dias": 3, "canales": ["whatsapp","instagram","messenger"], "prioridad": "alta"}'::jsonb,
   false,
   array[]::text[],
   21)
on conflict (clave) do nothing;

-- ── Plantilla "Pedir reseña" ─────────────────────────────────────
insert into public.plantillas (canal, nombre, categoria, idioma, asunto, cuerpo, estado)
select 'correo', 'Pedir reseña', 'huesped', 'en', 'How was your stay at Caño Negro?',
$html$<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>How was your stay at Caño Negro?</title>
</head>
<body style="margin:0;padding:0;background:#f4f8ee;">
<table role="presentation" width="100%" border="0" cellspacing="0" cellpadding="0" style="background:#f4f8ee;">
<tr><td align="center" style="padding:24px 12px;">
<table role="presentation" width="600" border="0" cellspacing="0" cellpadding="0" style="width:600px;max-width:600px;background:#ffffff;">
<tr><td style="background:#0f1a0e;padding:32px 40px;text-align:center;">
  <div style="font-family:Georgia,serif;font-size:22px;letter-spacing:0.2em;text-transform:uppercase;color:#c8d4a0;">Caño Negro Lodge</div>
  <div style="font-family:Arial,sans-serif;font-size:10px;letter-spacing:0.3em;text-transform:uppercase;color:#5a7040;margin-top:4px;">Natural Lodge · Costa Rica</div>
</td></tr>
<tr><td style="padding:36px 40px 8px;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.65;color:#1e2d14;">
  <p style="margin:0 0 16px;">Dear {{ contact.first_name | default: "friend" }},</p>
  <p style="margin:0 0 16px;">Thank you again for staying with us at Natural Lodge Caño Negro. We hope you took home a few good memories of the refuge.</p>
  <p style="margin:0 0 24px;">If you have two minutes, a short review on Google means a lot to a small family lodge like ours. It helps other travelers discover Caño Negro.</p>
</td></tr>
<tr><td align="center" style="padding:0 40px 28px;">
  <a href="{{enlace_resena}}" style="display:inline-block;background:#1a2d10;color:#e8ead5;font-family:Arial,Helvetica,sans-serif;font-size:14px;letter-spacing:0.08em;text-transform:uppercase;padding:14px 28px;text-decoration:none;">Leave a Google review</a>
</td></tr>
<tr><td style="padding:0 40px 32px;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.65;color:#1e2d14;">
  <p style="margin:0 0 16px;">If something could have been better, just reply to this email. We read every message.</p>
  <p style="margin:0;">Warm regards,<br>The Natural Lodge Caño Negro Team</p>
</td></tr>
<tr><td style="background:#f0f4ea;padding:18px 40px;font-family:Arial,Helvetica,sans-serif;font-size:11px;line-height:1.6;color:#6b7a5c;text-align:center;">
  Caño Negro, Alajuela, Costa Rica · info@canonegrolodge.com · WhatsApp +506 8547-0437<br>
  You received this email because you stayed at Natural Lodge Caño Negro.
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>$html$,
'lista'
where not exists (select 1 from public.plantillas where canal = 'correo' and nombre = 'Pedir reseña');
