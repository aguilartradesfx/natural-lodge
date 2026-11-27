'use client';

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useTransition, type DragEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import * as Menu from '@radix-ui/react-dropdown-menu';
import { ArrowRightLeft, Check, ChevronDown, Clock, Columns3, Loader2, Plus, Search, Settings2, SlidersHorizontal, UserRound, X } from 'lucide-react';
import { AvisoFlotante, Hoja, Vacio, api, dinero, mensajeError, nombreCompleto, type DatosAviso } from '@/components/panel/comun';
import {
  BOTON_CLARO,
  BOTON_OSCURO,
  EncabezadoEscritorio,
  EncabezadoMovil,
  M_BOTON_CLARO,
  M_BOTON_ICONO,
  M_BOTON_OSCURO,
  M_BUSCADOR,
  M_BUSCADOR_INPUT,
  M_NOTA,
  M_TARJETA,
  SEGMENTO_CONTENEDOR,
  SegmentoMovil,
  VacioMovil,
  pildoraMovil,
  segmento,
} from '@/components/panel/disenio';
import { tinteEtapa } from '@/lib/pipeline/colores';
import {
  agruparPorEtapa,
  avanceEtapa,
  coincideFiltros,
  diasEnEtapa,
  hayFiltros,
  indiceInsercion,
  ordenEntre,
  planMovimiento,
  textoDias,
  totalesPorMoneda,
  vecinasEn,
} from '@/lib/pipeline/reglas';
import type { EtapaTablero, FiltroEstado, FiltrosTablero, PersonaEquipo, PipelineTablero, TarjetaOportunidad } from '@/lib/pipeline/tipos';
import { HojaAjustesPipeline } from './HojaAjustesPipeline';
import { HojaMover, type PedidoMover } from './HojaMover';
import { HojaOportunidad } from './HojaOportunidad';
import { inicialesPersona, nombresEquipo, personaDeCorreo } from './equipo';

// Tablero de oportunidades, portado del Pipeline de EcoViva (estilo Bond).
//
// Escritorio (lg): columnas con el tinte pastel de cada etapa, encabezado con conteo y
// valor, tarjetas con valor, barra de avance, responsable y días en la etapa. Las
// tarjetas se arrastran entre columnas (HTML5 nativo, sin librerías) y cada una tiene
// además «Mover a…» (menú accesible con teclado). Soltar en una etapa "perdida" pide el
// motivo (opcional). Cada columna muestra 40 tarjetas y "Ver más".
//
// Teléfono y tableta: una etapa a la vez (selector con su conteo) y las tarjetas de esa
// etapa con "Mover", que abre un panel inferior. Nada de arrastrar.

const POR_PAGINA = 40;
const numero = new Intl.NumberFormat('es-CR');

const ESTADOS: { id: FiltroEstado; label: string }[] = [
  { id: 'todas', label: 'Todas' },
  { id: 'abiertas', label: 'Abiertas' },
  { id: 'ganadas', label: 'Ganadas' },
  { id: 'perdidas', label: 'Perdidas' },
];

const SIN_FILTROS: FiltrosTablero = { texto: '', responsable: '', estado: 'todas' };

const esEscritorio = () => window.matchMedia('(min-width: 1024px)').matches;

function textoTotales(t: { moneda: string; total: number }[]): string {
  return t.map((x) => dinero(x.total, x.moneda)).join(' + ');
}

