'use client';

import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent as EventoTeclado,
  type RefObject,
} from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Archive,
  ArchiveRestore,
  ArrowDown,
  ArrowUp,
  ArrowUpRight,
  Bot,
  Check,
  CheckCheck,
  ChevronLeft,
  CircleAlert,
  FileText,
  Loader2,
  Mic,
  PanelRight,
  Paperclip,
  Pause,
  Phone,
  Play,
  Send,
} from 'lucide-react';
import { api, Cargando, ErrorCaja, fechaHora, formatoTelefono, horaCorta, mensajeError, CLASE_INPUT, telUrl, whatsappUrl } from '@/components/panel/comun';
import { BOTON_OSCURO, M_BOTON_ICONO, M_ENLACE } from '@/components/panel/disenio';
import {
  agruparPorDia,
  asistentePausado,
  claseArchivo,
  etiquetaAutor,
  etiquetaDia,
  fueraDeVentana,
  fusionarMensajes,
  ladoDe,
  motivoPausaTexto,
  restanteVentana,
} from '@/lib/bandeja/logica';
import type { AdjuntoVista, CanalVista, ContactoConversacion, ConversacionDatos, MensajeVista } from '@/lib/bandeja/tipos';
import { AvatarBandeja, nombreVisible, useBandeja } from './Disposicion';
import { CANAL, IconoCanal } from './iconos';
import { HojaPlantilla } from './PlantillaEnvio';
import { PanelContacto } from './PanelContacto';

// Conversación de la bandeja con un contacto, portada de Conversacion.tsx de EcoViva: solo los
// mensajes (WhatsApp, Instagram, Messenger, SMS, correo y comentarios), el más viejo arriba,
// como un chat. Escritorio: panel derecho de la bandeja con el resumen del contacto al lado.
// Teléfono: pantalla completa encima de todo, con "‹ Bandeja" y el compositor abajo.
//
// Se refresca sola cada 8 s mientras está abierta (lo creado en los últimos minutos, para
// recoger también los adjuntos y transcripciones que se guardan un momento después).

const REFRESCO_MS = 8_000;
/** Los adjuntos privados vienen firmados por 1 hora: antes de eso se recarga todo. */
const RENOVAR_FIRMAS_MS = 40 * 60_000;
const UMBRAL_FONDO_PX = 72;

const ms = (iso: string | null | undefined) => (iso ? Date.parse(iso) : NaN);

function usaTeclaEnter(): boolean {
  return typeof window !== 'undefined' && window.matchMedia('(pointer: fine)').matches;
}

/** En el teléfono el chat ocupa exactamente el área visible (con el teclado abierto también). */
function useAreaVisible(raiz: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const escritorio = window.matchMedia('(min-width: 1024px)');
    const vv = window.visualViewport;
    const html = document.documentElement;
    const antes = { body: document.body.style.overflow, html: html.style.overflow };
    let activo = false;
    const ajustar = () => {
      const el = raiz.current;
      if (!activo || !el || !vv) return;
      el.style.height = `${vv.height}px`;
      el.style.top = `${vv.offsetTop}px`;
    };
    const soltar = () => {
      if (!activo) return;
      activo = false;
      vv?.removeEventListener('resize', ajustar);
      vv?.removeEventListener('scroll', ajustar);
      raiz.current?.style.removeProperty('height');
      raiz.current?.style.removeProperty('top');
      document.body.style.overflow = antes.body;
      html.style.overflow = antes.html;
    };
    const tomar = () => {
      if (activo) return;
      activo = true;
      document.body.style.overflow = 'hidden';
      html.style.overflow = 'hidden';
      vv?.addEventListener('resize', ajustar);
      vv?.addEventListener('scroll', ajustar);
      ajustar();
    };
    const segunPantalla = () => (escritorio.matches ? soltar() : tomar());
    segunPantalla();
    escritorio.addEventListener('change', segunPantalla);
    return () => {
      escritorio.removeEventListener('change', segunPantalla);
      soltar();
    };
  }, [raiz]);
}

type EstadoContacto = Pick<ContactoConversacion, 'bandeja_leida_at' | 'bandeja_archivada' | 'bot_pausado_hasta' | 'bot_pausado_por' | 'ultimo_entrante_at'>;

