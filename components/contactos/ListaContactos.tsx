'use client';

import { useEffect, useMemo, useRef, useState, useTransition, type FormEvent, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { ArrowDownUp, CheckSquare, ChevronDown, ChevronLeft, ChevronRight, Download, Loader2, MessageCircle, Plus, Search, SlidersHorizontal, Users, X } from 'lucide-react';
import {
  AvisoFlotante,
  CLASE_BOTON_PRIMARIO,
  CLASE_BOTON_SECUNDARIO,
  CLASE_INPUT,
  Campo,
  ChipTipo,
  ErrorCaja,
  Hoja,
  Vacio,
  api,
  fechaRelativa,
  formatoTelefono,
  mensajeError,
  nombreCompleto,
  origenLabel,
  useAviso,
  type DatosAviso,
} from '@/components/panel/comun';
import {
  BOTON_CLARO,
  BOTON_OSCURO,
  EncabezadoEscritorio,
  EncabezadoMovil,
  M_BOTON_CLARO,
  M_BOTON_ICONO,
  M_BUSCADOR,
  M_BUSCADOR_INPUT,
  M_LISTA,
  SegmentoMovil,
  TARJETA,
} from '@/components/panel/disenio';
import { TIPOS_CONTACTO, type TipoContacto } from '@/lib/crm/tipos';
import { ORDENES, aParams, filtrosActivos, totalPaginas, type FiltrosContactos } from '@/lib/contactos/filtros';
import type { ContactoFila, OpcionesContactos, PaginaContactos, PersonaEquipo } from '@/lib/contactos/lista';
import AccionesLote from './AccionesLote';
import NuevoContacto from './NuevoContacto';
import { AvatarContacto, AvatarPersona, ChipEtiqueta, descargar } from './piezas';

// Lista de contactos. Búsqueda, filtros, orden y página viven en la URL (la página es un
// Server Component que lee con .range()); cambiar algo hace router.replace y el servidor
// devuelve la página nueva. ?nuevo=1 abre "Nuevo contacto" (el botón de la barra de arriba).
//
// Escritorio (lg): encabezado con el total, filtros en una fila, tabla ancha con casillas
// para elegir y acciones en lote, paginación abajo. Teléfono (diseño aprobado): título
// con el total y "+", buscador con el botón de filtros (panel inferior, donde también están
// el orden, exportar y "Elegir varios"), segmentado de tipo y filas; "Cargar más" agrega.

const numero = new Intl.NumberFormat('es-CR');

const COLUMNAS =
  'grid-cols-[28px_minmax(0,2.3fr)_minmax(0,0.85fr)_minmax(0,1.2fr)_minmax(0,1.45fr)_minmax(0,1.05fr)] xl:grid-cols-[28px_minmax(0,2.1fr)_minmax(0,0.8fr)_minmax(0,1.1fr)_minmax(0,0.85fr)_minmax(0,1.25fr)_minmax(0,1.15fr)_minmax(0,1fr)]';

const SEGMENTO_TIPO: { id: TipoContacto | ''; label: string }[] = [
  { id: '', label: 'Todos' },
  { id: 'huesped', label: 'Huéspedes' },
  { id: 'agencia', label: 'Agencias' },
  { id: 'prospecto', label: 'Prospectos' },
];

/** "Cargar más" del teléfono: botón claro pero blanco, va sobre el fondo gris. */
const M_BOTON_BLANCO = M_BOTON_CLARO.replace('bg-[#F4F5EF]', 'bg-white');

export default function ListaContactos({
  pagina,
  filtros,
  opciones,
  equipo,
  nuevosHoy,
}: {
  pagina: PaginaContactos;
  filtros: FiltrosContactos;
  opciones: OpcionesContactos;
  equipo: PersonaEquipo[];
  nuevosHoy: number;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [pendiente, startTransition] = useTransition();
  const { crear } = useAviso();
  const [aviso, setAviso] = useState<DatosAviso | null>(null);

  const claveFiltros = aParams({ ...filtros, pagina: 1 }).toString();
  const activos = filtrosActivos(filtros);
  const hayFiltros = activos > 0 || !!filtros.q;
  const personaPorId = useMemo(() => new Map(equipo.map((p) => [p.id, p])), [equipo]);

  function navegar(cambio: Partial<FiltrosContactos>, conservarPagina = false) {
    const f = { ...filtros, ...cambio, ...(conservarPagina || 'pagina' in cambio ? {} : { pagina: 1 }) };
    const q = aParams(f).toString();
    startTransition(() => router.replace(`${pathname}${q ? `?${q}` : ''}`, { scroll: 'pagina' in cambio }));
  }

  // ── ?nuevo=1 ──
  const pideNuevo = params.get('nuevo') === '1';
  const [nuevoAbierto, setNuevoAbierto] = useState(pideNuevo);
  const [pidioAntes, setPidioAntes] = useState(pideNuevo);
  if (pideNuevo !== pidioAntes) {
    // El botón "Nuevo contacto" de la barra de arriba cambia la URL estando en esta pantalla.
    setPidioAntes(pideNuevo);
    if (pideNuevo) setNuevoAbierto(true);
  }
  function cerrarNuevo() {
    setNuevoAbierto(false);
    if (params.has('nuevo')) {
      const n = new URLSearchParams(params);
      n.delete('nuevo');
      const q = n.toString();
      router.replace(`${pathname}${q ? `?${q}` : ''}`, { scroll: false });
    }
  }

  // ── Búsqueda: llega a la URL 300 ms después de la última tecla ──
  const [texto, setTexto] = useState(filtros.q);
  const qEnviado = useRef(filtros.q);
  useEffect(() => {
    // La búsqueda puede cambiar desde afuera (buscador de la barra lateral, atrás).
    if (filtros.q !== qEnviado.current) {
      qEnviado.current = filtros.q;
      setTexto(filtros.q);
    }
  }, [filtros.q]);
  useEffect(() => {
    const limpio = texto.trim();
    if (limpio === qEnviado.current) return;
    const t = window.setTimeout(() => {
      qEnviado.current = limpio;
      navegar({ q: limpio });
    }, 300);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [texto]);
  function enviarBusqueda(e: FormEvent) {
    e.preventDefault();
    const limpio = texto.trim();
    qEnviado.current = limpio;
    navegar({ q: limpio });
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  }
  function borrarBusqueda() {
    setTexto('');
    qEnviado.current = '';
    navegar({ q: '' });
  }

  function limpiar(tambienBusqueda = false) {
    if (tambienBusqueda) {
      setTexto('');
      qEnviado.current = '';
    }
    navegar({ tipo: '', etiqueta: '', origen: '', responsable: '', conversacion: false, ...(tambienBusqueda ? { q: '' } : {}) });
  }

  // ── "Cargar más" del teléfono (se suma a la página del servidor) ──
  const [extra, setExtra] = useState<{ clave: string; desde: number; filas: ContactoFila[]; ultima: number } | null>(null);
  const [cargandoMas, setCargandoMas] = useState(false);
  const [errorMas, setErrorMas] = useState<string | null>(null);
  const extraVigente = extra && extra.clave === claveFiltros && extra.desde === pagina.pagina ? extra : null;
  const filasMovil = useMemo(() => {
    if (!extraVigente) return pagina.contactos;
    const vistos = new Set(pagina.contactos.map((c) => c.id));
    return [...pagina.contactos, ...extraVigente.filas.filter((c) => !vistos.has(c.id))];
  }, [pagina.contactos, extraVigente]);
  const ultimaMovil = extraVigente?.ultima ?? pagina.pagina;
  const hayMasMovil = ultimaMovil * pagina.porPagina < pagina.total;

  async function cargarMas() {
    if (cargandoMas) return;
    setCargandoMas(true);
    setErrorMas(null);
    const siguiente = ultimaMovil + 1;
    try {
      const r = await api<PaginaContactos>(`/api/contactos?${aParams({ ...filtros, pagina: siguiente }).toString()}`);
      setExtra((x) => ({
        clave: claveFiltros,
        desde: pagina.pagina,
        filas: [...(x && x.clave === claveFiltros && x.desde === pagina.pagina ? x.filas : []), ...r.contactos],
        ultima: siguiente,
      }));
    } catch (e) {
      setErrorMas(mensajeError(e, 'No se pudieron cargar más contactos.'));
    } finally {
      setCargandoMas(false);
    }
  }

  // ── Selección para acciones en lote ──
  const [elegidos, setElegidos] = useState<Set<string>>(() => new Set());
  const [todosFiltro, setTodosFiltro] = useState(false);
  const [eligiendoMovil, setEligiendoMovil] = useState(false);
  const claveSeleccion = useRef(claveFiltros);
  useEffect(() => {
    // Cambiar los filtros limpia la selección (ya no se ve lo elegido).
    if (claveSeleccion.current !== claveFiltros) {
      claveSeleccion.current = claveFiltros;
      setElegidos(new Set());
      setTodosFiltro(false);
    }
  }, [claveFiltros]);

  function alternar(id: string) {
    setTodosFiltro(false);
    setElegidos((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  }
  const idsPagina = pagina.contactos.map((c) => c.id);
  const paginaEntera = idsPagina.length > 0 && idsPagina.every((id) => elegidos.has(id));
  function alternarPagina() {
    setTodosFiltro(false);
    setElegidos((s) => {
      const n = new Set(s);
      if (paginaEntera) idsPagina.forEach((id) => n.delete(id));
      else idsPagina.forEach((id) => n.add(id));
      return n;
    });
  }
  function soltarSeleccion() {
    setElegidos(new Set());
    setTodosFiltro(false);
    setEligiendoMovil(false);
  }
  const cantidadElegida = todosFiltro ? pagina.total : elegidos.size;

  // ── Exportar ──
  const [exportando, setExportando] = useState(false);
  async function exportar(soloElegidos: boolean) {
    if (exportando) return;
    setExportando(true);
    try {
      const p = aParams({ ...filtros, pagina: 1 });
      if (soloElegidos && !todosFiltro) p.set('ids', [...elegidos].join(','));
      await descargar(`/api/contactos/exportar?${p.toString()}`, 'contactos.csv');
      setAviso(crear(soloElegidos ? `Se bajaron ${numero.format(cantidadElegida)} contactos.` : 'Se bajó la lista para Excel.'));
    } catch (e) {
      setAviso(crear(mensajeError(e, 'No se pudo exportar.'), { tono: 'error' }));
    } finally {
      setExportando(false);
    }
  }

  const [hojaFiltros, setHojaFiltros] = useState(false);

  // ── Textos del encabezado ──
  const total = pagina.total;
  const bajada = pendiente ? (
    <span className="inline-flex items-center gap-1.5">
      <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Buscando…
    </span>
  ) : (
    <>
      <span className="font-semibold tabular-nums text-[#141613]">{numero.format(total)}</span> {total === 1 ? 'contacto' : 'contactos'}
      {hayFiltros ? (
        ' con estos filtros'
      ) : nuevosHoy ? (
        <>
          {' · '}
          <span className="font-semibold tabular-nums text-[#141613]">{numero.format(nuevosHoy)}</span> {nuevosHoy === 1 ? 'nuevo' : 'nuevos'} hoy
        </>
      ) : null}
    </>
  );
  const bajadaMovil = pendiente ? (
    <span className="inline-flex items-center gap-1.5">
      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> Buscando…
    </span>
  ) : (
    `${numero.format(total)} ${total === 1 ? 'contacto' : 'contactos'}${hayFiltros ? ' con estos filtros' : nuevosHoy ? ` · ${numero.format(nuevosHoy)} ${nuevosHoy === 1 ? 'nuevo' : 'nuevos'} hoy` : ''}`
  );

  const opcionesEtiqueta: [string, string][] = opciones.etiquetas.map((e) => [e.etiqueta, `${e.etiqueta} · ${numero.format(e.n)}`]);
  if (filtros.etiqueta && !opciones.etiquetas.some((e) => e.etiqueta === filtros.etiqueta)) opcionesEtiqueta.unshift([filtros.etiqueta, filtros.etiqueta]);
  const opcionesOrigen: [string, string][] = opciones.origenes.map((o) => [o.origen, `${origenLabel(o.origen)} · ${numero.format(o.n)}`]);
  const opcionesResponsable: [string, string][] = [['sin', 'Sin asignar'], ...equipo.filter((p) => p.activo || p.id === filtros.responsable).map((p): [string, string] => [p.id, p.nombre])];
  const opcionesTipo: [string, string][] = TIPOS_CONTACTO.map((t) => [t.id, t.label]);
  const ordenActual = ORDENES.find((o) => o.id === filtros.orden)?.label ?? ORDENES[0].label;
  const paginas = totalPaginas(total, pagina.porPagina);
  const desde = total ? (pagina.pagina - 1) * pagina.porPagina + 1 : 0;
  const hasta = Math.min(pagina.pagina * pagina.porPagina, total);

  return (
    <div className="lg:pb-6">
      <EncabezadoEscritorio
        sobretitulo="CRM"
        titulo="Contactos"
        bajada={bajada}
        acciones={
          <>
            <button type="button" onClick={() => exportar(false)} disabled={exportando || total === 0} title="Baja la lista como se ve (búsqueda, filtros y orden) para Excel" className={BOTON_CLARO}>
              {exportando ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Download className="h-4 w-4" aria-hidden />}
              Exportar
            </button>
            <button type="button" onClick={() => setNuevoAbierto(true)} className={BOTON_OSCURO}>
              <Plus className="h-4 w-4" aria-hidden />
              Nuevo contacto
            </button>
          </>
        }
      />

      {/* ── Teléfono y tableta ── */}
      <EncabezadoMovil
        titulo="Contactos"
        bajada={<span aria-live="polite">{bajadaMovil}</span>}
        accion={
          <button type="button" onClick={() => setNuevoAbierto(true)} aria-label="Nuevo contacto" className={M_BOTON_ICONO}>
            <Plus className="h-5 w-5" strokeWidth={1.8} aria-hidden />
          </button>
        }
      />
      <div className="lg:hidden">
        <div className="mb-3 flex items-center gap-2">
          <form role="search" onSubmit={enviarBusqueda} className="flex min-w-0 flex-1">
            <label className={M_BUSCADOR}>
              <Search className="h-[18px] w-[18px] shrink-0" strokeWidth={1.8} aria-hidden />
              <input
                type="text"
                inputMode="search"
                enterKeyHint="search"
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                value={texto}
                onChange={(e) => setTexto(e.target.value)}
                placeholder="Buscar contactos…"
                aria-label="Buscar por nombre, empresa, teléfono o correo"
                className={M_BUSCADOR_INPUT}
              />
              {texto ? (
                <button type="button" onClick={borrarBusqueda} aria-label="Borrar búsqueda" className="-mr-2.5 grid h-11 w-11 shrink-0 place-items-center rounded-full text-[#6F7568] active:bg-[#F4F5EF]">
                  <X className="h-4 w-4" aria-hidden />
                </button>
              ) : null}
            </label>
          </form>
          <button
            type="button"
            onClick={() => setHojaFiltros(true)}
            aria-haspopup="dialog"
            aria-label={activos ? `Filtros, orden y exportar (${activos} activos)` : 'Filtros, orden y exportar'}
            className={M_BOTON_ICONO}
          >
            <SlidersHorizontal className="h-[18px] w-[18px]" strokeWidth={1.8} aria-hidden />
            {activos - (filtros.tipo && SEGMENTO_TIPO.some((s) => s.id === filtros.tipo) ? 1 : 0) > 0 ? (
              <span aria-hidden className="absolute -right-1 -top-1 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-[#141813] px-1 text-[10px] font-semibold tabular-nums text-white ring-2 ring-[#EFF0E9]">
                {activos - (filtros.tipo && SEGMENTO_TIPO.some((s) => s.id === filtros.tipo) ? 1 : 0)}
              </span>
            ) : null}
          </button>
        </div>
        <SegmentoMovil
          opciones={SEGMENTO_TIPO}
          valor={SEGMENTO_TIPO.some((s) => s.id === filtros.tipo) ? filtros.tipo : ''}
          onCambiar={(v) => navegar({ tipo: v })}
          etiqueta="Tipo de contacto"
          className="mb-2"
        />
        <div className="mb-2 flex items-center justify-between gap-3">
          <div className="flex min-w-0 flex-wrap items-center gap-x-1.5">
            {filtros.tipo && !SEGMENTO_TIPO.some((s) => s.id === filtros.tipo) ? <ChipQuitar onQuitar={() => navegar({ tipo: '' })}>{TIPOS_CONTACTO.find((t) => t.id === filtros.tipo)?.label}</ChipQuitar> : null}
            {filtros.etiqueta ? <ChipQuitar onQuitar={() => navegar({ etiqueta: '' })}>{filtros.etiqueta}</ChipQuitar> : null}
            {filtros.origen ? <ChipQuitar onQuitar={() => navegar({ origen: '' })}>{origenLabel(filtros.origen)}</ChipQuitar> : null}
            {filtros.responsable ? (
              <ChipQuitar onQuitar={() => navegar({ responsable: '' })}>{filtros.responsable === 'sin' ? 'Sin asignar' : (personaPorId.get(filtros.responsable)?.nombre ?? 'Responsable')}</ChipQuitar>
            ) : null}
            {filtros.conversacion ? <ChipQuitar onQuitar={() => navegar({ conversacion: false })}>Con conversación</ChipQuitar> : null}
            {!filtros.etiqueta && !filtros.origen && !filtros.responsable && !filtros.conversacion ? (
              <button type="button" onClick={() => setHojaFiltros(true)} className={M_RESUMEN_FILTRO}>
                Todas las etiquetas
              </button>
            ) : null}
          </div>
          <button type="button" onClick={() => setHojaFiltros(true)} aria-label={`Orden: ${ordenActual}. Cambiar el orden`} className={`${M_RESUMEN_FILTRO} shrink-0`}>
            <ArrowDownUp className="h-3.5 w-3.5 shrink-0" aria-hidden />
            {ordenActual}
          </button>
        </div>
      </div>

      {/* ── Filtros de escritorio: una fila ── */}
      <div className="mb-4 hidden items-start justify-between gap-3 lg:flex">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <form role="search" onSubmit={enviarBusqueda} className="relative w-[220px] 2xl:w-[280px]">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#A3A79C]" aria-hidden />
            <input
              type="text"
              inputMode="search"
              enterKeyHint="search"
              autoComplete="off"
              spellCheck={false}
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
              placeholder="Buscar contactos…"
              aria-label="Buscar por nombre, empresa, teléfono o correo"
              className={`h-10 w-full rounded-full bg-white pl-10 text-[13px] text-[#141613] ring-1 ring-inset ring-black/[0.08] placeholder:text-[#A3A79C] focus:outline-none focus:ring-2 focus:ring-[#141613]/20 ${texto ? 'pr-9' : 'pr-4'}`}
            />
            {texto ? (
              <button type="button" onClick={borrarBusqueda} aria-label="Borrar búsqueda" className="absolute right-1 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-full text-[#A3A79C] transition hover:bg-[#F6F7F2] hover:text-[#141613]">
                <X className="h-3.5 w-3.5" />
              </button>
            ) : null}
          </form>
          <span className="mx-0.5 h-6 w-px bg-black/10" aria-hidden />
          <PildoraFiltro etiqueta="Tipo" todas="Todos los tipos" valor={filtros.tipo} opciones={opcionesTipo} onCambiar={(v) => navegar({ tipo: v as TipoContacto | '' })} />
          <PildoraFiltro etiqueta="Etiqueta" todas="Todas las etiquetas" valor={filtros.etiqueta} opciones={opcionesEtiqueta} onCambiar={(v) => navegar({ etiqueta: v })} />
          <PildoraFiltro etiqueta="Origen" todas="Todos los orígenes" valor={filtros.origen} opciones={opcionesOrigen} onCambiar={(v) => navegar({ origen: v })} />
          <PildoraFiltro etiqueta="Responsable" todas="Todos los responsables" valor={filtros.responsable} opciones={opcionesResponsable} onCambiar={(v) => navegar({ responsable: v })} />
          <button
            type="button"
            aria-pressed={filtros.conversacion}
            onClick={() => navegar({ conversacion: !filtros.conversacion })}
            title="Solo quienes escribieron alguna vez (WhatsApp, Instagram, Messenger, SMS, correo o comentarios)"
            className={`inline-flex h-10 items-center gap-1.5 rounded-full px-4 text-[13px] font-medium ring-1 ring-inset transition ${
              filtros.conversacion ? 'bg-[#EEF8D6] text-[#4A6B17] ring-[#DDEFB8]' : 'bg-white text-[#3D4238] ring-black/[0.08] hover:bg-[#F6F7F2]'
            }`}
          >
            <MessageCircle className="h-3.5 w-3.5" aria-hidden />
            Con conversación
          </button>
          {activos ? (
            <button type="button" onClick={() => limpiar()} className="h-10 rounded-full px-2.5 text-[13px] font-medium text-[#7C8176] transition hover:text-[#141613]">
              Limpiar
            </button>
          ) : null}
        </div>
        <span className="relative inline-flex shrink-0">
          <ArrowDownUp className="pointer-events-none absolute left-3.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#7C8176]" aria-hidden />
          <select
            aria-label="Ordenar"
            value={filtros.orden}
            onChange={(e) => navegar({ orden: e.target.value as FiltrosContactos['orden'] })}
            className="h-10 cursor-pointer appearance-none rounded-full bg-transparent pl-9 pr-8 text-[13px] font-semibold text-[#141613] transition hover:bg-white/70 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#141613]/20"
          >
            {ORDENES.map((o) => (
              <option key={o.id} value={o.id}>
                {o.label}
              </option>
            ))}
          </select>
          <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#141613]" aria-hidden />
        </span>
      </div>

      {total === 0 ? (
        hayFiltros ? (
          <Vacio texto="No hay contactos con esos filtros." icono={<Users className="h-5 w-5" />}>
            <button type="button" onClick={() => limpiar(true)} className={CLASE_BOTON_SECUNDARIO}>
              Quitar filtros
            </button>
          </Vacio>
        ) : (
          <Vacio texto="Todavía no hay contactos." icono={<Users className="h-5 w-5" />} />
        )
      ) : (
        <div className={`transition-opacity ${pendiente ? 'opacity-60' : ''}`} aria-busy={pendiente}>
          {/* Teléfono: filas en una lista blanca con divisores. */}
          {eligiendoMovil ? (
            <div className="mb-2 flex items-center justify-between gap-2 lg:hidden">
              <p className="text-[12.5px] text-[#6F7568]">Tocá los contactos que querés elegir.</p>
              <button type="button" onClick={soltarSeleccion} className="min-h-10 px-2 text-[12.5px] font-medium text-[#4D6E16]">
                Listo
              </button>
            </div>
          ) : null}
          <ul aria-label="Contactos" className={`${M_LISTA} lg:hidden`}>
            {filasMovil.map((c) => (
              <li key={c.id}>
                <FilaMovil c={c} eligiendo={eligiendoMovil} elegido={todosFiltro || elegidos.has(c.id)} onElegir={() => alternar(c.id)} />
              </li>
            ))}
          </ul>
          {hayMasMovil ? (
            <div className="mt-3 space-y-2 lg:hidden">
              {errorMas ? <ErrorCaja mensaje={errorMas} onReintentar={cargarMas} /> : null}
              <button type="button" onClick={cargarMas} disabled={cargandoMas} className={`${M_BOTON_BLANCO} w-full`}>
                {cargandoMas ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
                {cargandoMas ? 'Cargando…' : 'Cargar más'}
              </button>
              <p className="text-center text-[11.5px] tabular-nums text-[#6F7568]">
                {numero.format(filasMovil.length)} de {numero.format(total)}
              </p>
            </div>
          ) : null}

          {/* Escritorio: tabla ancha. */}
          <section aria-label="Contactos" className={`hidden overflow-hidden border lg:block ${TARJETA}`}>
            {paginaEntera && total > idsPagina.length ? (
              <div className="flex items-center justify-center gap-2 border-b border-[#E6E7E0] bg-[#F6F7F2] px-5 py-2.5 text-[13px] text-[#3D4238]">
                {todosFiltro ? (
                  <>
                    Están elegidos los <strong className="font-semibold tabular-nums">{numero.format(total)}</strong> contactos{hayFiltros ? ' de este filtro' : ''}.
                    <button type="button" onClick={soltarSeleccion} className="font-semibold text-[#4A6B17] hover:underline">
                      Soltar la selección
                    </button>
                  </>
                ) : (
                  <>
                    Están elegidos los {numero.format(idsPagina.length)} de esta página.
                    <button type="button" onClick={() => setTodosFiltro(true)} className="font-semibold text-[#4A6B17] hover:underline">
                      Elegir los {numero.format(total)}
                      {hayFiltros ? ' del filtro' : ''}
                    </button>
                  </>
                )}
              </div>
            ) : null}
            <div className={`grid ${COLUMNAS} items-center gap-4 whitespace-nowrap border-b border-[#E6E7E0] px-5 py-3 text-[11px] font-semibold uppercase tracking-[0.12em] text-[#7C8176]`}>
              <label className="grid h-6 w-6 cursor-pointer place-items-center">
                <input
                  type="checkbox"
                  checked={paginaEntera}
                  ref={(el) => {
                    if (el) el.indeterminate = !paginaEntera && idsPagina.some((id) => elegidos.has(id));
                  }}
                  onChange={alternarPagina}
                  aria-label="Elegir todos los de esta página"
                  className="h-4 w-4 cursor-pointer accent-[#141613]"
                />
              </label>
              <span>Contacto</span>
              <span>Tipo</span>
              <span>Empresa</span>
              <span className="hidden xl:block">Origen</span>
              <span>Etiquetas</span>
              <span className="truncate">Último contacto</span>
              <span className="hidden xl:block">Responsable</span>
            </div>
            <ul className="divide-y divide-[#E6E7E0]/70">
              {pagina.contactos.map((c) => {
                const elegido = todosFiltro || elegidos.has(c.id);
                const persona = c.responsable_id ? personaPorId.get(c.responsable_id) : null;
                const datos = [formatoTelefono(c.telefono), c.email].filter(Boolean).join(' · ');
                return (
                  <li key={c.id} className={`group grid ${COLUMNAS} items-center gap-4 px-5 transition hover:bg-[#F6F7F2] ${elegido ? 'bg-[#F6F9EC]' : ''}`}>
                    <label className="grid h-6 w-6 cursor-pointer place-items-center">
                      <input type="checkbox" checked={elegido} onChange={() => alternar(c.id)} aria-label={`Elegir a ${nombreCompleto(c)}`} className="h-4 w-4 cursor-pointer accent-[#141613]" />
                    </label>
                    <Link href={`/contactos/${c.id}`} className="col-span-5 grid grid-cols-subgrid items-center gap-4 py-3 focus-visible:outline-none xl:col-span-7">
                      <span className="flex min-w-0 items-center gap-3">
                        <AvatarContacto c={c} tam={36} className="ring-1 ring-inset ring-black/[0.04]" />
                        <span className="min-w-0">
                          <span className="block truncate text-[14px] font-medium text-[#141613] group-hover:underline group-hover:decoration-black/20 group-hover:underline-offset-2">{nombreCompleto(c)}</span>
                          {datos ? <span className="block truncate text-[12px] text-[#7C8176]">{datos}</span> : null}
                        </span>
                      </span>
                      <span className="min-w-0">
                        <ChipTipo tipo={c.tipo} />
                      </span>
                      <span className="truncate text-[13px] text-[#3D4238]">{c.empresa ?? <span className="text-[#A3A79C]">—</span>}</span>
                      <span className="hidden truncate text-[13px] text-[#7C8176] xl:block">{origenLabel(c.origen)}</span>
                      <span className="flex min-w-0 items-center gap-1 overflow-hidden">
                        {c.etiquetas?.length ? (
                          <>
                            {c.etiquetas.slice(0, 2).map((t) => (
                              <ChipEtiqueta key={t} className="min-w-0 max-w-[9rem] shrink">
                                {t}
                              </ChipEtiqueta>
                            ))}
                            {c.etiquetas.length > 2 ? <span className="shrink-0 text-[12px] font-medium tabular-nums text-[#7C8176]">+{c.etiquetas.length - 2}</span> : null}
                          </>
                        ) : (
                          <span className="text-[13px] text-[#A3A79C]">—</span>
                        )}
                      </span>
                      <span className="truncate text-[13px] tabular-nums text-[#3D4238]">{c.ultimo_contacto_at ? fechaRelativa(c.ultimo_contacto_at) : <span className="text-[#A3A79C]">—</span>}</span>
                      <span className="hidden min-w-0 items-center gap-2 xl:flex">
                        {persona ? (
                          <>
                            <AvatarPersona nombre={persona.nombre} color={persona.color} />
                            <span className="truncate text-[13px] text-[#3D4238]">{persona.nombre}</span>
                          </>
                        ) : (
                          <span className="text-[13px] text-[#A3A79C]">—</span>
                        )}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
            <div className="flex items-center justify-between gap-3 border-t border-[#E6E7E0] px-5 py-3">
              <p className="text-[13px] text-[#7C8176]">
                Mostrando <span className="font-medium tabular-nums text-[#141613]">{numero.format(desde)}–{numero.format(hasta)}</span> de{' '}
                <span className="tabular-nums">{numero.format(total)}</span>
              </p>
              {paginas > 1 ? (
                <nav aria-label="Páginas" className="flex items-center gap-2">
                  <button type="button" onClick={() => navegar({ pagina: pagina.pagina - 1 })} disabled={pagina.pagina <= 1 || pendiente} className={`${BOTON_CLARO} h-9 px-3`}>
                    <ChevronLeft className="h-4 w-4" aria-hidden />
                    Anterior
                  </button>
                  <span className="px-1 text-[13px] tabular-nums text-[#3D4238]">
                    Página {numero.format(pagina.pagina)} de {numero.format(paginas)}
                  </span>
                  <button type="button" onClick={() => navegar({ pagina: pagina.pagina + 1 })} disabled={pagina.pagina >= paginas || pendiente} className={`${BOTON_CLARO} h-9 px-3`}>
                    Siguiente
                    <ChevronRight className="h-4 w-4" aria-hidden />
                  </button>
                </nav>
              ) : null}
            </div>
          </section>
        </div>
      )}

      {/* Panel de filtros del teléfono: tipo, etiqueta, origen, responsable, orden, exportar y elegir varios. */}
      <Hoja
        abierta={hojaFiltros}
        onCerrar={() => setHojaFiltros(false)}
        titulo="Filtrar contactos"
        descripcion="Filtrá por tipo, etiqueta, origen o responsable, elegí el orden o bajá la lista para Excel."
        pie={
          <div className="flex gap-2">
            <button type="button" onClick={() => limpiar()} disabled={!activos} className={CLASE_BOTON_SECUNDARIO}>
              Limpiar
            </button>
            <button type="button" onClick={() => setHojaFiltros(false)} className={`${CLASE_BOTON_PRIMARIO} flex-1`}>
              {pendiente ? 'Buscando…' : `Ver ${numero.format(total)} ${total === 1 ? 'contacto' : 'contactos'}`}
            </button>
          </div>
        }
      >
        <div className="space-y-4">
          <SelectCampo label="Tipo" todas="Todos los tipos" valor={filtros.tipo} opciones={opcionesTipo} onCambiar={(v) => navegar({ tipo: v as TipoContacto | '' })} />
          <SelectCampo label="Etiqueta" todas="Todas las etiquetas" valor={filtros.etiqueta} opciones={opcionesEtiqueta} onCambiar={(v) => navegar({ etiqueta: v })} />
          <SelectCampo label="Origen" todas="Todos los orígenes" valor={filtros.origen} opciones={opcionesOrigen} onCambiar={(v) => navegar({ origen: v })} />
          <SelectCampo label="Responsable" todas="Todos los responsables" valor={filtros.responsable} opciones={opcionesResponsable} onCambiar={(v) => navegar({ responsable: v })} />
          <label className="flex min-h-11 items-center justify-between gap-3 rounded-xl border border-[#E6E7E0] px-3">
            <span className="text-[14px] text-[#141613]">Solo con conversación</span>
            <input type="checkbox" checked={filtros.conversacion} onChange={(e) => navegar({ conversacion: e.target.checked })} className="h-5 w-5 accent-[#141613]" />
          </label>
          <SelectCampo label="Ordenar por" valor={filtros.orden} opciones={ORDENES.map((o): [string, string] => [o.id, o.label])} onCambiar={(v) => navegar({ orden: v as FiltrosContactos['orden'] })} />
          <div className="grid grid-cols-2 gap-2 border-t border-[#E9ECE3] pt-4">
            <button
              type="button"
              onClick={() => {
                setHojaFiltros(false);
                setEligiendoMovil(true);
              }}
              className={M_BOTON_CLARO}
            >
              <CheckSquare className="h-4 w-4" aria-hidden />
              Elegir varios
            </button>
            <button type="button" onClick={() => exportar(false)} disabled={exportando || total === 0} className={M_BOTON_CLARO}>
              {exportando ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Download className="h-4 w-4" aria-hidden />}
              Exportar
            </button>
          </div>
          <p className="text-center text-[11.5px] text-[#6F7568]">Exportar baja la lista como se ve: búsqueda, filtros y orden.</p>
        </div>
      </Hoja>

      <AccionesLote
        cantidad={cantidadElegida}
        ids={[...elegidos]}
        todos={todosFiltro}
        filtros={claveFiltros}
        equipo={equipo}
        etiquetas={opciones.etiquetas}
        exportando={exportando}
        onExportar={() => exportar(true)}
        onSoltar={soltarSeleccion}
        onHecho={(texto) => {
          setAviso(crear(texto));
          soltarSeleccion();
          startTransition(() => router.refresh());
        }}
        onError={(texto) => setAviso(crear(texto, { tono: 'error' }))}
      />

      <NuevoContacto abierta={nuevoAbierto} onCerrar={cerrarNuevo} />
      <AvisoFlotante aviso={aviso} onCerrar={() => setAviso(null)} />
    </div>
  );
}

const M_RESUMEN_FILTRO =
  'inline-flex min-h-11 min-w-0 items-center gap-1 rounded-lg text-[12px] text-[#6F7568] transition active:text-[#151914] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#151914]/20';

/** Fila del teléfono: avatar, nombre, "Empresa · hace 5 min" y el tipo a la derecha. */
function FilaMovil({ c, eligiendo, elegido, onElegir }: { c: ContactoFila; eligiendo: boolean; elegido: boolean; onElegir: () => void }) {
  const linea = `${c.empresa || origenLabel(c.origen)} · ${fechaRelativa(c.ultimo_contacto_at ?? c.created_at)}`;
  const contenido = (
    <>
      {eligiendo ? (
        <span aria-hidden className={`grid h-[22px] w-[22px] shrink-0 place-items-center rounded-md border ${elegido ? 'border-[#141813] bg-[#141813] text-white' : 'border-[#C9CCC2] bg-white'}`}>
          {elegido ? (
            <svg viewBox="0 0 12 12" className="h-3 w-3">
              <path d="M2.5 6.2l2.2 2.2 4.8-4.9" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          ) : null}
        </span>
      ) : null}
      <AvatarContacto c={c} tam={37} className="!bg-[#F4F5EF] !text-[#6F7568]" />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[13.5px] font-semibold tracking-[-0.01em] text-[#151914]">{nombreCompleto(c)}</span>
        <span className="mt-1 block truncate text-[11.5px] text-[#6F7568]">{linea}</span>
      </span>
      <ChipTipo tipo={c.tipo} className="!h-[22px] !rounded-lg !px-2 !text-[11px]" />
    </>
  );
  const clase = 'flex min-h-[72px] w-full items-center gap-2.5 py-3.5 text-left transition active:bg-[#F4F5EF]';
  if (eligiendo) {
    return (
      <button type="button" onClick={onElegir} aria-pressed={elegido} className={clase}>
        {contenido}
      </button>
    );
  }
  return (
    <Link href={`/contactos/${c.id}`} className={clase}>
      {contenido}
    </Link>
  );
}

/** Filtro activo en el teléfono: se ve qué está aplicado y se quita con un toque (44 px de alto). */
function ChipQuitar({ children, onQuitar }: { children: ReactNode; onQuitar: () => void }) {
  return (
    <button type="button" onClick={onQuitar} className="group inline-flex min-h-11 max-w-full items-center focus-visible:outline-none">
      <span className="inline-flex h-[30px] max-w-full items-center gap-1 rounded-lg bg-[#EEF8D6] pl-2.5 pr-2 text-[11.5px] font-medium text-[#4D6E16] transition group-active:brightness-95 group-focus-visible:ring-2 group-focus-visible:ring-[#151914]/25">
        <span className="truncate">{children}</span>
        <X className="h-3 w-3 shrink-0" aria-hidden />
      </span>
      <span className="sr-only">(quitar filtro)</span>
    </button>
  );
}

/** Filtro de escritorio: un select nativo con forma de pastilla. Activo, en lima suave. */
function PildoraFiltro({ etiqueta, todas, valor, opciones, onCambiar }: { etiqueta: string; todas: string; valor: string; opciones: [string, string][]; onCambiar: (v: string) => void }) {
  return (
    <span className="relative inline-flex">
      <select
        aria-label={etiqueta}
        value={valor}
        onChange={(e) => onCambiar(e.target.value)}
        className={`h-10 max-w-[12.5rem] cursor-pointer appearance-none truncate rounded-full pl-4 pr-9 text-[13px] font-medium ring-1 ring-inset transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[#141613]/30 ${
          valor ? 'bg-[#EEF8D6] text-[#4A6B17] ring-[#DDEFB8]' : 'bg-white text-[#3D4238] ring-black/[0.08] hover:bg-[#F6F7F2]'
        }`}
      >
        <option value="">{todas}</option>
        {opciones.map(([id, label]) => (
          <option key={id} value={id}>
            {label}
          </option>
        ))}
      </select>
      <ChevronDown className={`pointer-events-none absolute right-3.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 ${valor ? 'text-[#4A6B17]' : 'text-[#7C8176]'}`} aria-hidden />
    </span>
  );
}

function SelectCampo({ label, todas, valor, opciones, onCambiar }: { label: string; todas?: string; valor: string; opciones: [string, string][]; onCambiar: (v: string) => void }) {
  return (
    <Campo label={label}>
      <select className={CLASE_INPUT} value={valor} onChange={(e) => onCambiar(e.target.value)}>
        {todas !== undefined ? <option value="">{todas}</option> : null}
        {opciones.map(([id, l]) => (
          <option key={id} value={id}>
            {l}
          </option>
        ))}
      </select>
    </Campo>
  );
}