export function Tablero({
  pipelines,
  pipelineId,
  tarjetas: inicial,
  equipo,
  email,
  ahoraIso,
}: {
  pipelines: PipelineTablero[];
  pipelineId: string;
  tarjetas: TarjetaOportunidad[];
  equipo: PersonaEquipo[];
  email: string;
  ahoraIso: string;
}) {
  const router = useRouter();
  const [cambiando, iniciarTransicion] = useTransition();
  const pipeline = pipelines.find((p) => p.id === pipelineId) ?? pipelines[0];
  const etapas = pipeline.etapas;
  const ahora = useMemo(() => new Date(ahoraIso), [ahoraIso]);

  // Las tarjetas viven en el estado (para mover al instante); cuando el servidor manda
  // datos nuevos (otro pipeline, router.refresh) se reemplazan.
  const [base, setBase] = useState(inicial);
  const [tarjetas, setTarjetas] = useState(inicial);
  const [visibles, setVisibles] = useState<Record<string, number>>({});
  const [etapaMovil, setEtapaMovil] = useState(() => etapas[0]?.id ?? '');
  if (base !== inicial) {
    setBase(inicial);
    setTarjetas(inicial);
    if (!etapas.some((e) => e.id === etapaMovil)) setEtapaMovil(etapas[0]?.id ?? '');
  }

  const [filtros, setFiltros] = useState<FiltrosTablero>(SIN_FILTROS);
  const [aviso, setAviso] = useState<DatosAviso | null>(null);
  const [enVuelo, setEnVuelo] = useState<ReadonlySet<string>>(() => new Set());
  const [hojaOp, setHojaOp] = useState<{ abierta: boolean; tarjeta: TarjetaOportunidad | null; etapa?: string; n: number }>({ abierta: false, tarjeta: null, n: 0 });
  const [hojaAjustes, setHojaAjustes] = useState<{ abierta: boolean; n: number }>({ abierta: false, n: 0 });
  const [hojaFiltros, setHojaFiltros] = useState(false);
  const [pedidoMover, setPedidoMover] = useState<(PedidoMover & { anterior?: string | null; siguiente?: string | null }) | null>(null);
  const [arrastre, setArrastre] = useState<{ id: string; de: string } | null>(null);
  const [destino, setDestino] = useState<{ etapa: string; indice: number } | null>(null);
  const [alto, setAlto] = useState<string>();
  const tablero = useRef<HTMLDivElement>(null);
  const idAviso = useRef(0);

  const avisar = useCallback((texto: string, tono?: 'error') => setAviso({ id: ++idAviso.current, texto, tono }), []);

  const nombres = useMemo(() => nombresEquipo(equipo), [equipo]);
  const yo = useMemo(() => personaDeCorreo(equipo, email), [equipo, email]);
  const porId = useMemo(() => new Map(equipo.map((p) => [p.id, p])), [equipo]);

  const filtradas = useMemo(() => tarjetas.filter((t) => coincideFiltros(t, filtros)), [tarjetas, filtros]);
  const columnas = useMemo(() => agruparPorEtapa(etapas, filtradas), [etapas, filtradas]);
  const completas = useMemo(() => agruparPorEtapa(etapas, tarjetas), [etapas, tarjetas]);
  const conteos = useMemo(() => new Map([...completas.entries()].map(([k, v]) => [k, v.length])), [completas]);

  const totales = useMemo(() => {
    const abiertas = tarjetas.filter((t) => t.estado === 'abierta');
    return {
      abiertas: abiertas.length,
      valor: totalesPorMoneda(abiertas),
      ganadas: tarjetas.filter((t) => t.estado === 'ganada').length,
    };
  }, [tarjetas]);

  // El tablero ocupa el alto que queda en la pantalla y cada columna hace scroll por dentro.
  const medir = useCallback(() => {
    const el = tablero.current;
    if (!el || !esEscritorio()) return;
    const arriba = el.getBoundingClientRect().top + window.scrollY;
    let abajo = 0;
    const main = el.closest('main');
    for (let p: HTMLElement | null = el.parentElement; p; p = p.parentElement) {
      abajo += parseFloat(getComputedStyle(p).paddingBottom) || 0;
      if (p === main) break;
    }
    const valor = `max(26rem, calc(100dvh - ${Math.round(arriba + abajo)}px))`;
    setAlto((v) => (v === valor ? v : valor));
  }, []);

  useLayoutEffect(() => {
    medir();
  });

  useEffect(() => {
    window.addEventListener('resize', medir);
    return () => window.removeEventListener('resize', medir);
  }, [medir]);

  function cambiarPipeline(id: string) {
    if (id === pipeline.id) return;
    setFiltros(SIN_FILTROS);
    setVisibles({});
    iniciarTransicion(() => router.push(`/pipeline?p=${id}`));
  }

  function elegirEtapaMovil(id: string) {
    setEtapaMovil(id);
  }

  /**
   * Mueve una tarjeta. Cambio optimista: la tarjeta salta al instante y se revierte si
   * el servidor dice que no. Sin vecinas, va arriba de la columna.
   */
  async function mover(t: TarjetaOportunidad, etapaId: string, vecinas: { anterior: TarjetaOportunidad | null; siguiente: TarjetaOportunidad | null } | null, motivo: string | null) {
    const destinoEtapa = etapas.find((e) => e.id === etapaId);
    if (!destinoEtapa) return;
    const columna = (completas.get(etapaId) ?? []).filter((x) => x.id !== t.id);
    const orden =
      vecinas && (vecinas.anterior || vecinas.siguiente)
        ? ordenEntre(vecinas.anterior?.orden ?? null, vecinas.siguiente?.orden ?? null)
        : ordenEntre(null, null, columna[0]?.orden ?? null);
    const { cambios, cambioEtapa } = planMovimiento(t, destinoEtapa, orden, { motivoPerdida: motivo, ahora: new Date() });
    setTarjetas((xs) => xs.map((x) => (x.id === t.id ? { ...x, ...cambios } : x)));
    setEnVuelo((s) => new Set(s).add(t.id));
    try {
      const r = await api<{ tarjeta: TarjetaOportunidad }>(`/api/pipeline/oportunidades/${t.id}/mover`, {
        method: 'POST',
        body: { etapa_id: etapaId, anterior_id: vecinas?.anterior?.id ?? null, siguiente_id: vecinas?.siguiente?.id ?? null, motivo_perdida: motivo },
      });
      setTarjetas((xs) => xs.map((x) => (x.id === t.id ? r.tarjeta : x)));
      if (cambioEtapa) avisar(`${t.nombre} → ${destinoEtapa.nombre}`);
    } catch (e) {
      setTarjetas((xs) => xs.map((x) => (x.id === t.id ? t : x)));
      avisar(`No se pudo mover a ${destinoEtapa.nombre}. ${mensajeError(e, '')}`.trim(), 'error');
      throw e;
    } finally {
      setEnVuelo((s) => {
        const n = new Set(s);
        n.delete(t.id);
        return n;
      });
    }
  }

  /** Desde «Mover a…» o al soltar: una etapa perdida pide el motivo antes de mover. */
  function pedirMovimiento(t: TarjetaOportunidad, etapaId: string, vecinas: { anterior: TarjetaOportunidad | null; siguiente: TarjetaOportunidad | null } | null = null) {
    const e = etapas.find((x) => x.id === etapaId);
    if (!e) return;
    if (e.tipo === 'perdida' && t.etapa_id !== etapaId) {
      setPedidoMover({ tarjeta: t, destinoFijo: etapaId, anterior: vecinas?.anterior?.id ?? null, siguiente: vecinas?.siguiente?.id ?? null });
      return;
    }
    void mover(t, etapaId, vecinas, null).catch(() => {});
  }

  async function confirmarHojaMover(t: TarjetaOportunidad, etapaId: string, motivo: string | null) {
    const p = pedidoMover;
    const col = completas.get(etapaId) ?? [];
    const vecinas = p?.destinoFijo
      ? { anterior: col.find((x) => x.id === p.anterior) ?? null, siguiente: col.find((x) => x.id === p.siguiente) ?? null }
      : null;
    await mover(t, etapaId, vecinas, motivo);
  }

  // ── Arrastrar y soltar (escritorio) ──

  function alArrastrarSobre(e: DragEvent<HTMLElement>, etapaId: string) {
    if (!arrastre) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    const nodos = [...e.currentTarget.querySelectorAll<HTMLElement>('[data-tarjeta]')];
    const centros = nodos.map((n) => {
      const r = n.getBoundingClientRect();
      return r.top + r.height / 2;
    });
    const indice = indiceInsercion(centros, e.clientY);
    setDestino((d) => (d && d.etapa === etapaId && d.indice === indice ? d : { etapa: etapaId, indice }));
  }

  function alSalir(e: DragEvent<HTMLElement>, etapaId: string) {
    if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
    setDestino((d) => (d?.etapa === etapaId ? null : d));
  }

  function alSoltar(e: DragEvent<HTMLElement>, etapaId: string) {
    e.preventDefault();
    const a = arrastre;
    const d = destino;
    setArrastre(null);
    setDestino(null);
    if (!a) return;
    const t = tarjetas.find((x) => x.id === a.id);
    if (!t) return;
    const visiblesCol = (columnas.get(etapaId) ?? []).slice(0, visibles[etapaId] ?? POR_PAGINA);
    const indice = d?.etapa === etapaId ? d.indice : visiblesCol.length;
    const { anterior, siguiente, sinCambio } = vecinasEn(visiblesCol, indice, t.id);
    if (sinCambio && t.etapa_id === etapaId) return;
    pedirMovimiento(t, etapaId, {
      anterior: anterior ? (tarjetas.find((x) => x.id === anterior.id) ?? null) : null,
      siguiente: siguiente ? (tarjetas.find((x) => x.id === siguiente.id) ?? null) : null,
    });
  }

  // ── Hojas ──

  function abrirNueva(etapa?: string) {
    setHojaOp((h) => ({ abierta: true, tarjeta: null, etapa, n: h.n + 1 }));
  }

  function abrirEditar(t: TarjetaOportunidad) {
    setHojaOp((h) => ({ abierta: true, tarjeta: t, n: h.n + 1 }));
  }

  function guardada(t: TarjetaOportunidad, nueva: boolean) {
    setHojaOp((h) => ({ ...h, abierta: false }));
    setTarjetas((xs) => (nueva ? [...xs, t] : xs.map((x) => (x.id === t.id ? t : x))));
    if (nueva) setEtapaMovil(t.etapa_id);
    avisar(nueva ? 'Oportunidad creada.' : 'Oportunidad guardada.');
  }

  function borrada(id: string) {
    setHojaOp((h) => ({ ...h, abierta: false }));
    setTarjetas((xs) => xs.filter((x) => x.id !== id));
    avisar('Oportunidad borrada.');
  }

  function ajustesGuardados() {
    setHojaAjustes((h) => ({ ...h, abierta: false }));
    avisar('Ajustes guardados.');
    iniciarTransicion(() => router.refresh());
  }

  const filtrando = hayFiltros(filtros);
  const opcionesResponsable = [
    { id: '', label: 'Todo el equipo' },
    ...(yo ? [{ id: yo.id, label: 'Mis oportunidades' }] : []),
    { id: 'sin', label: 'Sin responsable' },
    ...equipo.filter((p) => p.id !== yo?.id).map((p) => ({ id: p.id, label: nombres.get(p.id) ?? p.nombre })),
  ];

  const bajada = (
    <>
      <span className="font-semibold tabular-nums text-[#141613]">{numero.format(totales.abiertas)}</span> {totales.abiertas === 1 ? 'abierta' : 'abiertas'}
      {totales.valor.length ? (
        <>
          {' · '}
          <span className="font-semibold tabular-nums text-[#141613]">{textoTotales(totales.valor)}</span> en juego
        </>
      ) : null}
      {' · '}
      <span className="font-semibold tabular-nums text-[#141613]">{numero.format(totales.ganadas)}</span> {totales.ganadas === 1 ? 'ganada' : 'ganadas'}
    </>
  );

  return (
    <div>
      <EncabezadoEscritorio
        sobretitulo={pipeline.nombre}
        titulo="Pipeline"
        bajada={bajada}
        acciones={
          <>
            {pipelines.length > 1 ? (
              <div role="group" aria-label="Pipeline" className={SEGMENTO_CONTENEDOR}>
                {pipelines.map((p) => (
                  <button key={p.id} type="button" aria-pressed={p.id === pipeline.id} onClick={() => cambiarPipeline(p.id)} className={`${segmento(p.id === pipeline.id)} max-w-[220px] truncate`}>
                    {p.nombre}
                  </button>
                ))}
              </div>
            ) : null}
            <button type="button" onClick={() => setHojaAjustes((h) => ({ abierta: true, n: h.n + 1 }))} className={BOTON_CLARO} aria-label="Ajustes del pipeline" title="Ajustes del pipeline">
              <Settings2 className="h-4 w-4" aria-hidden />
              Ajustes
            </button>
            <button type="button" onClick={() => abrirNueva()} className={BOTON_OSCURO}>
              <Plus className="h-4 w-4" aria-hidden />
              Nueva oportunidad
            </button>
          </>
        }
      />

      {/* Filtros de escritorio */}
      <div className="mb-4 hidden flex-wrap items-center gap-2 lg:flex">
        <label className="flex h-10 w-72 items-center gap-2 rounded-full bg-white px-3.5 text-[#7C8176] ring-1 ring-inset ring-black/[0.06] focus-within:ring-[#141613]/25">
          <Search className="h-4 w-4 shrink-0" aria-hidden />
          <input
            value={filtros.texto}
            onChange={(e) => setFiltros((f) => ({ ...f, texto: e.target.value }))}
            placeholder="Buscar oportunidad, contacto o etiqueta"
            aria-label="Buscar en el pipeline"
            className="min-w-0 flex-1 bg-transparent text-[13px] text-[#141613] placeholder:text-[#A3A79C] focus:outline-none"
          />
          {filtros.texto ? (
            <button type="button" onClick={() => setFiltros((f) => ({ ...f, texto: '' }))} aria-label="Borrar la búsqueda" className="grid h-6 w-6 place-items-center rounded-full hover:bg-[#F3F4EF]">
              <X className="h-3.5 w-3.5" />
            </button>
          ) : null}
        </label>
        <label className="relative">
          <span className="sr-only">Responsable</span>
          <UserRound className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#7C8176]" aria-hidden />
          <select
            value={filtros.responsable}
            onChange={(e) => setFiltros((f) => ({ ...f, responsable: e.target.value }))}
            className={`h-10 max-w-[230px] appearance-none truncate rounded-full bg-white pl-9 pr-9 text-[13px] font-medium ring-1 ring-inset focus:outline-none ${filtros.responsable ? 'text-[#141613] ring-[#141613]/30' : 'text-[#3D4238] ring-black/[0.06]'}`}
          >
            {opcionesResponsable.map((o) => (
              <option key={o.id || 'todos'} value={o.id}>
                {o.label}
              </option>
            ))}
          </select>
          <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#7C8176]" aria-hidden />
        </label>
        <div role="group" aria-label="Estado" className={SEGMENTO_CONTENEDOR}>
          {ESTADOS.map((o) => (
            <button key={o.id} type="button" aria-pressed={filtros.estado === o.id} onClick={() => setFiltros((f) => ({ ...f, estado: o.id }))} className={segmento(filtros.estado === o.id)}>
              {o.label}
            </button>
          ))}
        </div>
        {filtrando ? (
          <button type="button" onClick={() => setFiltros(SIN_FILTROS)} className="h-10 rounded-full px-3 text-[13px] font-medium text-[#4A6B17] hover:underline">
            Limpiar filtros · {numero.format(filtradas.length)} de {numero.format(tarjetas.length)}
          </button>
        ) : null}
        <span className="ml-auto hidden text-[12px] text-[#A3A79C] min-[1300px]:inline">Arrastrá las tarjetas o usá «Mover a…»</span>
      </div>

      {/* Teléfono y tableta */}
      <EncabezadoMovil
        titulo="Pipeline"
        bajada={
          <>
            <span className="whitespace-nowrap">{numero.format(totales.abiertas)} abiertas</span>
            {totales.valor.length ? (
              <>
                {' · '}
                <span className="whitespace-nowrap">{textoTotales(totales.valor)} en juego</span>
              </>
            ) : null}
            {' · '}
            <span className="whitespace-nowrap">
              {numero.format(totales.ganadas)} {totales.ganadas === 1 ? 'ganada' : 'ganadas'}
            </span>
          </>
        }
        accion={
          <button type="button" onClick={() => abrirNueva(etapaMovil)} aria-label="Nueva oportunidad" title="Nueva oportunidad" className={M_BOTON_ICONO}>
            <Plus className="h-5 w-5" aria-hidden />
          </button>
        }
      />
      {pipelines.length > 1 ? (
        <SegmentoMovil
          etiqueta="Pipeline"
          opciones={pipelines.map((p) => ({ id: p.id, label: p.nombre.replace(/\s*\(.*\)\s*$/, '') }))}
          valor={pipeline.id}
          onCambiar={cambiarPipeline}
          className="mb-3 lg:hidden"
        />
      ) : null}
      <div className="mb-3.5 flex gap-2 lg:hidden">
        <label className={M_BUSCADOR}>
          <Search className="h-[18px] w-[18px] shrink-0" aria-hidden />
          <input
            value={filtros.texto}
            onChange={(e) => setFiltros((f) => ({ ...f, texto: e.target.value }))}
            placeholder="Buscar en el pipeline"
            aria-label="Buscar en el pipeline"
            className={M_BUSCADOR_INPUT}
          />
        </label>
        <button type="button" onClick={() => setHojaFiltros(true)} aria-label="Filtros y ajustes" className={M_BOTON_ICONO}>
          <SlidersHorizontal className="h-[18px] w-[18px]" aria-hidden />
          {filtros.responsable || filtros.estado !== 'todas' ? <span aria-hidden className="absolute right-[9px] top-[9px] h-2 w-2 rounded-full bg-[#4D6E16]" /> : null}
        </button>
      </div>

      {!etapas.length ? (
        <Vacio texto="Este pipeline no tiene etapas todavía.">
          <button type="button" onClick={() => setHojaAjustes((h) => ({ abierta: true, n: h.n + 1 }))} className={BOTON_OSCURO}>
            Agregar etapas
          </button>
        </Vacio>
      ) : (
        <>
          <EtapaMovil
            etapas={etapas}
            columnas={columnas}
            activa={etapaMovil}
            onElegir={elegirEtapaMovil}
            visibles={visibles}
            onVerMas={(id) => setVisibles((v) => ({ ...v, [id]: (v[id] ?? POR_PAGINA) + POR_PAGINA }))}
            ahora={ahora}
            porId={porId}
            filtrando={filtrando}
            cargando={cambiando}
            enVuelo={enVuelo}
            onAbrir={abrirEditar}
            onMover={(t) => setPedidoMover({ tarjeta: t })}
            onNueva={() => abrirNueva(etapaMovil)}
          />

          <div
            ref={tablero}
            style={{ height: alto }}
            aria-busy={cambiando}
            className={`relative flex min-h-[26rem] gap-4 overflow-x-auto overscroll-x-contain pb-3 transition-opacity max-lg:hidden ${cambiando ? 'pointer-events-none opacity-60' : ''}`}
          >
            {etapas.map((etapa) => (
              <Columna
                key={etapa.id}
                etapa={etapa}
                etapas={etapas}
                tarjetas={columnas.get(etapa.id) ?? []}
                total={conteos.get(etapa.id) ?? 0}
                visibles={visibles[etapa.id] ?? POR_PAGINA}
                onVerMas={() => setVisibles((v) => ({ ...v, [etapa.id]: (v[etapa.id] ?? POR_PAGINA) + POR_PAGINA }))}
                filtrando={filtrando}
                ahora={ahora}
                porId={porId}
                nombres={nombres}
                enVuelo={enVuelo}
                arrastre={arrastre}
                destino={destino?.etapa === etapa.id ? destino.indice : null}
                onArrastrar={(t) => setArrastre({ id: t.id, de: t.etapa_id })}
                onFinArrastre={() => {
                  setArrastre(null);
                  setDestino(null);
                }}
                onSobre={(e) => alArrastrarSobre(e, etapa.id)}
                onSalir={(e) => alSalir(e, etapa.id)}
                onSoltar={(e) => alSoltar(e, etapa.id)}
                onAbrir={abrirEditar}
                onMoverA={(t, id) => pedirMovimiento(t, id)}
                onNueva={() => abrirNueva(etapa.id)}
              />
            ))}
          </div>
        </>
      )}

      {/* Filtros del teléfono */}
      <Hoja abierta={hojaFiltros} onCerrar={() => setHojaFiltros(false)} titulo="Filtros" descripcion="Filtrar el pipeline por responsable y estado">
        <div className="space-y-5">
          <div>
            <p className="mb-2 text-[12px] font-medium text-[#7C8176]">Estado</p>
            <div className="flex flex-wrap gap-1.5">
              {ESTADOS.map((o) => (
                <button key={o.id} type="button" aria-pressed={filtros.estado === o.id} onClick={() => setFiltros((f) => ({ ...f, estado: o.id }))} className={pildoraMovil(filtros.estado === o.id)}>
                  {o.label}
                </button>
              ))}
            </div>
          </div>
          <div>
            <p className="mb-2 text-[12px] font-medium text-[#7C8176]">Responsable</p>
            <div className="flex flex-wrap gap-1.5">
              {opcionesResponsable.map((o) => (
                <button key={o.id || 'todos'} type="button" aria-pressed={filtros.responsable === o.id} onClick={() => setFiltros((f) => ({ ...f, responsable: o.id }))} className={pildoraMovil(filtros.responsable === o.id)}>
                  {o.label}
                </button>
              ))}
            </div>
          </div>
          <div className="flex gap-2 border-t border-[#E9ECE3] pt-4">
            <button
              type="button"
              onClick={() => {
                setHojaFiltros(false);
                setHojaAjustes((h) => ({ abierta: true, n: h.n + 1 }));
              }}
              className={`${M_BOTON_CLARO} flex-1`}
            >
              <Settings2 className="h-4 w-4" aria-hidden /> Ajustes del pipeline
            </button>
            <button type="button" onClick={() => setHojaFiltros(false)} className={`${M_BOTON_OSCURO} flex-1`}>
              Ver {numero.format(filtradas.length)}
            </button>
          </div>
        </div>
      </Hoja>

      <HojaOportunidad
        key={`op-${hojaOp.n}`}
        abierta={hojaOp.abierta}
        oportunidad={hojaOp.tarjeta}
        pipeline={pipeline}
        equipo={equipo}
        etapaInicial={hojaOp.etapa}
        onCerrar={() => setHojaOp((h) => ({ ...h, abierta: false }))}
        onGuardada={guardada}
        onBorrada={borrada}
      />
      <HojaAjustesPipeline
        key={`aj-${pipeline.id}-${hojaAjustes.n}`}
        abierta={hojaAjustes.abierta}
        pipeline={pipeline}
        conteos={conteos}
        onCerrar={() => setHojaAjustes((h) => ({ ...h, abierta: false }))}
        onGuardado={ajustesGuardados}
      />
      <HojaMover
        key={pedidoMover ? `${pedidoMover.tarjeta.id}-${pedidoMover.destinoFijo ?? ''}` : 'cerrada'}
        pedido={pedidoMover}
        etapas={etapas}
        onCerrar={() => setPedidoMover(null)}
        onConfirmar={confirmarHojaMover}
      />
      <AvisoFlotante aviso={aviso} onCerrar={() => setAviso(null)} />
    </div>
  );
}

