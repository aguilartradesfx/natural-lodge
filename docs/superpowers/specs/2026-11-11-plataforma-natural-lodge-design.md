# Plataforma propia de Natural Lodge (reemplazo de GoHighLevel)

Fecha: 11 de noviembre de 2026. Pedido de Alejandro: "Eliminé GHL de la ecuación. Hay que crear una plataforma completa para Natural Lodge: jalar todo lo que había en GHL, el dashboard del CRM, las automatizaciones, los contactos, el pipeline, todo, con el estilo gráfico del dashboard de EcoViva. Zernio ya tiene Instagram y Facebook; mañana se conectan dos líneas de WhatsApp. Todas las pestañas que puedan ser relevantes, aunque digan Próximamente." Segunda tanda: publicaciones (subir y programar), "comenta X" configurable (qué pasa cuando alguien comenta, cuál es el comentario, a cuáles posts aplica), reseñas y Business Profile con una IA que se puede prender y apagar para contestar reseñas, y pulir el agente de IA de respuestas.

## Qué ya está hecho (base)

- **Datos**: migraciones `supabase/migrations/20261111000000_plataforma_crm.sql`, `20261111010000_redes_y_resenas.sql`, `20261111020000_conteos_panel.sql`, ya aplicadas. Tablas: `equipo`, `campos_personalizados`, `contactos`, `contacto_canales`, `actividades` (+ vista `crm_bandeja`), `pipelines`, `pipeline_etapas`, `oportunidades`, `tareas`, `plantillas`, `automatizaciones`, `automatizacion_ejecuciones`, `automatizacion_inscripciones`, `ajustes`, `notificaciones`, `zernio_eventos`, `redes_publicaciones`, `reglas_comentarios`, `resenas`; `reservas_orbe.contacto_id`; rpc `crm_conteos()`. Buckets: `crm-adjuntos` (privado), `redes-medios` (público).
- **Importación de GHL hecha**: 1.502 contactos (huesped 83, agencia 520, resto prospecto), 17.232 actividades (mensajes de WhatsApp/Instagram/Messenger/SMS/correo, comentarios, notas, reservas), 520 oportunidades en el pipeline "Travel Agency Partnerships" (8 etapas), 8 personas del equipo, 16 campos personalizados (valores en `contactos.campos` por `clave`), 10 plantillas de correo con HTML (inglés, variables estilo GHL `{{contact.first_name}}`), 15 automatizaciones sembradas (apagadas) a partir de los 18 workflows, 85 reservas de Orbe enlazadas. Respaldo crudo en `backups/ghl/2026-11-12T02-28-11/` (no se versiona). Script: `scripts/importar-ghl.mts`.
- **Núcleo compartido** (no lo reescribas; si necesitás algo más, agregalo en un archivo tuyo):
  - `lib/crm/tipos.ts` — tipos de todas las tablas.
  - `lib/crm/contactos.ts` — `normalizarTelefono`, `normalizarEmail`, `nombreCompleto`, `partirNombre`, `obtenerContacto`, `buscarExistente`, `registrarLead` (dedup correo→teléfono, nunca pisa datos), `registrarActividad`, `agregarEtiquetas`, `quitarEtiquetas`, `notificar` (campana del panel), `ErrorCrm`.
  - `lib/crm/panel.ts` — `requirePanel()` (páginas: redirige a /login), `requireApi()` (rutas: 401 JSON), `errorJson(e)`, `cuerpoJson(req)`. Devuelven `{ user, autor, db }` con `db` = cliente service role.
  - `lib/crm/conteos.ts`, `app/api/panel/conteos/route.ts` — conteos del menú y avisos.
  - `lib/ajustes.ts` — `leerAjuste`/`guardarAjuste` con claves tipadas (`bot_canales`, `resenas_ia`, `avisos_equipo`). Si necesitás una clave nueva, agregala ahí (es el único archivo compartido que se puede ampliar, solo agregando).
  - `lib/zernio/cliente.ts` — `zernio(ruta, init)` (fetch con la llave, lanza `ErrorZernio`), `cuentasZernio()`, `cuentasDe(plataforma)`, `firmaZernioValida`.
  - `app/api/webhooks/zernio/route.ts` — webhook único: firma, guarda en `zernio_eventos`, deduplica y reparte a `lib/zernio/mensajes.ts`, `lib/zernio/cuentas.ts`, `lib/redes/comentarios.ts`, `lib/resenas/eventos.ts`, `lib/redes/publicaciones.ts` (hoy son esqueletos con la firma definida).
  - `lib/bot/atender.ts` — `atenderConBot(turno)`: el contrato entre la bandeja y el asistente (esqueleto).
