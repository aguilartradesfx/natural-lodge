'use client';

import { useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { Check, CircleAlert, Copy, ExternalLink, Loader2, Mail, RefreshCw, RotateCcw, Webhook, X } from 'lucide-react';
import { api, AvisoFlotante, fechaRelativa, formatoTelefono, Hoja, mensajeError, useAviso, type DatosAviso } from '@/components/panel/comun';
import { BOTON_CLARO, BOTON_LIMA, BOTON_OSCURO, ChipEstado, EncabezadoEscritorio, EncabezadoMovil, M_ETIQUETA, TONO, type Tono } from '@/components/panel/disenio';
import { IconoFacebook, IconoGoogle, IconoInstagram, IconoWhatsapp } from '@/components/bandeja/iconos';
import type { CuentaVista, EstadoWebhook, EventoVista } from '@/lib/bandeja/conexiones';
import type { ResultadoSincronizacion } from '@/lib/zernio/sincronizar';
import type { EstadoCorreo } from '@/lib/correo/estado-reglas';

// Conexiones: las cuentas de Zernio que alimentan la bandeja, las redes y las reseñas, el
// webhook que trae los mensajes en vivo, la sincronización del historial y los últimos eventos
// recibidos (para ver si algo falló y reprocesarlo). El correo no pasa por Zernio: sale y
// entra por Resend (tarjeta Correo).

interface Datos {
  configurado: boolean;
  cuentas: CuentaVista[];
  errorCuentas: string | null;
  webhook: EstadoWebhook;
  eventos: EventoVista[];
  conteoEventos: Record<string, number>;
}

const numero = new Intl.NumberFormat('es-CR');
const TARJETA = 'min-w-0 rounded-[19px] border border-[#E9ECE3] bg-white p-[17px] lg:rounded-[20px] lg:border-black/[0.04] lg:p-5 lg:shadow-[0_1px_2px_rgba(20,28,16,0.04),0_12px_32px_-18px_rgba(20,28,16,0.18)]';

const ZERNIO_PANEL = 'https://zernio.com/dashboard';
const RESEND_PANEL = 'https://resend.com/domains';

function estadoCuenta(c: CuentaVista): { tono: Tono; texto: string } {
  if (c.necesitaReconexion) return { tono: 'rojo', texto: 'Necesita reconexión' };
  if (!c.activa) return { tono: 'gris', texto: 'Inactiva' };
  return { tono: 'lima', texto: 'Activa' };
}

export function Conexiones({ datos, correo }: { datos: Datos; correo: EstadoCorreo }) {
  const router = useRouter();
  const avisos = useAviso();
  const [aviso, setAviso] = useState<DatosAviso | null>(null);
  const [refrescando, setRefrescando] = useState(false);

  const de = (p: string) => datos.cuentas.filter((c) => c.plataforma === p);
  const conocidas = new Set(['instagram', 'facebook', 'whatsapp', 'googlebusiness', 'google', 'gmail', 'microsoft', 'outlook', 'imap']);
  const otras = datos.cuentas.filter((c) => !conocidas.has(c.plataforma));
  const whatsapp = de('whatsapp');

  function refrescar() {
    setRefrescando(true);
    router.refresh();
    window.setTimeout(() => setRefrescando(false), 1200);
  }

  const accionRefrescar = (
    <button type="button" onClick={refrescar} className={BOTON_CLARO} disabled={refrescando}>
      <RefreshCw className={`h-4 w-4 ${refrescando ? 'animate-spin' : ''}`} aria-hidden />
      Actualizar
    </button>
  );

  return (
    <div>
      <EncabezadoMovil sobretitulo="Sistema" titulo="Conexiones" bajada="Redes, WhatsApp, correo y Google" />
      <EncabezadoEscritorio
        sobretitulo="Sistema"
        titulo="Conexiones"
        bajada="Las cuentas que alimentan la bandeja, las redes y las reseñas se conectan en Zernio. El correo va por Resend."
        acciones={
          <>
            {accionRefrescar}
            <a href={ZERNIO_PANEL} target="_blank" rel="noreferrer" className={BOTON_OSCURO}>
              Abrir Zernio
              <ExternalLink className="h-4 w-4" aria-hidden />
            </a>
          </>
        }
      />

      {datos.errorCuentas ? (
        <p role="alert" className="mb-4 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-[13px] text-red-700">
          <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          No se pudieron leer las cuentas de Zernio: {datos.errorCuentas}
        </p>
      ) : null}

      <h2 className={`mb-2 px-1 ${M_ETIQUETA} lg:mb-3 lg:text-[11px]`}>Canales</h2>
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2 lg:gap-4 2xl:grid-cols-3">
        <TarjetaCanal
          icono={<IconoInstagram className="h-5 w-5" />}
          tono="text-[#C13584] bg-[#FCEAF3]"
          titulo="Instagram"
          sirve="Mensajes directos y comentarios en la bandeja, publicaciones y métricas."
          cuentas={de('instagram')}
        />
        <TarjetaCanal
          icono={<IconoFacebook className="h-5 w-5" />}
          tono="text-[#1877F2] bg-[#E7F0FD]"
          titulo="Facebook"
          sirve="Messenger y comentarios en la bandeja, reseñas de la página y publicaciones."
          cuentas={de('facebook')}
        />
        <TarjetaWhatsapp cuentas={whatsapp} />
        <TarjetaCanal
          icono={<IconoGoogle className="h-5 w-5" />}
          tono="text-[#2F5D7C] bg-[#E7F0F6]"
          titulo="Google Business Profile"
          sirve="Habilita las reseñas de Google (con respuesta de la IA) y las métricas del perfil: vistas, llamadas y cómo llegar."
          cuentas={de('googlebusiness')}
        />
        <TarjetaCorreo
          correo={correo}
          onCambio={() => router.refresh()}
          onAviso={(t, tono) => setAviso(avisos.crear(t, { tono }))}
        />
        {otras.map((c) => (
          <TarjetaCanal key={c.id} icono={<span className="text-[13px] font-semibold uppercase">{c.plataforma.slice(0, 2)}</span>} tono={TONO.gris} titulo={c.plataforma} sirve="Conectada en Zernio." cuentas={[c]} />
        ))}
      </div>

      <div className="mt-6 grid grid-cols-1 gap-3 lg:mt-8 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] lg:gap-4">
        <TarjetaWebhook webhook={datos.webhook} onCambio={() => router.refresh()} onAviso={(t, tono) => setAviso(avisos.crear(t, { tono }))} />
        <TarjetaSincronizar onListo={(t) => { setAviso(avisos.crear(t)); router.refresh(); }} onError={(t) => setAviso(avisos.crear(t, { tono: 'error' }))} />
      </div>

      <Eventos eventos={datos.eventos} conteo={datos.conteoEventos} onCambio={() => router.refresh()} onAviso={(t, tono) => setAviso(avisos.crear(t, { tono }))} />

      <div className="mt-6 flex gap-2 lg:hidden">
        {accionRefrescar}
      </div>

      <AvisoFlotante aviso={aviso} onCerrar={() => setAviso(null)} />
    </div>
  );
}

function Encabezado({ icono, tono, titulo, derecha }: { icono: ReactNode; tono: string; titulo: string; derecha?: ReactNode }) {
  return (
    <div className="flex items-center gap-3">
      <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${tono}`}>{icono}</span>
      <h3 className="min-w-0 flex-1 truncate text-[15px] font-semibold tracking-[-0.01em] text-[#141613]">{titulo}</h3>
      {derecha}
    </div>
  );
}

function FilaCuenta({ c }: { c: CuentaVista }) {
  const e = estadoCuenta(c);
  return (
    <li className="flex items-center gap-3 rounded-2xl bg-[#F6F7F2] px-3 py-2.5">
      {c.foto ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={c.foto} alt="" className="h-9 w-9 shrink-0 rounded-full object-cover" referrerPolicy="no-referrer" />
      ) : (
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-white text-[12px] font-semibold text-[#3D4238]">{(c.nombre ?? c.usuario ?? '?').charAt(0).toUpperCase()}</span>
      )}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[13.5px] font-medium text-[#141613]">{c.nombre ?? c.usuario ?? c.telefono ?? c.id}</span>
        <span className="block truncate text-[12px] text-[#7C8176]">
          {[c.usuario ? `@${c.usuario}` : null, c.telefono ? formatoTelefono(c.telefono) : null, c.seguidores !== null ? `${numero.format(c.seguidores)} seguidores` : null].filter(Boolean).join(' · ')}
        </span>
      </span>
      <ChipEstado tono={e.tono}>{e.texto}</ChipEstado>
      {c.url ? (
        <a href={c.url} target="_blank" rel="noreferrer" aria-label="Abrir el perfil" className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-[#7C8176] hover:bg-white hover:text-[#141613]">
          <ExternalLink className="h-3.5 w-3.5" />
        </a>
      ) : null}
    </li>
  );
}

function TarjetaCanal({ icono, tono, titulo, sirve, cuentas }: { icono: ReactNode; tono: string; titulo: string; sirve: string; cuentas: CuentaVista[] }) {
  const conectada = cuentas.length > 0;
  return (
    <section className={TARJETA}>
      <Encabezado icono={icono} tono={tono} titulo={titulo} derecha={conectada ? null : <ChipEstado tono="gris">Sin conectar</ChipEstado>} />
      <p className="mt-3 text-[12.5px] leading-snug text-[#7C8176]">{sirve}</p>
      {conectada ? (
        <ul className="mt-3 space-y-2">
          {cuentas.map((c) => (
            <FilaCuenta key={c.id} c={c} />
          ))}
        </ul>
      ) : (
        <a href={ZERNIO_PANEL} target="_blank" rel="noreferrer" className="mt-3 inline-flex items-center gap-1 text-[12.5px] font-medium text-[#4A6B17] hover:underline">
          Conectar en Zernio
          <ExternalLink className="h-3.5 w-3.5" aria-hidden />
        </a>
      )}
    </section>
  );
}

function FilaEstado({ ok, titulo, detalle }: { ok: boolean; titulo: string; detalle: string }) {
  return (
    <li className="flex items-start gap-3 rounded-2xl bg-[#F6F7F2] px-3 py-2.5">
      <span className={`mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full ${ok ? 'bg-[#C6F36B] text-[#141613]' : 'bg-amber-100 text-amber-700'}`}>
        {ok ? <Check className="h-3 w-3" aria-hidden /> : <CircleAlert className="h-3 w-3" aria-hidden />}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[13px] font-medium text-[#141613]">{titulo}</span>
        <span className="block break-words text-[12px] leading-snug text-[#7C8176]">{detalle}</span>
      </span>
    </li>
  );
}

function TarjetaCorreo({ correo, onCambio, onAviso }: { correo: EstadoCorreo; onCambio: () => void; onAviso: (t: string, tono?: 'ok' | 'error') => void }) {
  const [activando, setActivando] = useState(false);

  async function recibirAca() {
    setActivando(true);
    try {
      await api('/api/correo/recepcion', { method: 'POST' });
      onAviso('Listo: las respuestas entran al panel y le llega una copia al equipo.');
      onCambio();
    } catch (e) {
      onAviso(mensajeError(e, 'No se pudo cambiar.'), 'error');
    } finally {
      setActivando(false);
    }
  }

  const sale = correo.configurado && !!correo.envio?.verificado;
  const vivo = correo.webhook.activo && correo.secreto;
  const r = correo.recepcion;
  const chip = !sale ? (
    <ChipEstado tono="ambar">Pendiente</ChipEstado>
  ) : correo.respuestasEntran && vivo ? (
    <ChipEstado tono="lima">Activo</ChipEstado>
  ) : (
    <ChipEstado tono="ambar">Falta recibir</ChipEstado>
  );

  const detalleSale = !correo.desde
    ? 'Falta RESEND_FROM en el servidor (Vercel).'
    : !correo.configurado
      ? 'Falta RESEND_API_KEY en el servidor (Vercel).'
      : `${correo.desde} · ${correo.envio ? (correo.envio.verificado ? 'dominio verificado' : 'dominio sin verificar') : 'el dominio no está en Resend'}`;

  const detalleRespuestas = correo.respuestasEntran
    ? `Entran al panel por ${correo.responderA}${correo.copiaA ? ` y le llega una copia a ${correo.copiaA}` : ''}.`
    : r && !r.verificada
      ? `Falta verificar ${r.dominio} (registros DNS abajo). Mientras tanto llegan directo a ${correo.responderA ?? 'la dirección que envía'}.`
      : r
        ? `${r.dominio} ya recibe: falta usarlo como "responder a" (hoy: ${correo.responderA ?? 'ninguno'}).`
        : 'Todavía no hay un dominio para recibir en Resend.';

  const detalleVivo = !correo.secreto
    ? 'Falta RESEND_WEBHOOK_SECRET en el servidor (Vercel).'
    : !correo.webhook.registrado
      ? 'Falta registrar el webhook en Resend.'
      : correo.webhook.faltan.length
        ? `Le faltan eventos: ${correo.webhook.faltan.join(', ')}.`
        : 'Rebotes, quejas de spam y respuestas entran solos.';

  return (
    <section className={TARJETA}>
      <Encabezado icono={<Mail className="h-5 w-5" />} tono="text-[#8A5300] bg-[#FDF1DC]" titulo="Correo" derecha={chip} />
      <p className="mt-3 text-[12.5px] leading-snug text-[#7C8176]">
        Sale y entra por Resend: confirmaciones y recordatorios de reservas, la secuencia a agencias y las respuestas de huéspedes y agencias.
      </p>
      <ul className="mt-3 space-y-2">
        <FilaEstado ok={sale} titulo="Sale desde" detalle={detalleSale} />
        <FilaEstado ok={correo.respuestasEntran} titulo="Respuestas" detalle={detalleRespuestas} />
        <FilaEstado ok={vivo} titulo="Webhook de Resend" detalle={detalleVivo} />
      </ul>

      {r && r.faltan.length ? (
        <div className="mt-3 rounded-2xl border border-dashed border-[#E6D3A8] bg-[#FFFBF2] px-3 py-3">
          <p className="text-[12.5px] font-medium text-[#6B4A00]">Para recibir, agregar en el DNS del dominio (Hostinger):</p>
          <ul className="mt-2 space-y-2">
            {r.faltan.map((f) => (
              <li key={`${f.tipo}-${f.nombre}`} className="rounded-xl bg-white px-3 py-2 text-[12px] text-[#3D4238] ring-1 ring-inset ring-black/[0.05]">
                <span className="font-semibold">{f.tipo}</span> · nombre <code className="break-all">{f.nombre}</code>
                {f.prioridad !== null ? <> · prioridad {f.prioridad}</> : null}
                <code className="mt-1 block break-all text-[11.5px] text-[#7C8176]">{f.valor}</code>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {correo.error ? <p className="mt-3 text-[12px] text-amber-700">No se pudo consultar Resend: {correo.error}</p> : null}

      {r?.verificada && !correo.respuestasEntran ? (
        <button type="button" onClick={recibirAca} disabled={activando} className={`${BOTON_OSCURO} mt-3`}>
          {activando ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Mail className="h-4 w-4" aria-hidden />}
          Recibir las respuestas acá
        </button>
      ) : null}

      <a href={RESEND_PANEL} target="_blank" rel="noreferrer" className="mt-3 inline-flex items-center gap-1 text-[12.5px] font-medium text-[#4A6B17] hover:underline">
        Abrir Resend
        <ExternalLink className="h-3.5 w-3.5" aria-hidden />
      </a>
    </section>
  );
}

function TarjetaWhatsapp({ cuentas }: { cuentas: CuentaVista[] }) {
  const lineas = [0, 1].map((i) => cuentas[i] ?? null);
  return (
    <section className={TARJETA}>
      <Encabezado
        icono={<IconoWhatsapp className="h-5 w-5" />}
        tono="text-[#1F9D55] bg-[#E3F5EA]"
        titulo="WhatsApp"
        derecha={cuentas.length ? null : <ChipEstado tono="ambar">Pendiente</ChipEstado>}
      />
      <p className="mt-3 text-[12.5px] leading-snug text-[#7C8176]">Las dos líneas del lodge. Cada una responde por su número; el asistente y las plantillas salen por la línea de cada conversación.</p>
      <ul className="mt-3 space-y-2">
        {lineas.map((c, i) =>
          c ? (
            <FilaCuenta key={c.id} c={c} />
          ) : (
            <li key={i} className="flex items-center gap-3 rounded-2xl border border-dashed border-[#D9DBD2] px-3 py-2.5">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[#F3F4EF] text-[12px] font-semibold text-[#A3A79C]">{i + 1}</span>
              <span className="min-w-0 flex-1">
                <span className="block text-[13.5px] font-medium text-[#3D4238]">Línea {i + 1}</span>
                <span className="block text-[12px] text-[#A3A79C]">Pendiente de conectar en Zernio</span>
              </span>
            </li>
          ),
        )}
        {cuentas.slice(2).map((c) => (
          <FilaCuenta key={c.id} c={c} />
        ))}
      </ul>
    </section>
  );
}

function Punto({ ok, children }: { ok: boolean; children: ReactNode }) {
  return (
    <li className="flex items-start gap-2 text-[13px] leading-snug">
      <span className={`mt-px grid h-5 w-5 shrink-0 place-items-center rounded-full ${ok ? 'bg-[#C6F36B] text-[#141613]' : 'bg-white/15 text-white'}`}>
        {ok ? <Check className="h-3 w-3" aria-hidden /> : <X className="h-3 w-3" aria-hidden />}
      </span>
      <span className="min-w-0">{children}</span>
    </li>
  );
}

function TarjetaWebhook({ webhook, onCambio, onAviso }: { webhook: EstadoWebhook; onCambio: () => void; onAviso: (t: string, tono?: 'ok' | 'error') => void }) {
  const [confirmar, setConfirmar] = useState(false);
  const [registrando, setRegistrando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiado, setCopiado] = useState(false);
  const r = webhook.registrado;
  const completo = !!r && r.activo && webhook.faltan.length === 0;

  async function registrar() {
    setRegistrando(true);
    setError(null);
    try {
      await api('/api/conexiones/webhook', { method: 'POST' });
      setConfirmar(false);
      onAviso('Webhook registrado: los mensajes nuevos entran solos.');
      onCambio();
    } catch (e) {
      setError(mensajeError(e, 'No se pudo registrar el webhook.'));
    } finally {
      setRegistrando(false);
    }
  }

  async function copiar() {
    try {
      await navigator.clipboard.writeText(webhook.url);
      setCopiado(true);
      window.setTimeout(() => setCopiado(false), 1500);
    } catch {
      onAviso('No se pudo copiar.', 'error');
    }
  }

  return (
    <section className="min-w-0 rounded-[20px] bg-[#123C2D] p-[18px] text-white lg:bg-[#123A2A] lg:p-6">
      <div className="flex items-center gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-white/10 text-[#C6F36B]">
          <Webhook className="h-5 w-5" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[10.5px] font-semibold uppercase tracking-[0.16em] text-white/60">Mensajes en vivo</p>
          <h3 className="text-[17px] font-semibold tracking-[-0.02em]">Webhook de Zernio</h3>
        </div>
        <span className={`inline-flex h-6 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-[12px] font-medium ${completo ? 'bg-[#C6F36B] text-[#141613]' : 'bg-white/10 text-white'}`}>
          <span className={`h-1.5 w-1.5 rounded-full ${completo ? 'bg-[#141613]' : 'bg-amber-300'}`} aria-hidden />
          {completo ? 'Activo' : r ? 'Incompleto' : 'Sin registrar'}
        </span>
      </div>

      <ul className="mt-4 space-y-2">
        <Punto ok={webhook.secreto}>{webhook.secreto ? 'El secreto (ZERNIO_WEBHOOK_SECRET) está puesto en el servidor.' : 'Falta ZERNIO_WEBHOOK_SECRET en las variables del servidor (Vercel).'}</Punto>
        <Punto ok={!!r}>
          {r ? `Zernio ya manda eventos a este panel${r.activo ? '' : ' (pero está desactivado)'}.` : 'Zernio todavía no tiene un webhook hacia este panel.'}
        </Punto>
        {r ? (
          <Punto ok={webhook.faltan.length === 0}>
            {webhook.faltan.length ? `Le faltan ${webhook.faltan.length} eventos: ${webhook.faltan.join(', ')}.` : `Recibe los ${r.eventos.length} eventos que usa el panel.`}
          </Punto>
        ) : null}
      </ul>

      <div className="mt-4 flex items-center gap-2 rounded-xl bg-white/[0.07] px-3 py-2">
        <code className="min-w-0 flex-1 truncate text-[12px] text-white/80">{webhook.url}</code>
        <button type="button" onClick={copiar} aria-label="Copiar la URL" className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-white/70 hover:bg-white/10 hover:text-white">
          {copiado ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
        </button>
      </div>

      {webhook.error ? <p className="mt-3 text-[12px] text-amber-200">No se pudo consultar a Zernio: {webhook.error}</p> : null}
      {webhook.otros.length ? (
        <p className="mt-3 text-[12px] text-white/60">
          Zernio tiene {webhook.otros.length === 1 ? 'otro webhook' : `${webhook.otros.length} webhooks más`}: {webhook.otros.map((w) => w.nombre ?? w.url).join(', ')}.
        </p>
      ) : null}

      <div className="mt-5 flex flex-wrap items-center gap-2">
        {!completo ? (
          <button type="button" onClick={() => setConfirmar(true)} disabled={!webhook.secreto} className={BOTON_LIMA}>
            <Webhook className="h-4 w-4" aria-hidden />
            {r ? 'Actualizar el webhook' : 'Registrar webhook'}
          </button>
        ) : null}
        <p className="text-[12px] leading-snug text-white/60">
          {completo ? 'Los mensajes nuevos entran solos a la bandeja.' : 'Mientras no esté registrado, los mensajes nuevos no entran solos: usá “Sincronizar conversaciones”.'}
        </p>
      </div>

      <Hoja
        abierta={confirmar}
        onCerrar={() => setConfirmar(false)}
        titulo={r ? '¿Actualizar el webhook?' : '¿Registrar el webhook?'}
        descripcion="Zernio empieza a mandar los mensajes reales de los huéspedes a este panel."
        mostrarDescripcion
        pie={
          <div className="flex flex-col gap-2 sm:flex-row-reverse">
            <button type="button" onClick={registrar} disabled={registrando} className={`${BOTON_OSCURO} sm:flex-1`}>
              {registrando ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
              {registrando ? 'Registrando…' : 'Sí, registrar'}
            </button>
            <button type="button" onClick={() => setConfirmar(false)} className={`${BOTON_CLARO} sm:flex-1`}>
              Cancelar
            </button>
          </div>
        }
      >
        <ul className="space-y-2 text-[13px] leading-snug text-[#3D4238]">
          <li>· Cada mensaje de WhatsApp, Instagram y Messenger va a entrar a la bandeja al momento, con aviso en la campana.</li>
          <li>· Si el asistente está encendido para un canal, va a empezar a contestar por ahí.</li>
          <li>· También llegan comentarios, reseñas, publicaciones y avisos de cuentas desconectadas.</li>
          <li className="text-[#7C8176]">URL: {webhook.url}</li>
        </ul>
        {error ? <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-[12.5px] text-red-700">{error}</p> : null}
      </Hoja>
    </section>
  );
}

function TarjetaSincronizar({ onListo, onError }: { onListo: (t: string) => void; onError: (t: string) => void }) {
  const [corriendo, setCorriendo] = useState(false);
  const [resultado, setResultado] = useState<ResultadoSincronizacion | null>(null);

  async function sincronizar() {
    setCorriendo(true);
    try {
      const r = await api<ResultadoSincronizacion>('/api/conexiones/sincronizar', { method: 'POST' });
      setResultado(r);
      onListo(r.guardados ? `${r.guardados} ${r.guardados === 1 ? 'mensaje nuevo' : 'mensajes nuevos'} en la bandeja.` : 'Todo estaba al día.');
    } catch (e) {
      onError(mensajeError(e, 'No se pudo sincronizar.'));
    } finally {
      setCorriendo(false);
    }
  }

  return (
    <section className={TARJETA}>
      <Encabezado icono={<RefreshCw className="h-5 w-5" />} tono={TONO.lima} titulo="Sincronizar conversaciones" />
      <p className="mt-3 text-[12.5px] leading-snug text-[#7C8176]">
        Trae de Zernio las conversaciones recientes y sus mensajes. Sirve al conectar una cuenta y para recuperar algo que no entró. Solo lee: no manda mensajes, no avisa y no despierta al asistente. Lo que ya vino de GHL no se repite.
      </p>
      <button type="button" onClick={sincronizar} disabled={corriendo} className={`${BOTON_OSCURO} mt-4`}>
        {corriendo ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <RefreshCw className="h-4 w-4" aria-hidden />}
        {corriendo ? 'Sincronizando… (puede tardar un par de minutos)' : 'Sincronizar conversaciones'}
      </button>
      {resultado ? (
        <dl className="mt-4 grid grid-cols-2 gap-2 text-[12.5px] sm:grid-cols-4">
          {[
            ['Conversaciones', resultado.conversaciones],
            ['Mensajes nuevos', resultado.guardados],
            ['Ya estaban', resultado.duplicados],
            ['Enlazadas', resultado.enlazadas],
          ].map(([k, v]) => (
            <div key={k as string} className="rounded-xl bg-[#F6F7F2] px-3 py-2">
              <dt className="text-[11px] text-[#7C8176]">{k}</dt>
              <dd className="text-[17px] font-semibold tabular-nums text-[#141613]">{numero.format(v as number)}</dd>
            </div>
          ))}
          {resultado.errores || resultado.incompleta ? (
            <p className="col-span-full text-[12px] text-amber-700">
              {resultado.errores ? `${resultado.errores} conversaciones dieron error. ` : ''}
              {resultado.incompleta ? 'Quedó incompleta por tiempo: volvé a tocar el botón y sigue.' : ''}
            </p>
          ) : null}
        </dl>
      ) : null}
    </section>
  );
}

const TONO_EVENTO: Record<string, Tono> = { procesado: 'lima', ignorado: 'gris', duplicado: 'gris', recibido: 'cielo', error: 'rojo' };
const NOMBRE_EVENTO: Record<string, string> = { procesado: 'Procesado', ignorado: 'Ignorado', duplicado: 'Repetido', recibido: 'En cola', error: 'Error' };

function Eventos({ eventos, conteo, onCambio, onAviso }: { eventos: EventoVista[]; conteo: Record<string, number>; onCambio: () => void; onAviso: (t: string, tono?: 'ok' | 'error') => void }) {
  const [reprocesando, setReprocesando] = useState<string | null>(null);

  async function reprocesar(id: string) {
    setReprocesando(id);
    try {
      const r = await api<{ estado: string; error: string | null }>(`/api/conexiones/eventos/${id}`, { method: 'POST' });
      onAviso(r.estado === 'error' ? `Volvió a fallar: ${r.error ?? ''}` : `Reprocesado: ${NOMBRE_EVENTO[r.estado] ?? r.estado}.`, r.estado === 'error' ? 'error' : 'ok');
      onCambio();
    } catch (e) {
      onAviso(mensajeError(e, 'No se pudo reprocesar.'), 'error');
    } finally {
      setReprocesando(null);
    }
  }

  const total7 = Object.values(conteo).reduce((s, n) => s + n, 0);

  return (
    <section className={`${TARJETA} mt-6 lg:mt-8`}>
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="min-w-0 flex-1 text-[15px] font-semibold tracking-[-0.01em] text-[#141613]">Últimos eventos de Zernio</h3>
        <span className="text-[12px] text-[#7C8176]">
          {total7 ? `${numero.format(total7)} en 7 días${conteo.error ? ` · ${conteo.error} con error` : ''}` : 'Ninguno en 7 días'}
        </span>
      </div>
      {eventos.length === 0 ? (
        <p className="mt-3 rounded-2xl border border-dashed border-[#E6E7E0] px-4 py-8 text-center text-[13px] text-[#7C8176]">
          Todavía no llegó ningún evento. Aparecen acá cuando el webhook esté registrado.
        </p>
      ) : (
        <ul className="mt-3 divide-y divide-[#F0F1EB]">
          {eventos.map((e) => (
            <li key={e.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5">
              <code className="w-[150px] shrink-0 truncate text-[12px] text-[#3D4238]">{e.tipo ?? '—'}</code>
              <span className="min-w-0 flex-1 truncate text-[12.5px] text-[#7C8176]">{e.resumen ?? ''}</span>
              <span className="shrink-0 text-[11.5px] text-[#A3A79C]">{fechaRelativa(e.recibido_at)}</span>
              <ChipEstado tono={TONO_EVENTO[e.estado] ?? 'gris'}>{NOMBRE_EVENTO[e.estado] ?? e.estado}</ChipEstado>
              {e.estado === 'error' || e.estado === 'recibido' ? (
                <button
                  type="button"
                  onClick={() => reprocesar(e.id)}
                  disabled={reprocesando === e.id}
                  className="inline-flex h-8 shrink-0 items-center gap-1 rounded-full bg-white px-3 text-[12.5px] font-medium text-[#3D4238] ring-1 ring-inset ring-black/[0.08] hover:bg-[#F6F7F2] disabled:opacity-50"
                >
                  {reprocesando === e.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RotateCcw className="h-3.5 w-3.5" />}
                  Reprocesar
                </button>
              ) : null}
              {e.error ? <p className="basis-full break-words rounded-lg bg-red-50 px-2.5 py-1.5 text-[12px] text-red-700">{e.error}</p> : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