// ── Escritorio ───────────────────────────────────────────────────

function Columna({
  etapa,
  etapas,
  tarjetas,
  total,
  visibles,
  onVerMas,
  filtrando,
  ahora,
  porId,
  nombres,
  enVuelo,
  arrastre,
  destino,
  onArrastrar,
  onFinArrastre,
  onSobre,
  onSalir,
  onSoltar,
  onAbrir,
  onMoverA,
  onNueva,
}: {
  etapa: EtapaTablero;
  etapas: EtapaTablero[];
  tarjetas: TarjetaOportunidad[];
  total: number;
  visibles: number;
  onVerMas: () => void;
  filtrando: boolean;
  ahora: Date;
  porId: Map<string, PersonaEquipo>;
  nombres: Map<string, string>;
  enVuelo: ReadonlySet<string>;
  arrastre: { id: string; de: string } | null;
  destino: number | null;
  onArrastrar: (t: TarjetaOportunidad) => void;
  onFinArrastre: () => void;
  onSobre: (e: DragEvent<HTMLElement>) => void;
  onSalir: (e: DragEvent<HTMLElement>) => void;
  onSoltar: (e: DragEvent<HTMLElement>) => void;
  onAbrir: (t: TarjetaOportunidad) => void;
  onMoverA: (t: TarjetaOportunidad, etapaId: string) => void;
  onNueva: () => void;
}) {
  const tinte = tinteEtapa(etapa.color);
  const mostradas = tarjetas.slice(0, visibles);
  const valor = totalesPorMoneda(tarjetas);
  const quedan = tarjetas.length - mostradas.length;
  const sobre = destino !== null;

  return (
    <section
      aria-label={`${etapa.nombre}: ${tarjetas.length} oportunidades`}
      onDragOver={onSobre}
      onDragLeave={onSalir}
      onDrop={onSoltar}
      className={`flex w-[284px] shrink-0 flex-col rounded-[20px] border border-dashed transition-shadow ${sobre ? 'shadow-[0_0_0_2px_rgba(20,22,19,0.18)]' : ''}`}
      style={{ background: tinte.fondo, borderColor: tinte.borde }}
    >
      <header className="flex items-start justify-between gap-2 px-4 pb-3 pt-4">
        <div className="min-w-0">
          <h2 className="flex items-center gap-1.5 truncate text-[15px] font-semibold tracking-[-0.01em]" style={{ color: tinte.texto }}>
            {etapa.nombre}
            {etapa.tipo !== 'abierta' ? (
              <span className="rounded-full bg-white/70 px-1.5 py-px text-[10px] font-semibold uppercase tracking-[0.08em]" style={{ color: tinte.texto }}>
                {etapa.tipo === 'ganada' ? 'Ganada' : 'Perdida'}
              </span>
            ) : null}
          </h2>
          <p className="mt-0.5 text-[12px] tabular-nums text-[#7C8176]">
            {numero.format(tarjetas.length)}
            {filtrando && tarjetas.length !== total ? ` de ${numero.format(total)}` : ''} {tarjetas.length === 1 && !filtrando ? 'oportunidad' : 'oportunidades'}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {valor.length ? <span className="pt-0.5 text-[14px] font-semibold tabular-nums text-[#141613]">{textoTotales(valor)}</span> : null}
          <button
            type="button"
            onClick={onNueva}
            aria-label={`Nueva oportunidad en ${etapa.nombre}`}
            title={`Nueva oportunidad en ${etapa.nombre}`}
            className="grid h-7 w-7 place-items-center rounded-full text-[#7C8176] transition hover:bg-white/80 hover:text-[#141613]"
          >
            <Plus className="h-4 w-4" />
          </button>
        </div>
      </header>

      <ul className="min-h-0 flex-1 space-y-2.5 overflow-y-auto overscroll-y-contain px-3 pb-3">
        {mostradas.length === 0 ? (
          <li
            className={`rounded-2xl border border-dashed px-2 py-6 text-center text-[12px] text-[#A3A79C] ${sobre ? 'border-[#141613]/30 bg-white/60' : 'border-black/10'}`}
          >
            {sobre ? 'Soltá acá' : filtrando ? 'Nada con estos filtros' : 'Sin oportunidades'}
          </li>
        ) : null}
        {mostradas.map((t, i) => (
          <TarjetaEscritorio
            key={t.id}
            t={t}
            etapas={etapas}
            ahora={ahora}
            responsable={t.responsable_id ? porId.get(t.responsable_id) : undefined}
            nombreResponsable={t.responsable_id ? nombres.get(t.responsable_id) : undefined}
            ocupado={enVuelo.has(t.id)}
            arrastrando={arrastre?.id === t.id}
            lineaArriba={destino === i}
            lineaAbajo={destino === mostradas.length && i === mostradas.length - 1}
            chip={tinte.chip}
            textoChip={tinte.texto}
            onArrastrar={() => onArrastrar(t)}
            onFinArrastre={onFinArrastre}
            onAbrir={() => onAbrir(t)}
            onMoverA={(id) => onMoverA(t, id)}
          />
        ))}
        {quedan > 0 ? (
          <li>
            <button
              type="button"
              onClick={onVerMas}
              className="flex h-10 w-full items-center justify-center rounded-2xl border border-dashed bg-white/40 text-[13px] font-medium transition hover:bg-white/80"
              style={{ borderColor: tinte.borde, color: tinte.texto }}
            >
              Ver {numero.format(Math.min(POR_PAGINA, quedan))} más · quedan {numero.format(quedan)}
            </button>
          </li>
        ) : null}
      </ul>
    </section>
  );
}