export function Conversacion({ id, inicial }: { id: string; inicial: ConversacionDatos }) {
  const router = useRouter();
  const bandeja = useBandeja();
  const raiz = useRef<HTMLElement>(null);
  useAreaVisible(raiz);

  const [contacto, setContacto] = useState<ContactoConversacion>(inicial.contacto);
  const [canales, setCanales] = useState<CanalVista[]>(inicial.canales);
  const [mensajes, setMensajes] = useState<MensajeVista[]>(inicial.mensajes);
  const [hayMas, setHayMas] = useState(inicial.hayMas);
  const [cargandoAnt, setCargandoAnt] = useState(false);
  const [errorAnt, setErrorAnt] = useState<string | null>(null);
  const [nuevos, setNuevos] = useState(false);

  const [texto, setTexto] = useState('');
  const [canalElegido, setCanalElegido] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [errorEnvio, setErrorEnvio] = useState<string | null>(null);
  const [plantillaAbierta, setPlantillaAbierta] = useState(false);
  const [ocupado, setOcupado] = useState<null | 'asistente' | 'archivo'>(null);
  const [errorAccion, setErrorAccion] = useState<string | null>(null);
  const [panel, setPanel] = useState<'auto' | 'abierto' | 'cerrado'>('auto');

  const scroller = useRef<HTMLDivElement>(null);
  const contenido = useRef<HTMLDivElement>(null);
  const campo = useRef<HTMLTextAreaElement>(null);
  const pegado = useRef(true);
  const anclaje = useRef<number | null>(null);
  /** Hora de la última consulta del refresco y de la última firma de adjuntos (0 = al abrir). */
  const ultimaConsulta = useRef(0);
  const firmado = useRef(0);
  const vivo = useRef(true);
  const bandejaRef = useRef(bandeja);

  useEffect(() => {
    bandejaRef.current = bandeja;
  });

  useEffect(() => {
    vivo.current = true;
    const ahora = Date.now();
    ultimaConsulta.current = ahora;
    firmado.current = ahora;
    return () => {
      vivo.current = false;
    };
  }, []);

  const equipo = inicial.equipo;

  // ── Leída al abrir y cada vez que entra algo mientras está a la vista ──
  const marcarLeida = useCallback(
    () =>
      api<{ estado: EstadoContacto }>(`/api/bandeja/${id}`, { method: 'POST', body: { accion: 'leer' } })
        .then((r) => {
          if (!vivo.current) return;
          setContacto((c) => ({ ...c, ...r.estado }));
          bandejaRef.current?.actualizarFila(id, { sin_leer: false, bandeja_leida_at: r.estado.bandeja_leida_at });
        })
        .catch(() => {
          /* no es grave: se marca la próxima vez */
        }),
    [id],
  );

  useEffect(() => {
    void marcarLeida();
  }, [marcarLeida]);

  // ── Refresco ──
  const refrescar = useCallback(async () => {
    const renovar = Date.now() - firmado.current > RENOVAR_FIRMAS_MS;
    try {
      if (renovar) {
        const r = await api<ConversacionDatos>(`/api/bandeja/${id}`, { cache: 'no-store' });
        if (!vivo.current) return;
        firmado.current = Date.now();
        setContacto(r.contacto);
        setCanales(r.canales);
        setMensajes((prev) => fusionarMensajes(prev, r.mensajes));
        return;
      }
      const desde = new Date(ultimaConsulta.current - 3 * 60_000).toISOString();
      const inicio = Date.now();
      const r = await api<{ mensajes: MensajeVista[]; contacto: EstadoContacto; canales: CanalVista[] }>(`/api/bandeja/${id}?desde=${encodeURIComponent(desde)}`, { cache: 'no-store' });
      if (!vivo.current) return;
      ultimaConsulta.current = inicio;
      setContacto((c) => ({ ...c, ...r.contacto }));
      setCanales(r.canales);
      let entroAlgo = false;
      setMensajes((prev) => {
        const sig = fusionarMensajes(prev, r.mensajes);
        if (sig !== prev) {
          const vistos = new Set(prev.map((m) => m.id));
          entroAlgo = r.mensajes.some((m) => !vistos.has(m.id) && m.direccion === 'entrante');
        }
        return sig;
      });
      if (entroAlgo && !document.hidden) void marcarLeida();
    } catch {
      /* el próximo refresco lo vuelve a intentar */
    }
  }, [id, marcarLeida]);

  useEffect(() => {
    const t = window.setInterval(() => {
      if (!document.hidden) void refrescar();
    }, REFRESCO_MS);
    const alVolver = () => {
      if (!document.hidden) void refrescar();
    };
    document.addEventListener('visibilitychange', alVolver);
    return () => {
      window.clearInterval(t);
      document.removeEventListener('visibilitychange', alVolver);
    };
  }, [refrescar]);

  // ── Lo que se ve ──
  const grupos = useMemo(() => agruparPorDia(mensajes), [mensajes]);

  const canalPorDefecto = useMemo<CanalVista | null>(() => {
    if (!canales.length) return null;
    // Por defecto se responde por donde escribió de último la persona.
    for (let i = mensajes.length - 1; i >= 0; i--) {
      const m = mensajes[i];
      if (m.direccion !== 'entrante') continue;
      const exacto = canales.find((c) => c.canal === m.tipo && (!m.cuenta || c.cuenta_id === m.cuenta));
      if (exacto) return exacto;
    }
    return [...canales].sort((a, b) => (ms(b.ultimo_entrante_at) || 0) - (ms(a.ultimo_entrante_at) || 0))[0];
  }, [canales, mensajes]);

  const canal = canales.find((c) => c.id === canalElegido) ?? canalPorDefecto;
  const fueraVentana = canal?.canal === 'whatsapp' && fueraDeVentana(canal.ultimo_entrante_at);
  const pausado = asistentePausado(contacto.bot_pausado_hasta);
  const botEncendido = canal ? inicial.botCanales[canal.canal] : canales.some((c) => inicial.botCanales[c.canal]);
  const nombre = nombreVisible(contacto);
  const ultimoTipo = mensajes[mensajes.length - 1]?.tipo ?? null;

  // ── Scroll ──
  const alFinal = useCallback(() => {
    const el = scroller.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, []);

  function alDesplazar() {
    const el = scroller.current;
    if (!el) return;
    const d = el.scrollHeight - el.scrollTop - el.clientHeight;
    pegado.current = d < UMBRAL_FONDO_PX;
    if (pegado.current && nuevos) setNuevos(false);
  }

  const ultimoId = mensajes[mensajes.length - 1]?.id ?? null;
  const ultimoVisto = useRef<string | null>(null);
  const posicionado = useRef(false);
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    if (!posicionado.current) {
      posicionado.current = true;
      ultimoVisto.current = ultimoId;
      alFinal();
      return;
    }
    if (anclaje.current !== null) {
      el.scrollTop = el.scrollHeight - anclaje.current;
      anclaje.current = null;
    } else if (pegado.current) alFinal();
    if (ultimoId !== ultimoVisto.current) {
      const ultimo = mensajes[mensajes.length - 1];
      if (ultimoVisto.current !== null && !pegado.current && ultimo?.direccion === 'entrante') setNuevos(true);
      ultimoVisto.current = ultimoId;
    }
  }, [mensajes, ultimoId, alFinal]);

  // Fotos que cargan o el teclado del teléfono cambian el alto: quien estaba abajo, sigue abajo.
  useEffect(() => {
    const el = scroller.current;
    const dentro = contenido.current;
    if (!el || !dentro || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => {
      if (anclaje.current === null && pegado.current) alFinal();
    });
    ro.observe(el);
    ro.observe(dentro);
    return () => ro.disconnect();
  }, [alFinal]);

  async function cargarAnteriores() {
    const primero = mensajes[0];
    if (cargandoAnt || !primero) return;
    setCargandoAnt(true);
    setErrorAnt(null);
    try {
      const r = await api<{ mensajes: MensajeVista[]; hayMas: boolean }>(`/api/bandeja/${id}?antes=${encodeURIComponent(primero.ocurrio_at)}`, { cache: 'no-store' });
      if (!vivo.current) return;
      const el = scroller.current;
      if (el) anclaje.current = el.scrollHeight - el.scrollTop;
      setMensajes((prev) => fusionarMensajes(prev, r.mensajes));
      setHayMas(r.hayMas);
    } catch (e) {
      if (vivo.current) setErrorAnt(mensajeError(e, 'No se pudieron cargar los mensajes anteriores.'));
    } finally {
      if (vivo.current) setCargandoAnt(false);
    }
  }

  // ── Envío ──
  function sumarEnviados(nuevos: MensajeVista[]) {
    pegado.current = true;
    setMensajes((prev) => fusionarMensajes(prev, nuevos));
    const ultimo = nuevos[nuevos.length - 1];
    if (ultimo) {
      bandeja?.actualizarFila(id, {
        tipo: ultimo.tipo as never,
        direccion: 'saliente',
        contenido: ultimo.contenido,
        autor: ultimo.autor,
        ocurrio_at: ultimo.ocurrio_at,
        sin_leer: false,
      });
    }
    // El servidor pausó al asistente: se ve al instante.
    setContacto((c) => ({ ...c, bot_pausado_hasta: new Date(Date.now() + 12 * 3600_000).toISOString(), bot_pausado_por: 'yo' }));
    void refrescar();
  }

  async function enviar(e?: FormEvent) {
    e?.preventDefault();
    const t = texto.trim();
    if (!t || !canal || enviando) return;
    setEnviando(true);
    setErrorEnvio(null);
    try {
      const r = await api<{ mensajes: MensajeVista[] }>(`/api/bandeja/${id}/enviar`, {
        method: 'POST',
        body: { canal: canal.canal, texto: t, conversacionId: canal.conversacion_id, cuentaId: canal.cuenta_id },
      });
      if (!vivo.current) return;
      setTexto('');
      sumarEnviados(r.mensajes);
      campo.current?.focus();
    } catch (err) {
      if (vivo.current) setErrorEnvio(mensajeError(err, 'No se pudo enviar el mensaje.'));
    } finally {
      if (vivo.current) setEnviando(false);
    }
  }

  async function accion(que: 'pausar' | 'reanudar' | 'archivar' | 'desarchivar') {
    if (ocupado) return;
    setOcupado(que === 'pausar' || que === 'reanudar' ? 'asistente' : 'archivo');
    setErrorAccion(null);
    try {
      const r = await api<{ estado: EstadoContacto }>(`/api/bandeja/${id}`, { method: 'POST', body: { accion: que } });
      if (!vivo.current) return;
      setContacto((c) => ({ ...c, ...r.estado }));
      if (que === 'archivar' || que === 'desarchivar') {
        bandeja?.actualizarFila(id, { bandeja_archivada: r.estado.bandeja_archivada });
        bandeja?.recargarLista();
        if (que === 'archivar') router.push(`/bandeja${bandeja?.busqueda ?? ''}`);
      }
    } catch (err) {
      if (vivo.current) setErrorAccion(mensajeError(err, 'No se pudo hacer el cambio.'));
    } finally {
      if (vivo.current) setOcupado(null);
    }
  }

  const rutaLista = `/bandeja${bandeja?.busqueda ?? ''}`;
  const rutaFicha = `/contactos/${id}`;
  const lineaSub = [canal ? canal.etiqueta : ultimoTipo ? CANAL[ultimoTipo as keyof typeof CANAL]?.label : null, formatoTelefono(contacto.telefono) || contacto.email]
    .filter(Boolean)
    .join(' · ');

  const claseVisibilidadPanel = panel === 'abierto' ? 'flex' : panel === 'cerrado' ? 'hidden' : 'hidden min-[1600px]:flex';
  function alternarPanel() {
    const visible = panel === 'abierto' || (panel === 'auto' && window.matchMedia('(min-width: 1600px)').matches);
    setPanel(visible ? 'cerrado' : 'abierto');
  }

  return (
    <section
      ref={raiz}
      aria-label={`Conversación con ${nombre}`}
      className="fixed inset-x-0 top-0 z-30 flex h-[100dvh] bg-[#EFF0E9] lg:static lg:z-auto lg:h-full lg:gap-5 lg:bg-transparent"
    >
      <div className="flex min-w-0 flex-1 flex-col lg:overflow-hidden lg:rounded-[20px] lg:border lg:border-black/[0.04] lg:bg-white lg:shadow-[0_1px_2px_rgba(20,28,16,0.04),0_12px_32px_-18px_rgba(20,28,16,0.18)]">
        {/* Teléfono */}
        <header className="shrink-0 border-b border-[#E9ECE3] bg-[#EFF0E9] px-3 pb-2 pt-[max(0.25rem,env(safe-area-inset-top))] min-[381px]:px-3.5 sm:px-5 lg:hidden">
          <div className="flex min-h-11 items-center justify-between gap-2">
            <Link href={rutaLista} aria-label="Volver a la bandeja" className="-ml-1 inline-flex min-h-11 items-center gap-1 rounded-xl pl-0.5 pr-2.5 text-[12.5px] font-medium text-[#6F7568] active:bg-black/[0.04]">
              <ChevronLeft className="h-5 w-5" aria-hidden />
              Bandeja
            </Link>
            <BotonAsistente pausado={pausado} encendido={botEncendido} ocupado={ocupado === 'asistente'} onCambiar={() => accion(pausado ? 'reanudar' : 'pausar')} />
          </div>
          <div className="flex items-center gap-2">
            <Link href={rutaFicha} aria-label={`Ver la ficha de ${nombre}`} className="flex min-h-12 min-w-0 flex-1 items-center gap-2.5 rounded-xl py-0.5 pr-1 active:bg-black/[0.04]">
              <AvatarBandeja nombre={contacto} foto={contacto.foto} className="h-[38px] w-[38px]" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[15px] font-semibold leading-tight tracking-[-0.02em] text-[#151914]">{nombre}</span>
                <span className="mt-0.5 flex min-w-0 items-center gap-1 text-[11.5px] text-[#6F7568]">
                  {canal ? <IconoCanal canal={canal.canal} className="h-3.5 w-3.5 shrink-0" /> : null}
                  <span className="truncate">{[canal?.etiqueta, 'ver contacto'].filter(Boolean).join(' · ')}</span>
                </span>
              </span>
            </Link>
            {contacto.telefono ? (
              <a href={telUrl(contacto.telefono)} aria-label={`Llamar a ${nombre}`} className={M_BOTON_ICONO}>
                <Phone className="h-[18px] w-[18px]" aria-hidden />
              </a>
            ) : null}
            <button
              type="button"
              onClick={() => accion(contacto.bandeja_archivada ? 'desarchivar' : 'archivar')}
              disabled={ocupado === 'archivo'}
              aria-label={contacto.bandeja_archivada ? 'Sacar del archivo' : 'Archivar conversación'}
              className={M_BOTON_ICONO}
            >
              {contacto.bandeja_archivada ? <ArchiveRestore className="h-[18px] w-[18px]" aria-hidden /> : <Archive className="h-[18px] w-[18px]" aria-hidden />}
            </button>
          </div>
        </header>

        {/* Escritorio */}
        <header className="hidden shrink-0 items-center gap-2 border-b border-[#EEEFE9] bg-white px-5 py-3.5 lg:flex">
          <Link href={rutaFicha} aria-label={`Ver la ficha de ${nombre}`} className="group -ml-2 flex min-h-11 min-w-0 flex-1 items-center gap-3 rounded-xl py-1 pl-2 pr-2 transition hover:bg-[#F6F7F2]">
            <AvatarBandeja nombre={contacto} foto={contacto.foto} className="h-11 w-11" />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-base font-semibold leading-tight tracking-[-0.01em] text-[#141613]">{nombre}</span>
              {lineaSub ? (
                <span className="mt-0.5 flex min-w-0 items-center gap-1 text-[12.5px] text-[#7C8176]">
                  {canal ? <IconoCanal canal={canal.canal} className="h-3.5 w-3.5 shrink-0" /> : null}
                  <span className="truncate">{lineaSub}</span>
                </span>
              ) : null}
            </span>
          </Link>
          <BotonAsistente pausado={pausado} encendido={botEncendido} ocupado={ocupado === 'asistente'} onCambiar={() => accion(pausado ? 'reanudar' : 'pausar')} />
          <button
            type="button"
            onClick={() => accion(contacto.bandeja_archivada ? 'desarchivar' : 'archivar')}
            disabled={ocupado === 'archivo'}
            title={contacto.bandeja_archivada ? 'Sacar del archivo' : 'Archivar: sale de la lista hasta que vuelva a escribir'}
            aria-label={contacto.bandeja_archivada ? 'Sacar del archivo' : 'Archivar conversación'}
            className="inline-flex h-10 min-w-10 shrink-0 items-center justify-center gap-1.5 rounded-full bg-white px-2.5 text-[13px] font-medium text-[#141613] ring-1 ring-inset ring-black/[0.08] transition hover:bg-[#F6F7F2] disabled:opacity-50 min-[1800px]:px-3.5"
          >
            {ocupado === 'archivo' ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
            ) : contacto.bandeja_archivada ? (
              <ArchiveRestore className="h-4 w-4" aria-hidden />
            ) : (
              <Archive className="h-4 w-4" aria-hidden />
            )}
            <span className="hidden min-[1800px]:inline">{contacto.bandeja_archivada ? 'Desarchivar' : 'Archivar'}</span>
          </button>
          <button
            type="button"
            onClick={alternarPanel}
            aria-label="Mostrar u ocultar el resumen del contacto"
            title="Resumen del contacto"
            className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-white text-[#141613] ring-1 ring-inset ring-black/[0.08] transition hover:bg-[#F6F7F2]"
          >
            <PanelRight className="h-4 w-4" aria-hidden />
          </button>
          <Link href={rutaFicha} className={`${BOTON_OSCURO} shrink-0`}>
            Ver ficha
            <ArrowUpRight className="h-4 w-4" aria-hidden />
          </Link>
        </header>

        {pausado ? (
          <div className="flex shrink-0 items-center gap-2 border-b border-[#EFE6C8] bg-[#FBF6E4] px-3 py-1 max-lg:mx-3 max-lg:mt-2 max-lg:rounded-[14px] max-lg:border max-lg:pl-3.5 max-lg:pr-1.5 lg:px-5 lg:py-1.5">
            <Pause className="h-4 w-4 shrink-0 text-amber-700" aria-hidden />
            <p role="status" className="min-w-0 flex-1 text-[12px] leading-snug text-amber-900 lg:text-[13px]">
              <span className="font-semibold">Asistente pausado</span>
              {contacto.bot_pausado_por && contacto.bot_pausado_por !== 'yo' ? ` · ${motivoPausaTexto(contacto.bot_pausado_por, equipo)}` : ''}
              {contacto.bot_pausado_hasta ? ` · vuelve solo el ${fechaHora(contacto.bot_pausado_hasta)}` : ''}
            </p>
            <button type="button" onClick={() => accion('reanudar')} disabled={ocupado === 'asistente'} className="group grid h-11 shrink-0 place-items-center disabled:opacity-60 lg:h-10">
              <span className="inline-flex h-8 items-center rounded-full bg-white px-3.5 text-[12px] font-semibold text-amber-900 ring-1 ring-inset ring-amber-300 transition group-hover:bg-amber-100 lg:text-[13px]">
                {ocupado === 'asistente' ? 'Reanudando…' : 'Reanudar'}
              </span>
            </button>
          </div>
        ) : null}
        {errorAccion ? (
          <p role="alert" className="shrink-0 border-b border-red-100 bg-red-50 px-3 py-1.5 text-[12px] text-red-700 max-lg:mx-3 max-lg:mt-2 max-lg:rounded-[14px] lg:px-5">
            {errorAccion}
          </p>
        ) : null}

        {/* Mensajes */}
        <div className="relative min-h-0 flex-1">
          <div ref={scroller} onScroll={alDesplazar} className="relative h-full overflow-y-auto overscroll-contain bg-[#EFF0E9] [overflow-anchor:none] lg:bg-[#F6F7F2]">
            <div ref={contenido} className="mx-auto flex min-h-full max-w-3xl flex-col justify-end px-4 py-3 min-[381px]:px-[18px] lg:max-w-none lg:px-5 lg:py-4">
              {hayMas ? (
                <div className="mb-2 flex flex-col items-center gap-2">
                  {errorAnt ? <ErrorCaja mensaje={errorAnt} onReintentar={cargarAnteriores} /> : null}
                  <button
                    type="button"
                    onClick={cargarAnteriores}
                    disabled={cargandoAnt}
                    className="inline-flex h-10 items-center gap-1.5 rounded-full bg-white px-4 text-[13px] font-medium text-[#3D4238] shadow-sm ring-1 ring-black/5 transition hover:text-[#141613] disabled:opacity-60"
                  >
                    {cargandoAnt ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : null}
                    {cargandoAnt ? 'Cargando…' : 'Cargar anteriores'}
                  </button>
                </div>
              ) : null}
              {mensajes.length === 0 ? (
                <p className="my-auto py-10 text-center text-[13px] text-[#7C8176]">Todavía no hay mensajes con esta persona.</p>
              ) : (
                <ol aria-label="Mensajes">
                  {grupos.map((g) => (
                    <li key={g.clave}>
                      <div className="flex justify-center pb-3 pt-2 lg:py-2">
                        <span className="text-[10.5px] font-medium text-[#6F7568] lg:rounded-full lg:bg-white/95 lg:px-2.5 lg:py-1 lg:text-[11px] lg:text-[#7C8176] lg:shadow-sm lg:ring-1 lg:ring-black/5">
                          {etiquetaDia(g.clave)}
                        </span>
                      </div>
                      <ol>
                        {g.items.map((a, i) => {
                          const ant = g.items[i - 1];
                          const seguido = ant && ladoDe(ant) === ladoDe(a) && ant.tipo === a.tipo && ms(a.ocurrio_at) - ms(ant.ocurrio_at) < 5 * 60_000;
                          return (
                            <li key={a.id} className={seguido ? 'mt-1' : 'mt-3 first:mt-0 lg:mt-2.5'}>
                              <Burbuja a={a} equipo={equipo} />
                            </li>
                          );
                        })}
                      </ol>
                    </li>
                  ))}
                </ol>
              )}
            </div>
          </div>
          {nuevos ? (
            <button
              type="button"
              onClick={() => {
                pegado.current = true;
                setNuevos(false);
                alFinal();
              }}
              className="absolute bottom-3 left-1/2 inline-flex h-10 -translate-x-1/2 items-center gap-1.5 rounded-full bg-[#141613] px-4 text-xs font-medium text-white shadow-lg transition hover:bg-black"
            >
              <ArrowDown className="h-4 w-4" aria-hidden />
              Mensajes nuevos
            </button>
          ) : null}
        </div>

        {/* Para responder */}
        {canal ? (
          <form
            onSubmit={enviar}
            className="shrink-0 bg-[#EFF0E9] px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-1 min-[381px]:px-[18px] lg:border-t lg:border-[#EEEFE9] lg:bg-white lg:px-5 lg:pb-4 lg:pt-3"
          >
            {canales.length > 1 ? (
              <div className="-mx-4 mb-1 overflow-x-auto px-4 [scrollbar-width:none] min-[381px]:-mx-[18px] min-[381px]:px-[18px] lg:mx-0 lg:mb-1.5 lg:px-0 [&::-webkit-scrollbar]:hidden">
                <div role="group" aria-label="Responder por" className="inline-flex items-center gap-1">
                  <span className="mr-1 shrink-0 text-[11px] font-medium text-[#7C8176]">Responder por</span>
                  {canales.map((c) => {
                    const activo = c.id === canal.id;
                    return (
                      <button
                        key={c.id}
                        type="button"
                        aria-pressed={activo}
                        onClick={() => {
                          setErrorEnvio(null);
                          setCanalElegido(c.id);
                        }}
                        className="group shrink-0 py-1 focus-visible:outline-none"
                      >
                        <span
                          className={`flex h-8 items-center gap-1.5 rounded-full px-3 text-xs font-medium ring-1 ring-inset transition max-lg:h-9 max-lg:text-[12px] ${
                            activo ? 'bg-[#141613] text-white ring-[#141613]' : 'bg-white text-[#3D4238] ring-black/[0.08] group-hover:text-[#141613]'
                          }`}
                        >
                          <IconoCanal canal={c.canal} className="h-3.5 w-3.5" />
                          {c.etiqueta}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : null}
            {canal.canal === 'whatsapp' ? (
              fueraVentana ? (
                <p className="mb-1.5 text-[11.5px] leading-snug text-amber-800 max-lg:mt-1.5 lg:text-[12px] lg:text-amber-700">
                  {canal.ultimo_entrante_at
                    ? 'Pasaron más de 24 h desde su último mensaje: WhatsApp solo deja escribirle con una plantilla aprobada.'
                    : 'Todavía no ha escrito por esta línea: hasta que conteste, solo se le puede escribir con una plantilla aprobada.'}{' '}
                  <button type="button" onClick={() => setPlantillaAbierta(true)} className="font-semibold underline underline-offset-2 hover:text-amber-900">
                    Enviar plantilla
                  </button>
                </p>
              ) : (
                <p className="mb-1 hidden text-[11.5px] text-[#A3A79C] lg:block">Ventana de WhatsApp abierta · {restanteVentana(canal.ultimo_entrante_at)}</p>
              )
            ) : null}
            {errorEnvio ? (
              <p role="alert" className="mb-1.5 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700 max-lg:mt-1.5 max-lg:text-[12.5px]">
                {errorEnvio}
              </p>
            ) : null}
            {canal.canal === 'whatsapp' ? (
              <button type="button" onClick={() => setPlantillaAbierta(true)} className={`${M_ENLACE} -ml-0.5 min-h-11 font-semibold lg:hidden`}>
                <FileText className="h-4 w-4" aria-hidden />
                Usar plantilla
              </button>
            ) : null}
            <div className="flex items-end gap-2">
              {canal.canal === 'whatsapp' ? (
                <button
                  type="button"
                  onClick={() => setPlantillaAbierta(true)}
                  aria-label="Enviar una plantilla de WhatsApp"
                  title="Enviar plantilla"
                  className="hidden h-11 w-11 shrink-0 place-items-center rounded-full text-[#3D4238] transition hover:bg-[#F3F4EF] hover:text-[#141613] lg:grid"
                >
                  <FileText className="h-5 w-5" aria-hidden />
                </button>
              ) : null}
              <CampoMensaje
                campoRef={campo}
                valor={texto}
                onCambiar={setTexto}
                onEnviar={() => void enviar()}
                deshabilitado={fueraVentana}
                placeholder={fueraVentana ? 'Fuera de la ventana de 24 h: usá una plantilla' : `Mensaje por ${canal.etiqueta}…`}
                etiqueta={`Mensaje por ${canal.etiqueta}`}
              />
              <button
                type="submit"
                disabled={!texto.trim() || enviando || fueraVentana}
                aria-label={`Enviar por ${canal.etiqueta}`}
                title={`Enviar por ${canal.etiqueta} (Enter)`}
                className="grid h-[46px] w-[46px] shrink-0 place-items-center rounded-[13px] bg-[#141813] text-white transition active:bg-black disabled:cursor-not-allowed disabled:opacity-40 lg:h-11 lg:w-11 lg:rounded-full lg:bg-[#C6F36B] lg:text-[#141613] lg:hover:brightness-95"
              >
                {enviando ? (
                  <Loader2 className="h-5 w-5 animate-spin" aria-hidden />
                ) : (
                  <>
                    <ArrowUp className="h-5 w-5 lg:hidden" aria-hidden />
                    <Send className="hidden h-[18px] w-[18px] lg:block" aria-hidden />
                  </>
                )}
              </button>
            </div>
          </form>
        ) : (
          <SinCanales contacto={contacto} hayLineas={inicial.lineasWhatsapp.length > 0} soloGhl={mensajes.length > 0} onPlantilla={() => setPlantillaAbierta(true)} />
        )}
      </div>

      {/* Resumen del contacto (escritorio) */}
      <PanelContacto
        className={`${claseVisibilidadPanel} w-[290px] shrink-0 max-lg:!hidden`}
        contacto={contacto}
        resumen={inicial.resumen}
        rutaFicha={rutaFicha}
        canales={canales}
      />

      {contacto.telefono && plantillaAbierta ? (
        <HojaPlantilla
          abierta={plantillaAbierta}
          onCerrar={() => setPlantillaAbierta(false)}
          contactoId={id}
          primerNombre={nombreDePila(contacto.nombre)}
          lineas={inicial.lineasWhatsapp}
          lineaInicial={canal?.canal === 'whatsapp' ? canal.cuenta_id : null}
          onEnviada={(nuevos) => {
            setPlantillaAbierta(false);
            sumarEnviados(nuevos);
          }}
        />
      ) : null}
    </section>
  );
}

/** "Ana María Mora" → "Ana". Un usuario de Instagram ("kevin_92") no sirve para saludar. */
function nombreDePila(nombre: string | null | undefined): string | null {
  const primero = nombre?.trim().split(/\s+/)[0] ?? '';
  return /^\p{L}[\p{L}'’-]{1,24}$/u.test(primero) ? primero : null;
}

function BotonAsistente({ pausado, encendido, ocupado, onCambiar }: { pausado: boolean; encendido: boolean; ocupado: boolean; onCambiar: () => void }) {
  if (!encendido && !pausado) {
    return (
      <Link
        href="/bot"
        title="El asistente está apagado para este canal. Se prende en Asistente IA → Agentes."
        className="grid h-11 shrink-0 place-items-center lg:h-10"
      >
        <span className="inline-flex h-8 items-center gap-1 rounded-full bg-[#F2F2EE] px-2.5 text-[12px] font-semibold text-[#7C8176] ring-1 ring-inset ring-black/[0.06] lg:h-10 lg:gap-1.5 lg:px-3.5 lg:text-[13px]">
          <Bot className="h-3.5 w-3.5 lg:h-4 lg:w-4" aria-hidden />
          Asistente apagado
        </span>
      </Link>
    );
  }
  return (
    <button
      type="button"
      disabled={ocupado}
      onClick={onCambiar}
      aria-label={pausado ? 'El asistente está pausado con esta persona. Reanudarlo' : 'El asistente le contesta a esta persona. Pausarlo 12 horas'}
      title={pausado ? 'Asistente pausado: tocar para reanudarlo' : 'Asistente activo: tocar para pausarlo 12 horas'}
      className="group grid h-11 shrink-0 place-items-center focus-visible:outline-none disabled:opacity-60 lg:h-10"
    >
      <span
        className={`inline-flex h-8 items-center gap-1 rounded-full px-2.5 text-[12px] font-semibold ring-1 ring-inset transition lg:h-10 lg:gap-1.5 lg:px-3.5 lg:text-[13px] ${
          pausado ? 'bg-[#FBF6E4] text-amber-900 ring-amber-200 group-hover:bg-amber-100' : 'bg-[#EEF8D6] text-[#3F5E12] ring-[#C6F36B] group-hover:bg-[#E4F5C2]'
        }`}
      >
        {ocupado ? <Loader2 className="h-3.5 w-3.5 animate-spin lg:h-4 lg:w-4" aria-hidden /> : pausado ? <Play className="h-3.5 w-3.5 lg:h-4 lg:w-4" aria-hidden /> : <Bot className="h-3.5 w-3.5 lg:h-4 lg:w-4" aria-hidden />}
        {pausado ? 'Reanudar asistente' : 'Pausar asistente'}
      </span>
    </button>
  );
}

function CampoMensaje({
  valor,
  onCambiar,
  onEnviar,
  placeholder,
  etiqueta,
  campoRef,
  deshabilitado,
}: {
  valor: string;
  onCambiar: (v: string) => void;
  onEnviar: () => void;
  placeholder: string;
  etiqueta: string;
  campoRef: RefObject<HTMLTextAreaElement | null>;
  deshabilitado?: boolean;
}) {
  useLayoutEffect(() => {
    const t = campoRef.current;
    if (!t) return;
    t.style.height = 'auto';
    t.style.height = `${Math.min(t.scrollHeight, 168)}px`;
  }, [valor, campoRef]);

  function tecla(e: EventoTeclado<HTMLTextAreaElement>) {
    if (e.key !== 'Enter' || e.nativeEvent.isComposing) return;
    // En la compu Enter envía (Shift+Enter, salto de línea). En el teléfono Enter es salto de
    // línea y se envía con el botón. ⌘/Ctrl+Enter envía siempre.
    if (e.metaKey || e.ctrlKey || (!e.shiftKey && usaTeclaEnter())) {
      e.preventDefault();
      onEnviar();
    }
  }

  return (
    <textarea
      ref={campoRef}
      value={valor}
      onChange={(e) => onCambiar(e.target.value)}
      onKeyDown={tecla}
      rows={1}
      disabled={deshabilitado}
      placeholder={placeholder}
      aria-label={etiqueta}
      className={`${CLASE_INPUT} block max-h-[168px] min-h-11 flex-1 resize-none rounded-[22px] px-[13px] py-2.5 leading-6 disabled:cursor-not-allowed disabled:opacity-60 max-lg:min-h-[46px] max-lg:rounded-[14px] max-lg:border-[#E9ECE3] lg:rounded-[18px] lg:border-transparent lg:bg-[#F3F4EF] lg:px-4 lg:text-[14px] lg:focus:border-black/10 lg:focus:bg-white`}
    />
  );
}

function SinCanales({ contacto, hayLineas, soloGhl, onPlantilla }: { contacto: ContactoConversacion; hayLineas: boolean; soloGhl: boolean; onPlantilla: () => void }) {
  const telefono = contacto.telefono;
  let texto: string;
  if (telefono && hayLineas) texto = 'Todavía no hay una conversación de WhatsApp con esta persona desde el panel. Para escribirle primero, enviale una plantilla aprobada.';
  else if (telefono) texto = 'WhatsApp todavía no está conectado en Zernio. Cuando se conecte, vas a poder escribirle desde acá con una plantilla.';
  else texto = 'Para responder desde el panel, esta persona tiene que escribir por WhatsApp, Instagram o Messenger.';
  return (
    <div className="shrink-0 bg-[#EFF0E9] px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2 min-[381px]:px-[18px] lg:border-t lg:border-[#EEEFE9] lg:bg-white lg:px-5 lg:pb-4 lg:pt-3">
      <p className="mb-2 text-[12px] leading-snug text-[#6F7568] lg:text-[12.5px] lg:text-[#7C8176]">
        {soloGhl ? 'El historial viene de GHL. ' : ''}
        {texto}
      </p>
      <div className="flex flex-wrap gap-2">
        {telefono && hayLineas ? (
          <button type="button" onClick={onPlantilla} className={`${BOTON_OSCURO} max-lg:h-11 max-lg:flex-1 max-lg:rounded-[13px] max-lg:text-[13px]`}>
            <FileText className="h-4 w-4" aria-hidden />
            Enviar plantilla
          </button>
        ) : null}
        {telefono ? (
          <a
            href={whatsappUrl(telefono)}
            target="_blank"
            rel="noreferrer"
            className="inline-flex h-10 items-center justify-center gap-1.5 rounded-full bg-white px-4 text-sm font-medium text-[#141613] ring-1 ring-inset ring-black/[0.08] transition hover:bg-[#F6F7F2] max-lg:h-11 max-lg:flex-1 max-lg:rounded-[13px] max-lg:text-[13px]"
          >
            <IconoCanal canal="whatsapp" className="h-4 w-4" />
            Abrir WhatsApp
          </a>
        ) : null}
      </div>
    </div>
  );
}

// ── Burbujas ──

const Burbuja = memo(function Burbuja({ a, equipo }: { a: MensajeVista; equipo: { nombre: string; email: string | null }[] }) {
  const lado = ladoDe(a);
  if (lado === 'comentario') return <Comentario a={a} />;
  const sale = lado !== 'entrante';
  const oscuro = lado === 'equipo';
  const autor = etiquetaAutor(a, equipo);
  const claseBurbuja =
    lado === 'entrante'
      ? 'max-lg:rounded-bl-[4px] bg-white text-[#151914] lg:text-[#141613] lg:ring-1 lg:ring-black/[0.06]'
      : lado === 'equipo'
        ? 'max-lg:rounded-br-[4px] bg-[#EEF8D6] text-[#151914] lg:bg-[#141613] lg:text-white'
        : 'max-lg:rounded-br-[4px] bg-[#F8FBEF] text-[#151914] ring-1 ring-[#DCEFB4] lg:bg-[#EEF8D6] lg:text-[#141613] lg:ring-[#DCEFB4]';
  const claseMeta = oscuro ? 'text-[#5C6255] lg:text-white/70' : 'text-[#6F7568] lg:text-[#7C8176]';
  const texto = a.transcripcion && a.contenido?.replace(/^🎤\s*/u, '').trim() === a.transcripcion.trim() ? null : a.contenido?.trim() ? a.contenido : null;

  return (
    <div className={`flex ${sale ? 'justify-end pl-[12%] lg:pl-16 xl:pl-[14%]' : 'justify-start pr-[12%] lg:pr-16 xl:pr-[14%]'}`}>
      <div className={`min-w-0 max-w-full rounded-[17px] px-3.5 py-2.5 lg:max-w-[min(100%,46rem)] lg:rounded-[18px] lg:py-2 lg:shadow-[0_1px_1px_rgba(20,28,16,0.04)] ${claseBurbuja}`}>
        {a.tipo === 'correo' && a.asunto ? <p className="mb-1 text-[13px] font-semibold leading-snug">{a.asunto}</p> : null}
        {a.plantilla ? (
          <p className={`mb-1 inline-flex items-center gap-1 text-[10.5px] font-semibold uppercase tracking-[0.08em] ${claseMeta}`}>
            <FileText className="h-3 w-3" aria-hidden />
            Plantilla · {a.plantilla.replace(/_/g, ' ')}
          </p>
        ) : null}
        {texto ? <TextoLargo texto={texto} oscuro={oscuro} correo={a.tipo === 'correo'} /> : null}
        {a.adjuntos.length ? <Adjuntos adjuntos={a.adjuntos} oscuro={oscuro} /> : null}
        {a.transcripcion ? (
          <div className={`mt-1.5 border-l-2 pl-2 ${oscuro ? 'border-[#C9DCA3] lg:border-white/30' : 'border-[#C9CCC0]'}`}>
            <p className={`flex items-center gap-1 text-[11px] font-medium ${claseMeta}`}>
              <Mic className="h-3 w-3" aria-hidden />
              Nota de voz transcrita
            </p>
            <p className="whitespace-pre-wrap break-words text-[13px] italic lg:text-sm">{a.transcripcion}</p>
          </div>
        ) : null}
        {!texto && !a.adjuntos.length && !a.transcripcion ? <p className={`text-xs italic ${claseMeta}`}>Mensaje sin texto guardado</p> : null}
        <p className={`mt-0.5 flex min-w-0 flex-wrap items-center justify-end gap-x-1 text-[10px] leading-4 lg:mt-1 lg:text-[11px] ${claseMeta}`}>
          <IconoCanal canal={a.tipo} className="h-3 w-3 shrink-0" />
          <span className="shrink-0">{CANAL[a.tipo as keyof typeof CANAL]?.label ?? a.tipo}</span>
          {autor ? (
            <span className="inline-flex min-w-0 items-center gap-1">
              ·{' '}
              {a.autor === 'bot' ? <Bot className="h-3 w-3 shrink-0" aria-hidden /> : null}
              <span className="truncate font-medium">{autor}</span>
            </span>
          ) : null}
          <span className="shrink-0">· {horaCorta(a.ocurrio_at)}</span>
          {sale ? <Entrega a={a} /> : null}
        </p>
        {a.entrega === 'fallido' ? (
          <p className="mt-1 flex items-start gap-1 text-[11.5px] font-medium text-red-600 lg:text-red-500">
            <CircleAlert className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden />
            No se entregó{a.error_entrega ? `: ${a.error_entrega}` : ''}
          </p>
        ) : null}
      </div>
    </div>
  );
});

function Entrega({ a }: { a: MensajeVista }) {
  const e = (a.entrega ?? '').toLowerCase();
  if (e === 'leido' || e === 'read') return <CheckCheck className="h-3.5 w-3.5 shrink-0 text-[#2F7DD1] lg:text-[#7BB8F5]" aria-label="Leído" />;
  if (e === 'entregado' || e === 'delivered') return <CheckCheck className="h-3.5 w-3.5 shrink-0" aria-label="Entregado" />;
  if (e === 'enviado' || e === 'sent') return <Check className="h-3.5 w-3.5 shrink-0" aria-label="Enviado" />;
  return null;
}

function Comentario({ a }: { a: MensajeVista }) {
  const sale = a.direccion === 'saliente';
  return (
    <div className={`flex ${sale ? 'justify-end pl-[12%] lg:pl-16' : 'justify-start pr-[12%] lg:pr-16'}`}>
      <div className="min-w-0 max-w-full rounded-[17px] border border-dashed border-[#C9CCC0] bg-white/70 px-3.5 py-2.5 lg:max-w-[min(100%,40rem)] lg:rounded-[18px] lg:py-2">
        <p className="mb-1 flex items-center gap-1 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[#7C8176]">
          <IconoCanal canal="comentario" className="h-3 w-3" />
          {sale ? 'Respuesta pública' : 'Comentario público'}
        </p>
        {a.contenido ? <p className="whitespace-pre-wrap break-words text-[13.5px] leading-[1.45] text-[#151914] lg:text-[14px]">{a.contenido}</p> : null}
        {a.publicacion ? <p className="mt-1 line-clamp-2 text-[12px] italic text-[#7C8176]">En: “{a.publicacion}”</p> : null}
        <p className="mt-0.5 flex items-center justify-end gap-1 text-[10px] text-[#7C8176] lg:text-[11px]">
          {a.enlace ? (
            <a href={a.enlace} target="_blank" rel="noreferrer" className="font-medium text-[#4A6B17] underline-offset-2 hover:underline">
              Ver publicación
            </a>
          ) : null}
          <span>{a.enlace ? '· ' : ''}{horaCorta(a.ocurrio_at)}</span>
        </p>
      </div>
    </div>
  );
}

function TextoLargo({ texto, oscuro, correo }: { texto: string; oscuro: boolean; correo?: boolean }) {
  const largo = texto.length > (correo ? 400 : 700) || texto.split('\n').length > (correo ? 8 : 12);
  const [abierto, setAbierto] = useState(false);
  return (
    <div>
      <p className={`whitespace-pre-wrap break-words text-[13.5px] leading-[1.45] lg:text-[14px] lg:leading-relaxed ${largo && !abierto ? (correo ? 'line-clamp-6' : 'line-clamp-[10]') : ''}`}>{texto}</p>
      {largo ? (
        <button
          type="button"
          onClick={() => setAbierto((v) => !v)}
          aria-expanded={abierto}
          className={`mt-0.5 inline-flex h-8 items-center text-xs font-medium hover:underline ${oscuro ? 'text-[#4D6E16] lg:text-white' : 'text-[#4D6E16] lg:text-[#4A6B17]'}`}
        >
          {abierto ? 'Ver menos' : 'Ver todo'}
        </button>
      ) : null}
    </div>
  );
}

const sinFirma = (u: string) => u.split('?')[0];

function Adjuntos({ adjuntos, oscuro }: { adjuntos: AdjuntoVista[]; oscuro: boolean }) {
  return (
    <div className="mt-0.5 space-y-1.5 first:mt-0">
      <div className="flex flex-wrap gap-1.5">
        {adjuntos
          .filter((x) => claseArchivo(x.url, x.tipo) === 'imagen')
          .map((x) => (
            <Miniatura key={sinFirma(x.url)} a={x} oscuro={oscuro} />
          ))}
      </div>
      {adjuntos
        .filter((x) => claseArchivo(x.url, x.tipo) === 'audio')
        .map((x) => (
          <audio key={sinFirma(x.url)} controls preload="none" src={x.url} className="h-10 w-[250px] max-w-full">
            <EnlaceArchivo a={x} oscuro={oscuro} />
          </audio>
        ))}
      {adjuntos
        .filter((x) => claseArchivo(x.url, x.tipo) === 'video')
        .map((x) => (
          <video key={sinFirma(x.url)} controls preload="none" src={x.url} className="aspect-video w-[260px] max-w-full rounded-lg bg-[#141613]" />
        ))}
      {adjuntos
        .filter((x) => claseArchivo(x.url, x.tipo) === 'archivo')
        .map((x) => (
          <EnlaceArchivo key={sinFirma(x.url)} a={x} oscuro={oscuro} />
        ))}
    </div>
  );
}

function Miniatura({ a, oscuro }: { a: AdjuntoVista; oscuro: boolean }) {
  // Si la imagen ya no existe (p. ej. quedó en el almacenamiento de GHL), queda el enlace.
  const [fallo, setFallo] = useState(false);
  if (fallo) return <EnlaceArchivo a={{ ...a, nombre: 'Imagen (ya no disponible)' }} oscuro={oscuro} />;
  return (
    <a href={a.url} target="_blank" rel="noreferrer" aria-label="Abrir imagen" className="block overflow-hidden rounded-xl bg-[#E6E7E0] ring-1 ring-black/5">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={a.url} alt="" loading="lazy" onError={() => setFallo(true)} className="h-36 w-36 object-cover lg:h-44 lg:w-44" />
    </a>
  );
}

function EnlaceArchivo({ a, oscuro }: { a: AdjuntoVista; oscuro: boolean }) {
  return (
    <a
      href={a.url}
      target="_blank"
      rel="noreferrer"
      className={`flex min-h-10 max-w-full items-center gap-1.5 text-[13px] font-medium underline-offset-2 hover:underline ${oscuro ? 'text-[#4D6E16] lg:text-white' : 'text-[#4D6E16] lg:text-[#4A6B17]'}`}
    >
      <Paperclip className="h-3.5 w-3.5 shrink-0" aria-hidden />
      <span className="truncate">{a.nombre}</span>
    </a>
  );
}

export function CargandoConversacion() {
  return (
    <div className="fixed inset-0 z-30 grid place-items-center bg-[#EFF0E9] lg:static lg:z-auto lg:h-full lg:rounded-[20px] lg:border lg:border-black/[0.04] lg:bg-white">
      <Cargando texto="Cargando conversación…" />
    </div>
  );
}