- **Visual**: `components/panel/disenio.tsx` (tokens y recetas de EcoViva: `COLOR`, `TARJETA`, `TARJETA_OSCURA`, `ETIQUETA`, `TITULO_TARJETA`, `NUMERO_GRANDE`, `BOTON_OSCURO/CLARO/LIMA`, `SEGMENTO_CONTENEDOR`, `segmento()`, `EncabezadoEscritorio`, `Delta`, `Sparkline`, `ChipPronto`, `ChipEstado`, `TONO`, `TarjetaIndicador`, `saludo()`, `fechaSobretitulo()` y las recetas del teléfono `M_*`, `EncabezadoMovil`, `SegmentoMovil`, `pildoraMovil`, `VacioMovil`), `components/panel/comun.tsx` (formatos de fecha/dinero/teléfono, `ChipTipo`, `Avatar`, `Hoja` (diálogo Radix), `Campo`, `CLASE_INPUT`, `CLASE_BOTON_*`, `api()` (fetch JSON que lanza con el mensaje del servidor), `PastillasFiltro`, `AvisoFlotante`, `Cargando`, `Vacio`, `ErrorCaja`), `components/panel/Estructura.tsx` (barra lateral, barra superior, teléfono; `usePanel()` da conteos/avisos/email/recargar), `components/panel/navegacion.ts` (menú y páginas Próximamente). `app/(panel)/layout.tsx` envuelve todo.
- Paleta: `slate-*` y `emerald-*` de Tailwind ya están remapeados a los grises cálidos y oliva de EcoViva (app/globals.css). Letra Geist.

## Referencia visual: EcoViva

El panel de EcoViva está en `/Users/alejandro/Documents/Visual Studio Code/Ecoviva` (Vite + React Router, React 18). Guías: `docs/diseno-panel-escritorio.md` y `docs/diseno-panel-movil.md`. Pantallas: `src/components/admin/crm/*` (Resumen, ContactosLista, FichaContacto, Pipeline, Tareas, Bandeja, Conversacion, Plantillas, PlantillaEnvio, NuevoContacto), `src/components/admin/redes/*`, `BotPromptManager`, `BotTester`, `UsersManager`. Su API: `api/admin/crm.ts`, `api/_lib/crm/*.ts` (zernio.ts tiene toda la bandeja por Zernio, comentarios con IA, sincronización), `src/lib/crmApi.ts`.

**Portar = copiar el lenguaje visual y la experiencia**, adaptando: React Router → `next/link`, `useRouter`/`usePathname`/`useSearchParams`/`useParams` de `next/navigation`; rutas sin prefijo (`/contactos/<id>`); datos del lodge en vez de lotes/proyectos; y nuestra API. Cada pantalla tiene marcado de escritorio (`lg:`) y de teléfono (`max-lg:` o `lg:hidden`), como EcoViva.

## Arquitectura y convenciones

- **Next.js 16.2** (App Router). Leer `node_modules/next/dist/docs/` antes de usar APIs que no conozcas: `params`/`searchParams` son Promise, `middleware` ahora es `proxy.ts`, `after()` de `next/server` para trabajo después de responder.
- **Páginas**: `app/(panel)/<seccion>/page.tsx`, Server Components que llaman `requirePanel()` y leen con el `db` (service role) — directo o vía funciones en `lib/<dominio>/*.ts` — y pasan los datos a componentes cliente en `components/<dominio>/*`. `export const dynamic = 'force-dynamic'`. Metadata con `title`.
- **Mutaciones**: rutas `app/api/<dominio>/**/route.ts` con `requireApi()`, `cuerpoJson()`, `errorJson()`. Validar entrada; errores de usuario con `ErrorCrm('datos', 'mensaje claro en español')`. Supabase-js no lanza: siempre revisar `{ error }`. El cliente usa `api()` de comun.tsx y luego `router.refresh()`.
- **Textos**: español de Costa Rica con voseo suave como el resto del panel ("Escribí", "Probá"), claros, sin jerga técnica. Nunca inventar datos: si algo no existe, estado vacío honesto o "Próximamente".
- **Zona horaria**: America/Costa_Rica para "hoy", "vencida", check-in.
- **Tests**: vitest (`npx vitest run <archivos>`). Probar la lógica pura (mapeos, decisiones, armado de payloads de Zernio). No hay tests de componentes.
- **Verificación**: `npx tsc --noEmit -p .` limpio en tus archivos. Servidor de desarrollo corriendo en http://localhost:3200 (no lo reinicies). Capturas con sesión: `npx playwright screenshot --channel chrome --load-storage=<sesion> --viewport-size=1440,900 --wait-for-timeout=4000 http://localhost:3200/<ruta> <archivo.png>` (la sesión la genera `node scripts/sesion-dev.mjs aguilartradesfx@gmail.com <archivo.json>`). Mirá tus capturas en escritorio (1440×900) y teléfono (390×844).

## Reglas de seguridad (producción compartida)

La base de Supabase y las cuentas de Zernio son las de producción.