function TarjetaEscritorio({
  t,
  etapas,
  ahora,
  responsable,
  nombreResponsable,
  ocupado,
  arrastrando,
  lineaArriba,
  lineaAbajo,
  chip,
  textoChip,
  onArrastrar,
  onFinArrastre,
  onAbrir,
  onMoverA,
}: {
  t: TarjetaOportunidad;
  etapas: EtapaTablero[];
  ahora: Date;
  responsable?: PersonaEquipo;
  nombreResponsable?: string;
  ocupado: boolean;
  arrastrando: boolean;
  lineaArriba: boolean;
  lineaAbajo: boolean;
  chip: string;
  textoChip: string;
  onArrastrar: () => void;
  onFinArrastre: () => void;
  onAbrir: () => void;
  onMoverA: (etapaId: string) => void;
}) {
  const progreso = avanceEtapa(t.etapa_id, etapas);
  const dias = diasEnEtapa(t.etapa_cambiada_at, ahora);
  const contacto = t.contacto ? nombreCompleto(t.contacto) : null;
  const extra = t.totalEtiquetas - Math.min(2, t.etiquetas.length);

  return (
    <li
      data-tarjeta
      draggable={!ocupado}
      onDragStart={(e) => {
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', t.id);
        onArrastrar();
      }}
      onDragEnd={onFinArrastre}
      className={`group relative cursor-grab rounded-2xl border border-black/[0.04] bg-white p-4 shadow-[0_1px_2px_rgba(20,28,16,0.04),0_8px_24px_-16px_rgba(20,28,16,0.25)] transition hover:border-black/10 active:cursor-grabbing ${
        arrastrando ? 'opacity-40' : ''
      } ${ocupado ? 'opacity-70' : ''}`}
    >
      {lineaArriba ? <span aria-hidden className="pointer-events-none absolute -top-[7px] left-1 right-1 h-[3px] rounded-full bg-[#141613]" /> : null}
      {lineaAbajo ? <span aria-hidden className="pointer-events-none absolute -bottom-[7px] left-1 right-1 h-[3px] rounded-full bg-[#141613]" /> : null}

      <div className="flex items-start justify-between gap-2">
        <button
          type="button"
          onClick={onAbrir}
          draggable={false}
          className="line-clamp-2 min-w-0 text-left text-[14px] font-semibold leading-snug text-[#141613] after:absolute after:inset-0 after:rounded-2xl focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-[#141613]/30"
        >
          {t.nombre}
        </button>
        <MenuMover t={t} etapas={etapas} ocupado={ocupado} onMoverA={onMoverA} />
      </div>

      {t.contacto && contacto ? (
        <Link
          href={`/contactos/${t.contacto.id}`}
          draggable={false}
          className="relative z-10 mt-1 inline-flex max-w-full items-center gap-1 text-[12px] text-[#7C8176] hover:text-[#141613] hover:underline"
        >
          <UserRound className="h-3 w-3 shrink-0" aria-hidden />
          <span className="truncate">{contacto}</span>
        </Link>
      ) : (
        <p className="mt-1 text-[12px] text-[#A3A79C]">Sin contacto</p>
      )}

      {t.valor !== null ? <p className="mt-3 text-[20px] font-semibold leading-none tracking-[-0.02em] tabular-nums text-[#141613]">{dinero(t.valor, t.moneda)}</p> : null}

      {progreso !== null ? (
        <div className="mt-3 h-1 overflow-hidden rounded-full bg-[#EFF0EA]" role="img" aria-label={`Avance en el embudo: ${Math.round(progreso * 100)} %`}>
          <div className={`h-full rounded-full ${progreso < 0.4 ? 'bg-[#C6F36B]' : progreso < 1 ? 'bg-[#3A8A2E]' : 'bg-[#123A2A]'}`} style={{ width: `${Math.round(progreso * 100)}%` }} />
        </div>
      ) : t.motivo_perdida ? (
        <p className="mt-2.5 line-clamp-2 text-[12px] italic text-[#7C8176]">«{t.motivo_perdida}»</p>
      ) : null}

      {t.etiquetas.length ? (
        <div className="mt-3 flex flex-wrap gap-1">
          {t.etiquetas.slice(0, 2).map((e) => (
            <span key={e} className="max-w-[118px] truncate rounded-full bg-[#F0F1EC] px-2 py-0.5 text-[11px] font-medium text-[#3D4238]">
              {e}
            </span>
          ))}
          {extra > 0 ? <span className="rounded-full px-1.5 py-0.5 text-[11px] text-[#A3A79C]">+{extra}</span> : null}
        </div>
      ) : null}

      <div className="mt-3 flex items-center justify-between gap-2">
        {responsable ? (
          <span className="grid h-7 min-w-7 place-items-center rounded-lg px-1 text-[11px] font-semibold" style={{ background: chip, color: textoChip }} title={`Responsable: ${nombreResponsable ?? responsable.nombre}`}>
            {inicialesPersona(responsable.nombre)}
          </span>
        ) : (
          <span className="grid h-7 w-7 place-items-center rounded-lg border border-dashed border-[#D2D4CC] text-[#A3A79C]" title="Sin responsable">
            <UserRound className="h-3.5 w-3.5" aria-hidden />
            <span className="sr-only">Sin responsable</span>
          </span>
        )}
        <span className="inline-flex items-center gap-1 truncate text-[12px] text-[#7C8176]" title="Tiempo en esta etapa">
          <Clock className="h-3.5 w-3.5 shrink-0 opacity-70" aria-hidden />
          {dias === 0 ? 'Hoy en la etapa' : `${textoDias(dias)} en la etapa`}
        </span>
      </div>
    </li>
  );
}

/** «Mover a…»: la alternativa a arrastrar (teclado, lectores de pantalla). */
function MenuMover({ t, etapas, ocupado, onMoverA }: { t: TarjetaOportunidad; etapas: EtapaTablero[]; ocupado: boolean; onMoverA: (etapaId: string) => void }) {
  return (
    <Menu.Root modal={false}>
      <Menu.Trigger
        disabled={ocupado}
        aria-label={`Mover ${t.nombre} a otra etapa`}
        title="Mover a…"
        className="relative z-10 -mr-1 -mt-0.5 inline-flex h-7 shrink-0 items-center gap-1 rounded-full bg-white px-2 text-[11px] font-medium text-[#3D4238] ring-1 ring-inset ring-black/[0.08] transition hover:bg-[#F6F7F2] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#141613]/30 disabled:cursor-wait data-[state=open]:bg-[#F6F7F2]"
      >
        {ocupado ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <ArrowRightLeft className="h-3.5 w-3.5" aria-hidden />}
        Mover
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Content align="end" sideOffset={4} className="z-50 min-w-[13rem] rounded-2xl bg-white p-1.5 text-[13px] shadow-[0_24px_60px_-20px_rgba(20,28,16,0.35)] ring-1 ring-black/[0.06]">
          <Menu.Label className="px-2.5 pb-1 pt-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-[#A3A79C]">Mover a…</Menu.Label>
          {etapas.map((e) => {
            const actual = e.id === t.etapa_id;
            return (
              <Menu.Item
                key={e.id}
                disabled={actual}
                onSelect={() => onMoverA(e.id)}
                className="flex h-9 cursor-pointer select-none items-center gap-2.5 rounded-xl px-2.5 text-[#3D4238] outline-none data-[disabled]:cursor-default data-[highlighted]:bg-[#F3F4EF] data-[disabled]:text-[#A3A79C]"
              >
                <span className="h-2.5 w-2.5 shrink-0 rounded-full ring-1 ring-inset ring-black/10" style={{ background: tinteEtapa(e.color).borde }} aria-hidden />
                <span className="min-w-0 flex-1 truncate">{e.nombre}</span>
                {actual ? <Check className="h-3.5 w-3.5" aria-label="etapa actual" /> : e.tipo !== 'abierta' ? <span className="text-[11px] text-[#A3A79C]">{e.tipo === 'ganada' ? 'ganada' : 'perdida'}</span> : null}
              </Menu.Item>
            );
          })}
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  );
}