1. **No enviar nada real**: ni mensajes, ni correos, ni comentarios, ni respuestas a reseñas, ni publicaciones. No registrar webhooks en Zernio, no crear automatizaciones de comentarios en Zernio. Las llamadas GET a Zernio para leer están bien. Todo lo que envía queda detrás de una acción explícita del usuario en el panel o de un interruptor apagado por defecto.
2. **No desplegar, no hacer commits** (Alejandro decide).
3. **Base de datos**: cambios de esquema solo con una migración NUEVA, aditiva e idempotente, con tu prefijo de fecha (abajo), aplicada con la Management API (`SUPABASE_ACCESS_TOKEN`, proyecto `lxbfwzwaodotdstkknpv`, `POST https://api.supabase.com/v1/projects/<ref>/database/query` con `{query}`). No borrar ni modificar datos importados; si creás datos de prueba, borralos al terminar.
4. **Archivos**: tocá solo los de tu paquete. Los compartidos de arriba son de lectura (salvo `lib/ajustes.ts`, solo agregando). Si necesitás un cambio en un compartido, hacé tu propia pieza y avisalo en tu reporte.
5. No mover ni borrar los cambios sin commit del chatbot (`app/api/chatbot/route.ts`, `lib/chatbot-message.ts`, `lib/media.ts`, `lib/attachment-kind.ts`).

## Paquetes

| # | Paquete | Rutas | Prefijo de migración |
|---|---|---|---|
| 1 | Inicio + Reservas | `/`, `/reservas`, `/reservas/[id]` | `20261111100000` |
| 2 | Contactos + Ficha + Usuarios | `/contactos`, `/contactos/[id]`, `/usuarios` | `20261111200000` |
| 3 | Pipeline + Tareas + Importar | `/pipeline`, `/tareas`, `/importar` | `20261111300000` |
| 4 | Bandeja + mensajería Zernio + Conexiones | `/bandeja`, `/bandeja/[id]`, `/conexiones` | `20261111400000` |
| 5 | Asistente IA (bot en Zernio, pulido, Agentes/Probar/Revisión, Manual) | `/bot`, `/bot/probar`, `/revision`, `/guia` | `20261111500000` |
| 6 | Automatizaciones + Plantillas + crons + Orbe + correo | `/automatizaciones`, `/automatizaciones/[clave]`, `/plantillas` | `20261111600000` |
| 7 | Redes + Publicaciones | `/redes`, `/redes/[canal]`, `/publicaciones` | `20261111700000` |
| 8 | Comenta y recibe + Reseñas | `/comentarios`, `/resenas` | `20261111800000` |

Contratos entre paquetes:
- 4 → 5: después de guardar un mensaje entrante, `lib/zernio/mensajes.ts` llama `atenderConBot({ db, contacto, canal, actividadId, conversacionId, cuentaId })` sin bloquear. El paquete 5 decide si contesta y envía. Para enviar, el paquete 4 expone en `lib/zernio/enviar.ts`: `enviarMensajeZernio({ db, contactoId, canal, texto, autor, conversacionId?, cuentaId?, adjuntos? })` → registra la actividad saliente y devuelve el id. El paquete 5 lo importa (si todavía no existe cuando lo necesitás, creá la firma y coordiná por el reporte: el paquete 4 es el dueño).
- 4 → 8: `comment.received` va a `lib/redes/comentarios.ts` (paquete 8). Para crear/ubicar al contacto del comentarista, el paquete 8 usa `registrarLead` y `contacto_canales` (externo_id = id del autor en la red).
- 6 ← todos: las automatizaciones se disparan llamando `dispararAutomatizacion(db, clave, contexto)` de `lib/automatizaciones/motor.ts` (paquete 6 lo crea). Hasta que exista, nadie más la llama.
- Esqueletos ya creados con su firma (el dueño los implementa, los demás solo importan): `lib/zernio/enviar.ts` (`enviarMensajeZernio`, dueño 4), `lib/automatizaciones/motor.ts` (`dispararAutomatizacion`, dueño 6), `lib/correo/eventos.ts` (`procesarEventoCorreo` para `email.*`, dueño 6), `lib/bot/atender.ts` (dueño 5) y los handlers del webhook (dueños 4, 7 y 8). No cambies la firma exportada de un esqueleto ajeno; si te hace falta otra cosa, pedila en tu reporte.
- Correo entrante: si algún día llega un `message.received` de un buzón de correo, el paquete 4 lo guarda como actividad `correo` entrante y nada más; el paquete 6 detecta las respuestas de la secuencia mirando esas actividades y los eventos `email.*`.
- Bot pausado: `contactos.bot_pausado_hasta` > ahora ⇒ el bot no contesta. Lo pone la bandeja cuando alguien del equipo escribe (12 h por defecto) y se puede reanudar desde la ficha o la bandeja.
- Envío por WhatsApp fuera de la ventana de 24 h: solo con plantilla aprobada (Zernio). WhatsApp todavía no está conectado (mañana; dos líneas = dos cuentas de Zernio).
- Correo saliente: todavía no hay buzón conectado. El paquete 6 crea `lib/correo.ts` con `enviarCorreo()` que usa Zernio Email si hay una cuenta de correo conectada, si no Resend (`RESEND_API_KEY`), si no lanza `ErrorCrm('conexion', …)`.