// ── Teléfono y tableta ───────────────────────────────────────────

function EtapaMovil({
  etapas,
  columnas,
  activa,
  onElegir,
  visibles,
  onVerMas,
  ahora,
  porId,
  filtrando,
  cargando,
  enVuelo,
  onAbrir,
  onMover,
  onNueva,
}: {
  etapas: EtapaTablero[];
  columnas: Map<string, TarjetaOportunidad[]>;
  activa: string;
  onElegir: (id: string) => void;
  visibles: Record<string, number>;
  onVerMas: (id: string) => void;
  ahora: Date;
  porId: Map<string, PersonaEquipo>;
  filtrando: boolean;
  cargando: boolean;
  enVuelo: ReadonlySet<string>;
  onAbrir: (t: TarjetaOportunidad) => void;
  onMover: (t: TarjetaOportunidad) => void;
  onNueva: () => void;
}) {
  const etapa = etapas.find((e) => e.id === activa) ?? etapas[0];
  const lista = columnas.get(etapa.id) ?? [];
  const mostradas = lista.slice(0, visibles[etapa.id] ?? POR_PAGINA);
  const quedan = lista.length - mostradas.length;
  const tinte = tinteEtapa(etapa.color);
  const valor = totalesPorMoneda(lista);

  return (
    <div aria-busy={cargando} className={`transition-opacity lg:hidden ${cargando ? 'pointer-events-none opacity-60' : ''}`}>
      {/* Select nativo a lo ancho de la tarjeta: abre la lista del sistema con todas las
          etapas y su conteo. Encima se ve la etapa elegida con su distintivo de color. */}
      <div className="relative mb-3.5 rounded-[15px] border border-[#E9ECE3] bg-white focus-within:border-[#151914]/30 focus-within:ring-2 focus-within:ring-[#4D6E16]/30">
        <Columns3 className="pointer-events-none absolute left-3.5 top-1/2 h-[19px] w-[19px] -translate-y-1/2 text-[#151914]" aria-hidden />
        <select
          aria-label="Etapa del pipeline"
          value={etapa.id}
          onChange={(e) => onElegir(e.target.value)}
          className="block min-h-[54px] w-full cursor-pointer appearance-none rounded-[15px] bg-transparent pl-11 pr-28 text-[16px] font-semibold text-transparent focus:outline-none [&>option]:font-normal [&>option]:text-[#151914]"
        >
          {etapas.map((e) => (
            <option key={e.id} value={e.id}>
              {e.nombre} · {numero.format(columnas.get(e.id)?.length ?? 0)}
            </option>
          ))}
        </select>
        <span className="pointer-events-none absolute inset-y-0 left-11 right-28 flex items-center truncate text-[16px] font-semibold tracking-[-0.01em] text-[#151914]" aria-hidden>
          {etapa.nombre}
        </span>
        <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center gap-2.5" aria-hidden>
          <ChevronDown className="h-4 w-4 text-[#151914]" />
          <span className="rounded-lg px-2 py-1 text-[11px] font-semibold leading-none tabular-nums" style={{ background: tinte.chip, color: tinte.texto }}>
            {numero.format(lista.length)}
          </span>
        </span>
      </div>

      {lista.length === 0 ? (
        <div className={M_TARJETA}>
          <VacioMovil
            icono={<Columns3 className="h-[18px] w-[18px]" aria-hidden />}
            titulo={filtrando ? 'Nada con estos filtros' : 'No hay oportunidades en esta etapa'}
            texto={filtrando ? 'Probá con otra búsqueda o quitá los filtros.' : undefined}
          >
            {!filtrando ? (
              <button type="button" onClick={onNueva} className={M_BOTON_CLARO}>
                <Plus className="h-4 w-4" aria-hidden /> Nueva oportunidad
              </button>
            ) : null}
          </VacioMovil>
        </div>
      ) : (
        <ul aria-label={`${etapa.nombre}: ${numero.format(lista.length)} oportunidades`} className="space-y-2.5">
          {mostradas.map((t) => (
            <TarjetaMovil
              key={t.id}
              t={t}
              ahora={ahora}
              responsable={t.responsable_id ? porId.get(t.responsable_id) : undefined}
              ocupado={enVuelo.has(t.id)}
              onAbrir={() => onAbrir(t)}
              onMover={() => onMover(t)}
            />
          ))}
        </ul>
      )}

      {quedan > 0 ? (
        <button type="button" onClick={() => onVerMas(etapa.id)} className={`${M_BOTON_CLARO} mt-3 w-full`}>
          Ver {numero.format(Math.min(POR_PAGINA, quedan))} más · quedan {numero.format(quedan)}
        </button>
      ) : null}

      <p className={`mt-4 ${M_NOTA}`}>
        {numero.format(lista.length)} {lista.length === 1 ? 'oportunidad' : 'oportunidades'} en {etapa.nombre.toLowerCase()}
        {valor.length ? ` · ${textoTotales(valor)}` : ''}.
      </p>
    </div>
  );
}

function TarjetaMovil({
  t,
  ahora,
  responsable,
  ocupado,
  onAbrir,
  onMover,
}: {
  t: TarjetaOportunidad;
  ahora: Date;
  responsable?: PersonaEquipo;
  ocupado: boolean;
  onAbrir: () => void;
  onMover: () => void;
}) {
  const contacto = t.contacto ? nombreCompleto(t.contacto) : null;
  const dias = diasEnEtapa(t.etapa_cambiada_at, ahora);
  return (
    <li className="relative rounded-[17px] border border-[#E9ECE3] bg-white p-[15px]">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          {/* El botón cubre toda la tarjeta (after:inset-0); el contacto y "Mover" quedan por encima. */}
          <button
            type="button"
            onClick={onAbrir}
            className="block max-w-full truncate text-left text-[14px] font-semibold leading-snug tracking-[-0.01em] text-[#151914] after:absolute after:inset-0 after:rounded-[17px] focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-[#4D6E16]/50"
          >
            {t.nombre}
          </button>
          {t.contacto && contacto ? (
            <Link href={`/contactos/${t.contacto.id}`} className="relative z-10 mt-1 block truncate text-[12px] font-medium text-[#4D6E16]">
              {contacto}
            </Link>
          ) : (
            <p className="mt-1 text-[12px] text-[#6F7568]">Sin contacto</p>
          )}
        </div>
        {t.valor !== null ? <span className="shrink-0 pt-px text-[13px] font-semibold tabular-nums text-[#151914]">{dinero(t.valor, t.moneda)}</span> : null}
      </div>
      <div className="mt-[9px] flex items-center justify-between gap-2 border-t border-[#E9ECE3] pt-2.5">
        <span className="flex min-w-0 items-center gap-2.5">
          <span
            aria-hidden={!responsable}
            title={responsable ? `Responsable: ${responsable.nombre}` : undefined}
            className="grid h-[37px] w-[37px] shrink-0 place-items-center rounded-full bg-[#F4F5EF] text-[11px] font-semibold text-[#6F7568]"
          >
            {responsable ? inicialesPersona(responsable.nombre) : <UserRound className="h-4 w-4" aria-hidden />}
          </span>
          <span className="truncate text-[11.5px] text-[#6F7568]">{dias === 0 ? 'Entró hoy' : `${textoDias(dias)} en la etapa`}</span>
        </span>
        <button type="button" onClick={onMover} disabled={ocupado} aria-label={`Mover de etapa: ${t.nombre}`} className={`${M_BOTON_CLARO} relative z-10`}>
          {ocupado ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <ArrowRightLeft className="h-4 w-4" aria-hidden />}
          Mover
        </button>
      </div>
    </li>
  );
}

