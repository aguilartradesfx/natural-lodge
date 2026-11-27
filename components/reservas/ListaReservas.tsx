'use client';

import { useEffect, useRef, useState, useTransition, type FormEvent, type ReactNode } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowRight, BedDouble, CalendarDays, ChevronRight, LogIn, LogOut, RefreshCw, Search, X } from 'lucide-react';
import {
  BOTON_CLARO,
  Delta,
  ETIQUETA,
  EncabezadoEscritorio,
  EncabezadoMovil,
  M_BUSCADOR,
  M_BUSCADOR_INPUT,
  M_DESTACADA,
  M_ETIQUETA,
  M_LISTA,
  M_METRICA,
  M_NOTA,
  M_TARJETA,
  M_TITULO,
  NUMERO_GRANDE,
  SEGMENTO_CONTENEDOR,
  SegmentoMovil,
  TARJETA,
  TARJETA_OSCURA,
  VacioMovil,
  segmento,
} from '@/components/panel/disenio';
import { ErrorCaja, Vacio, dinero } from '@/components/panel/comun';
import type { ReservaFila, ResumenReservas, VistaReservas } from '@/lib/reservas/consultas';
import {
  CANAL_RESERVA,
  agruparPorMes,
  canalReserva,
  esPrueba,
  estadoEstadia,
  etiquetaMes,
  habitacionTexto,
  inicialesHuesped,
  monto,
  nombreHuesped,
  noches,
  personas,
  personasTexto,
  textoEstadia,
} from '@/lib/reservas/estadia';
import { deltaPorcentual, plural } from '@/lib/inicio/calculos';
import { BarraCanales, ChipEstadoOrbe, ChipPrueba, TileFecha, diaCorto, etiquetaDiaAgenda, rangoFechas, tonoTile } from './piezas';

// Reservas del lodge (Orbe). Encabezado con lo de hoy (tarjeta verde), las noches y el valor
// del mes y el canal de venta; vistas Hoy / Próximas / Pasadas / Canceladas / Todas y un
// buscador por nombre, correo, teléfono o código. La vista y la búsqueda viven en la URL
// (?vista=&q=&mas=) para que "atrás" desde una ficha vuelva a la misma lista.
// Escritorio: tabla ancha agrupada por mes. Teléfono: filas con la fecha en baldosa.

const numero = new Intl.NumberFormat('es-CR');

const VISTAS_UI: { id: VistaReservas; label: string; corta: string; uno: string; varios: string; orden: string; vacio: string }[] = [
  { id: 'hoy', label: 'Hoy', corta: 'Hoy', uno: 'reserva hoy', varios: 'reservas hoy', orden: 'llegan, se van y se quedan', vacio: 'Hoy no llega ni se va nadie.' },
  { id: 'proximas', label: 'Próximas', corta: 'Próximas', uno: 'próxima', varios: 'próximas', orden: 'por fecha de llegada', vacio: 'No hay reservas por delante.' },
  { id: 'pasadas', label: 'Pasadas', corta: 'Pasadas', uno: 'pasada', varios: 'pasadas', orden: 'la última salida primero', vacio: 'Todavía no hay estadías terminadas.' },
  { id: 'canceladas', label: 'Canceladas', corta: 'Cancel.', uno: 'cancelada', varios: 'canceladas', orden: 'por fecha de llegada', vacio: 'No hay reservas canceladas.' },
  { id: 'todas', label: 'Todas', corta: 'Todas', uno: 'reserva', varios: 'reservas', orden: 'la llegada más lejana primero', vacio: 'Todavía no hay reservas.' },
];

export interface DatosListaReservas {
  hoy: string;
  vista: VistaReservas;
  q: string;
  limite: number;
  resumen: ResumenReservas | null;
  proxima: ReservaFila | null;
  filas: ReservaFila[];
  hayMas: boolean;
  error: string | null;
}

function hrefLista(vista: VistaReservas, q = '', mas?: number): string {
  const p = new URLSearchParams();
  p.set('vista', vista);
  if (q) p.set('q', q);
  if (mas) p.set('mas', String(mas));
  return `/reservas?${p.toString()}`;
}

function bajada(r: ResumenReservas | null, proxima: ReservaFila | null): string {
  if (!r) return 'No se pudo leer el resumen de hoy.';
  const partes = [
    r.llegan_hoy ? `${plural(r.llegan_hoy, 'llega', 'llegan')} hoy` : null,
    r.se_van_hoy ? plural(r.se_van_hoy, 'se va', 'se van') : null,
    r.personas_en_casa ? `${plural(r.personas_en_casa, 'huésped', 'huéspedes')} en casa` : null,
  ].filter(Boolean);
  if (partes.length) return `${partes.join(' · ')}.`;
  if (proxima?.check_in) return `Hoy no llega ni se va nadie. Próxima llegada: ${diaCorto(proxima.check_in)}.`;
  return 'Hoy no llega ni se va nadie.';
}

function nombreMes(inicio: string | undefined): string {
  return inicio ? etiquetaMes(inicio.slice(0, 7)).replace(/ \d{4}$/, '').toLowerCase() : 'este mes';
}

export function ListaReservas({ d }: { d: DatosListaReservas }) {
  const router = useRouter();
  const [texto, setTexto] = useState(d.q);
  const [qMostrada, setQMostrada] = useState(d.q);
  const [pendiente, iniciar] = useTransition();
  const ultimo = useRef(d.q);

  // Si la búsqueda cambia desde afuera (atrás / adelante del navegador), el campo la sigue.
  if (qMostrada !== d.q) {
    setQMostrada(d.q);
    setTexto(d.q);
  }
  useEffect(() => {
    ultimo.current = d.q;
  }, [d.q]);

  // La búsqueda va a la URL medio segundo después de dejar de escribir.
  useEffect(() => {
    const t = texto.trim();
    if (t === ultimo.current) return;
    const id = window.setTimeout(() => {
      ultimo.current = t;
      iniciar(() => router.replace(hrefLista(d.vista, t), { scroll: false }));
    }, 450);
    return () => window.clearTimeout(id);
  }, [texto, d.vista, router]);

  function enviar(e: FormEvent) {
    e.preventDefault();
    const t = texto.trim();
    ultimo.current = t;
    iniciar(() => router.replace(hrefLista(d.vista, t), { scroll: false }));
  }

  function limpiar() {
    setTexto('');
    ultimo.current = '';
    iniciar(() => router.replace(hrefLista(d.vista), { scroll: false }));
  }

  function cambiarVista(v: VistaReservas) {
    setTexto('');
    ultimo.current = '';
    iniciar(() => router.push(hrefLista(v), { scroll: false }));
  }

  const buscando = !!d.q;
  const total = d.resumen?.vistas[d.vista];
  const vistaUi = VISTAS_UI.find((v) => v.id === d.vista) ?? VISTAS_UI[1];
  const textoBajada = bajada(d.resumen, d.proxima);

  return (
    <div className="lg:pb-6">
      <EncabezadoEscritorio
        sobretitulo="Lodge · desde Orbe"
        titulo="Reservas"
        bajada={textoBajada}
        acciones={
          <span className="inline-flex items-center gap-1.5 text-[12.5px] text-[#7C8176]">
            <RefreshCw className="h-3.5 w-3.5" aria-hidden />
            Llegan solas desde Orbe
          </span>
        }
      />
      <EncabezadoMovil titulo="Reservas" bajada={textoBajada} />

      <Indicadores d={d} />

      {/* ── Filtros de escritorio: vistas y buscador en una fila ── */}
      <div className="mb-4 mt-6 hidden items-center justify-between gap-3 lg:flex">
        <div role="group" aria-label="Vista" className={SEGMENTO_CONTENEDOR}>
          {VISTAS_UI.map((v) => {
            const activa = !buscando && d.vista === v.id;
            const n = d.resumen?.vistas[v.id];
            return (
              <button key={v.id} type="button" aria-pressed={activa} onClick={() => cambiarVista(v.id)} className={`${segmento(activa)} inline-flex items-center gap-1.5`}>
                {v.label}
                {n !== undefined ? <span className={`text-[11.5px] tabular-nums ${activa ? 'text-white/60' : 'text-[#A3A79C]'}`}>{numero.format(n)}</span> : null}
              </button>
            );
          })}
        </div>
        <form role="search" onSubmit={enviar} className="relative w-[240px] shrink-0 xl:w-[270px] 2xl:w-[320px]">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#A3A79C]" aria-hidden />
          <input
            type="text"
            inputMode="search"
            enterKeyHint="search"
            autoComplete="off"
            spellCheck={false}
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            placeholder="Buscar nombre o código…"
            aria-label="Buscar reservas por nombre, correo, teléfono o código"
            className={`h-10 w-full rounded-full bg-white pl-10 text-[13px] text-[#141613] ring-1 ring-inset ring-black/[0.08] placeholder:text-[#A3A79C] focus:outline-none focus:ring-2 focus:ring-[#141613]/20 ${texto ? 'pr-9' : 'pr-4'}`}
          />
          {texto ? (
            <button
              type="button"
              onClick={limpiar}
              aria-label="Borrar búsqueda"
              className="absolute right-1 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-full text-[#A3A79C] transition hover:bg-[#F6F7F2] hover:text-[#141613]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          ) : null}
        </form>
      </div>

      {/* ── Filtros del teléfono ── */}
      <div className="mt-5 lg:hidden">
        <form role="search" onSubmit={enviar} className="mb-3 flex">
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
              placeholder="Buscar reservas…"
              aria-label="Buscar reservas por nombre, correo, teléfono o código"
              className={M_BUSCADOR_INPUT}
            />
            {texto ? (
              <button type="button" onClick={limpiar} aria-label="Borrar búsqueda" className="-mr-2.5 grid h-11 w-11 shrink-0 place-items-center rounded-full text-[#6F7568] transition active:bg-[#F4F5EF]">
                <X className="h-4 w-4" aria-hidden />
              </button>
            ) : null}
          </label>
        </form>
        <SegmentoMovil
          opciones={VISTAS_UI.map((v) => ({ id: v.id, label: v.corta }))}
          valor={buscando ? ('' as VistaReservas) : d.vista}
          onCambiar={cambiarVista}
          etiqueta="Vista"
          className="mb-2"
        />
        <p className={`mb-3 px-1 ${M_NOTA}`} aria-live="polite">
          {buscando
            ? `${plural(d.filas.length, 'resultado', 'resultados')}${d.hayMas ? ' o más' : ''} para “${d.q}” en todas las reservas`
            : total !== undefined
              ? `${plural(total, vistaUi.uno, vistaUi.varios)} · ${vistaUi.orden}`
              : null}
        </p>
      </div>

      {buscando ? (
        <p className="mb-3 hidden text-[13px] text-[#7C8176] lg:block" aria-live="polite">
          <span className="font-medium text-[#141613]">{plural(d.filas.length, 'resultado', 'resultados')}</span>
          {d.hayMas ? ' o más' : ''} para “{d.q}” en todas las reservas ·{' '}
          <button type="button" onClick={limpiar} className="font-medium text-[#4A6B17] hover:underline">
            Quitar la búsqueda
          </button>
        </p>
      ) : null}

      <div className={`transition-opacity ${pendiente ? 'opacity-60' : ''}`} aria-busy={pendiente}>
        {d.error ? (
          <ErrorCaja mensaje={d.error} onReintentar={() => router.refresh()} />
        ) : !buscando && d.vista === 'hoy' ? (
          <VistaHoy d={d} />
        ) : d.filas.length === 0 ? (
          buscando ? (
            <Vacio texto={`No hay reservas que coincidan con “${d.q}”.`}>
              <button type="button" onClick={limpiar} className={BOTON_CLARO}>
                Quitar la búsqueda
              </button>
            </Vacio>
          ) : (
            <Vacio icono={<CalendarDays className="h-5 w-5" aria-hidden />} texto={vistaUi.vacio} />
          )
        ) : (
          <>
            <ListaMovil d={d} />
            <Tabla d={d} />
          </>
        )}
      </div>

      {d.resumen?.canales.length ? <CanalesMovil r={d.resumen} /> : null}
    </div>
  );
}

// ── Indicadores (escritorio y teléfono) ──

function Indicadores({ d }: { d: DatosListaReservas }) {
  const r = d.resumen;
  if (!r) return <ErrorCaja mensaje="No se pudo leer el resumen de reservas." />;
  const mes = nombreMes(r.mes?.inicio);
  const mesPrev = nombreMes(r.mes_anterior?.inicio);
  const pctNoches = deltaPorcentual(r.mes.noches, r.mes_anterior.noches);
  const pctValor = deltaPorcentual(r.mes.valor, r.mes_anterior.valor);
  const totalCanales = r.canales.reduce((a, c) => a + c.reservas, 0);

  const tresHoy = [
    { icono: <LogIn className="h-4 w-4" aria-hidden />, n: r.llegan_hoy, label: r.llegan_hoy === 1 ? 'Llega' : 'Llegan', sub: r.personas_llegan ? plural(r.personas_llegan, 'huésped', 'huéspedes') : 'nadie' },
    { icono: <LogOut className="h-4 w-4" aria-hidden />, n: r.se_van_hoy, label: r.se_van_hoy === 1 ? 'Se va' : 'Se van', sub: r.personas_se_van ? plural(r.personas_se_van, 'huésped', 'huéspedes') : 'nadie' },
    { icono: <BedDouble className="h-4 w-4" aria-hidden />, n: r.se_quedan, label: r.se_quedan === 1 ? 'Se queda' : 'Se quedan', sub: 'de otras noches' },
  ];

  return (
    <>
      {/* Escritorio */}
      <div className="hidden gap-4 lg:grid lg:grid-cols-2 xl:grid-cols-[1.3fr_1fr_1fr_1.3fr] xl:gap-5">
        <section className={`flex flex-col p-6 ${TARJETA_OSCURA}`}>
          <div className="flex items-start justify-between gap-3">
            <h2 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-white/60">Hoy en el lodge</h2>
            <span className="rounded-full bg-white/10 px-2.5 py-1 text-[12px] font-medium text-[#C6F36B]">{diaCorto(`${d.hoy}T12:00:00-06:00`)}</span>
          </div>
          <p className="mt-4 flex items-baseline gap-2.5">
            <span className="text-[48px] font-semibold leading-none tracking-[-0.045em] tabular-nums">{numero.format(r.personas_en_casa)}</span>
            <span className="text-[14px] text-white/70">{r.personas_en_casa === 1 ? 'huésped' : 'huéspedes'} en casa esta noche</span>
          </p>
          <div className="mt-5 grid grid-cols-3 gap-2">
            {tresHoy.map((t) => (
              <div key={t.label} className="rounded-2xl bg-white/[0.06] px-3 py-2.5">
                <span className="flex items-center gap-1.5 text-[12px] text-white/60">
                  {t.icono}
                  {t.label}
                </span>
                <span className={`mt-1 block text-[24px] font-semibold leading-none tabular-nums tracking-[-0.03em] ${t.n ? 'text-[#C6F36B]' : 'text-white'}`}>{numero.format(t.n)}</span>
                <span className="mt-1 block truncate text-[11px] text-white/45">{t.sub}</span>
              </div>
            ))}
          </div>
          <div className="mt-auto pt-4 text-[12.5px]">
            {d.proxima?.check_in ? (
              <Link href={`/reservas/${d.proxima.id}`} className="group flex items-center justify-between gap-3 rounded-xl text-white/60 transition hover:text-white">
                <span className="min-w-0 truncate">
                  Próxima llegada · <span className="font-medium text-white">{nombreHuesped(d.proxima)}</span>, {etiquetaDiaAgenda(d.proxima.check_in, d.hoy).toLowerCase()}
                </span>
                <ArrowRight className="h-3.5 w-3.5 shrink-0 text-[#C6F36B] transition group-hover:translate-x-0.5" aria-hidden />
              </Link>
            ) : (
              <span className="text-white/50">No hay llegadas por delante.</span>
            )}
          </div>
        </section>

        <Kpi
          etiqueta={`Noches · ${mes}`}
          valor={numero.format(r.mes.noches)}
          delta={pctNoches !== null ? <Delta valor={pctNoches} /> : null}
          grafico={<BarrasMeses meses={r.meses ?? []} campo="noches" />}
          pie={
            <>
              <span className="font-medium text-[#141613]">{plural(r.mes.reservas, 'llegada', 'llegadas')}</span> · {plural(r.mes.personas, 'huésped', 'huéspedes')}
              <span className="block text-[#A3A79C]">{pctNoches !== null ? `vs. ${mesPrev}` : `${mesPrev}: ${plural(r.mes_anterior.noches, 'noche', 'noches')}`}</span>
            </>
          }
        />
        <Kpi
          etiqueta={`Valor · ${mes}`}
          valor={dinero(r.mes.valor)}
          delta={pctValor !== null ? <Delta valor={pctValor} /> : null}
          grafico={<BarrasMeses meses={r.meses ?? []} campo="valor" />}
          pie={
            <>
              {r.mes.noches ? (
                <>
                  <span className="font-medium text-[#141613]">{dinero(r.mes.valor / r.mes.noches)}</span> por noche en promedio
                </>
              ) : (
                <>llegadas de {mes}, en USD</>
              )}
              <span className="block text-[#A3A79C]">{pctValor !== null ? `vs. ${mesPrev}` : `${mesPrev}: ${dinero(r.mes_anterior.valor)}`}</span>
            </>
          }
        />
        <section className={`flex flex-col border p-5 ${TARJETA}`}>
          <div className="flex items-center justify-between gap-2">
            <h2 className={ETIQUETA}>Canal de venta</h2>
            <span className="text-[12px] text-[#A3A79C]">{plural(totalCanales, 'reserva', 'reservas')}</span>
          </div>
          <div className="mt-4">
            {totalCanales ? <CanalesLista canales={r.canales} /> : <p className="py-4 text-[13px] text-[#7C8176]">Sin reservas todavía.</p>}
          </div>
        </section>
      </div>

      {/* Teléfono */}
      <div className="lg:hidden">
        <section aria-label="Hoy en el lodge" className={M_DESTACADA}>
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-white/55">Hoy en el lodge</p>
              <h2 className="mt-1.5 text-[20px] font-semibold leading-tight tracking-[-0.03em]">
                {r.personas_en_casa ? `${plural(r.personas_en_casa, 'huésped', 'huéspedes')} en casa` : 'Nadie en casa esta noche'}
              </h2>
            </div>
            <span className="grid h-[42px] w-[42px] shrink-0 place-items-center rounded-[13px] bg-white/[0.08] text-[#C2F567]">
              <BedDouble className="h-[19px] w-[19px]" strokeWidth={1.7} aria-hidden />
            </span>
          </div>
          <div className="mt-4 grid grid-cols-3 gap-2">
            {tresHoy.map((t) => (
              <div key={t.label} className="rounded-[14px] bg-white/[0.07] px-2.5 py-2">
                <span className={`block text-[22px] font-semibold leading-tight tabular-nums ${t.n ? 'text-[#C2F567]' : 'text-white'}`}>{numero.format(t.n)}</span>
                <span className="block truncate text-[11.5px] text-white/60">{t.label}</span>
              </div>
            ))}
          </div>
          {d.proxima?.check_in ? (
            <Link href={`/reservas/${d.proxima.id}`} className="mt-3 flex min-h-11 items-center justify-between gap-2 text-[12.5px] text-[#C0D2C7]">
              <span className="min-w-0 truncate">
                Próxima: <span className="font-medium text-white">{nombreHuesped(d.proxima)}</span> · {diaCorto(d.proxima.check_in)}
              </span>
              <ArrowRight className="h-4 w-4 shrink-0 text-[#C2F567]" aria-hidden />
            </Link>
          ) : null}
        </section>
        <div className="mt-[13px] grid grid-cols-2 gap-2.5">
          <div className={`${M_METRICA} min-w-0`}>
            <span className="block text-[11.5px] text-[#6F7568]">Noches · {mes}</span>
            <strong className="mt-1 block text-[28px] font-semibold leading-[1.3] tracking-[-0.03em] tabular-nums text-[#151914]">{numero.format(r.mes.noches)}</strong>
            <span className="block text-[11.5px] leading-snug text-[#4D6E16]">{plural(r.mes.reservas, 'llegada', 'llegadas')}</span>
          </div>
          <div className={`${M_METRICA} min-w-0`}>
            <span className="block text-[11.5px] text-[#6F7568]">Valor · {mes}</span>
            <strong className="mt-1 block truncate text-[28px] font-semibold leading-[1.3] tracking-[-0.03em] tabular-nums text-[#151914]">{dinero(r.mes.valor)}</strong>
            <span className="block text-[11.5px] leading-snug text-[#4D6E16]">
              {pctValor !== null ? `${pctValor > 0 ? '+' : pctValor < 0 ? '−' : ''}${Math.abs(pctValor)} % vs. ${mesPrev}` : `${mesPrev}: ${dinero(r.mes_anterior.valor)}`}
            </span>
          </div>
        </div>
      </div>
    </>
  );
}

function Kpi({ etiqueta, valor, delta, pie, grafico }: { etiqueta: string; valor: string; delta?: ReactNode; pie: ReactNode; grafico?: ReactNode }) {
  return (
    <section className={`flex flex-col border p-5 ${TARJETA}`}>
      <h2 className={ETIQUETA}>{etiqueta}</h2>
      <p className="mt-4 flex items-baseline gap-2">
        <span className={NUMERO_GRANDE}>{valor}</span>
        {delta}
      </p>
      {grafico ? <div className="mt-5">{grafico}</div> : null}
      <p className="mt-auto pt-4 text-[12px] leading-snug text-[#7C8176]">{pie}</p>
    </section>
  );
}

const MES_CORTO = new Intl.DateTimeFormat('es-CR', { month: 'short', timeZone: 'UTC' });

/** Barras por mes de llegada (el anterior, el actual en tinta y los cuatro siguientes). */
function BarrasMeses({ meses, campo }: { meses: ResumenReservas['meses']; campo: 'noches' | 'valor' }) {
  if (meses.length < 2) return null;
  const max = Math.max(1, ...meses.map((m) => m[campo]));
  const ALTO = 56;
  const formato = (n: number) => (campo === 'valor' ? dinero(n) : numero.format(n));
  return (
    <figure aria-label={`${campo === 'noches' ? 'Noches' : 'Valor'} por mes de llegada: ${meses.map((m) => `${m.mes} ${formato(m[campo])}`).join('; ')}`}>
      <div className="flex items-end gap-1.5" style={{ height: ALTO }}>
        {meses.map((m, i) => (
          <span key={m.mes} title={`${etiquetaMes(m.mes)}: ${formato(m[campo])}`} className="flex min-w-0 flex-1 items-end self-stretch">
            <span
              className={`w-full rounded-b-[2px] rounded-t-[4px] ${i === 1 ? 'bg-[#141613]' : i === 0 ? 'bg-[#E6E7E0]' : 'bg-[#C6F36B]'}`}
              style={{ height: m[campo] ? Math.max(4, Math.round((m[campo] / max) * ALTO)) : 2 }}
            />
          </span>
        ))}
      </div>
      <div className="mt-1.5 flex gap-1.5" aria-hidden>
        {meses.map((m, i) => (
          <span key={m.mes} className={`min-w-0 flex-1 text-center text-[10.5px] ${i === 1 ? 'font-semibold text-[#141613]' : 'text-[#A3A79C]'}`}>
            {MES_CORTO.format(new Date(`${m.mes}-15T12:00:00Z`)).replace(/\./g, '')}
          </span>
        ))}
      </div>
    </figure>
  );
}

function CanalesLista({ canales }: { canales: ResumenReservas['canales'] }) {
  const filas = canales.filter((c) => c.reservas > 0);
  const total = filas.reduce((a, c) => a + c.reservas, 0);
  const max = Math.max(1, ...filas.map((c) => c.reservas));
  return (
    <ul className="space-y-2">
      {filas.map((c) => (
        <li key={c.canal}>
          <span className="flex items-baseline justify-between gap-3 text-[13px]">
            <span className="flex min-w-0 items-center gap-2 truncate text-[#3D4238]">
              <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: CANAL_RESERVA[c.canal]?.color }} aria-hidden />
              {CANAL_RESERVA[c.canal]?.label ?? c.canal}
            </span>
            <span className="shrink-0 tabular-nums">
              <span className="font-semibold text-[#141613]">{numero.format(c.reservas)}</span>
              <span className="ml-1.5 text-[12px] text-[#A3A79C]">{Math.round((c.reservas / total) * 100)} %</span>
            </span>
          </span>
          <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-[#F1F2EC]" aria-hidden>
            <span className="block h-full rounded-full" style={{ width: `${Math.max(2, (c.reservas / max) * 100)}%`, background: CANAL_RESERVA[c.canal]?.color }} />
          </span>
        </li>
      ))}
    </ul>
  );
}

function CanalesMovil({ r }: { r: ResumenReservas }) {
  const total = r.canales.reduce((a, c) => a + c.reservas, 0);
  if (!total) return null;
  return (
    <section className="mt-6 lg:hidden">
      <div className="mb-2 flex min-h-10 items-center justify-between gap-2">
        <h2 className={M_TITULO}>Canal de venta</h2>
        <span className={M_NOTA}>{plural(total, 'reserva', 'reservas')}</span>
      </div>
      <div className={`${M_TARJETA} p-[17px]`}>
        <BarraCanales canales={r.canales} />
      </div>
    </section>
  );
}

// ── Vista "Hoy": llegan, se van, en casa ──

function VistaHoy({ d }: { d: DatosListaReservas }) {
  const llegan = d.filas.filter((r) => estadoEstadia(r, d.hoy) === 'llega_hoy');
  const seVan = d.filas.filter((r) => estadoEstadia(r, d.hoy) === 'se_va_hoy');
  const enCasa = d.filas.filter((r) => estadoEstadia(r, d.hoy) === 'en_casa');
  const columnas: { titulo: string; filas: ReservaFila[]; vacio: string; icono: ReactNode }[] = [
    { titulo: 'Llegan hoy', filas: llegan, vacio: 'Nadie llega hoy.', icono: <LogIn className="h-4 w-4" aria-hidden /> },
    { titulo: 'Se van hoy', filas: seVan, vacio: 'Nadie se va hoy.', icono: <LogOut className="h-4 w-4" aria-hidden /> },
    { titulo: 'Se quedan', filas: enCasa, vacio: 'Nadie más en casa.', icono: <BedDouble className="h-4 w-4" aria-hidden /> },
  ];

  if (!d.filas.length) {
    return (
      <Vacio icono={<CalendarDays className="h-5 w-5" aria-hidden />} texto="Hoy no llega ni se va nadie.">
        {d.proxima?.check_in ? (
          <Link href={hrefLista('proximas')} className={BOTON_CLARO}>
            Próxima llegada: {diaCorto(d.proxima.check_in)} · {nombreHuesped(d.proxima)}
            <ArrowRight className="h-4 w-4" aria-hidden />
          </Link>
        ) : null}
      </Vacio>
    );
  }

  return (
    <>
      <div className="hidden gap-4 lg:grid lg:grid-cols-3 xl:gap-5">
        {columnas.map((c) => (
          <section key={c.titulo} className={`flex flex-col border p-5 ${TARJETA}`}>
            <div className="flex items-center justify-between gap-2">
              <h2 className={`${ETIQUETA} flex items-center gap-1.5`}>
                {c.icono}
                {c.titulo}
              </h2>
              <span className="text-[13px] font-semibold tabular-nums text-[#141613]">{numero.format(c.filas.length)}</span>
            </div>
            {c.filas.length ? (
              <ul className="mt-3 divide-y divide-[#EEEFE8]">
                {c.filas.map((r) => (
                  <li key={r.id}>
                    <FilaCompacta r={r} hoy={d.hoy} />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="my-auto py-8 text-center text-[13px] text-[#7C8176]">{c.vacio}</p>
            )}
          </section>
        ))}
      </div>
      <div className="space-y-5 lg:hidden">
        {columnas.map((c) => (
          <section key={c.titulo}>
            <h2 className={`mb-2 px-1 ${M_ETIQUETA}`}>
              {c.titulo} · {c.filas.length}
            </h2>
            {c.filas.length ? (
              <ul className={M_LISTA}>
                {c.filas.map((r) => (
                  <li key={r.id}>
                    <FilaMovil r={r} hoy={d.hoy} />
                  </li>
                ))}
              </ul>
            ) : (
              <div className={M_TARJETA}>
                <VacioMovil titulo={c.vacio} />
              </div>
            )}
          </section>
        ))}
      </div>
    </>
  );
}

function FilaCompacta({ r, hoy }: { r: ReservaFila; hoy: string }) {
  const m = monto(r);
  return (
    <Link href={`/reservas/${r.id}`} className="-mx-2 flex items-center gap-3 rounded-xl px-2 py-2.5 transition hover:bg-[#F6F7F2]">
      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[#F1F2EC] text-[12px] font-semibold text-[#3D4238]" aria-hidden>
        {inicialesHuesped(r)}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex min-w-0 items-center gap-1.5">
          <span className="truncate text-[14px] font-medium text-[#141613]">{nombreHuesped(r)}</span>
          {esPrueba(r) ? <ChipPrueba /> : null}
        </span>
        <span className="block truncate text-[12px] text-[#7C8176]">
          {rangoFechas(r, hoy)} · {habitacionTexto(r)} · {personasTexto(r.adultos, r.ninos)}
        </span>
      </span>
      {m !== null ? <span className="shrink-0 text-[13px] font-semibold tabular-nums text-[#141613]">{dinero(m, r.moneda ?? 'USD')}</span> : null}
    </Link>
  );
}

// ── Teléfono: filas agrupadas por mes ──

function fechaGrupo(d: DatosListaReservas) {
  return (r: ReservaFila) => (d.vista === 'pasadas' && !d.q ? r.check_out : r.check_in);
}

function ListaMovil({ d }: { d: DatosListaReservas }) {
  const grupos = agruparPorMes(d.filas, fechaGrupo(d));
  return (
    <div className="space-y-5 lg:hidden">
      {grupos.map((g) => (
        <section key={g.clave} aria-label={g.etiqueta}>
          <h2 className={`mb-2 flex items-baseline justify-between px-1 ${M_ETIQUETA}`}>
            <span>{g.etiqueta}</span>
            <span className="tabular-nums">{g.filas.length}</span>
          </h2>
          <ul className={M_LISTA}>
            {g.filas.map((r) => (
              <li key={r.id}>
                <FilaMovil r={r} hoy={d.hoy} />
              </li>
            ))}
          </ul>
        </section>
      ))}
      <Mas d={d} />
    </div>
  );
}

function FilaMovil({ r, hoy }: { r: ReservaFila; hoy: string }) {
  const m = monto(r);
  const n = noches(r);
  return (
    <Link href={`/reservas/${r.id}`} className="flex min-h-[72px] items-center gap-3 py-3">
      <TileFecha iso={r.check_in} tono={tonoTile(r, hoy)} />
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5">
          <span className="truncate text-[13.5px] font-semibold tracking-[-0.01em] text-[#151914]">{nombreHuesped(r)}</span>
          {esPrueba(r) ? <ChipPrueba /> : null}
        </span>
        <span className="mt-0.5 block truncate text-[11.5px] text-[#6F7568]">
          {plural(n, 'noche', 'noches')} · {habitacionTexto(r)} · {personas(r) || '—'} pers.
        </span>
        <span className="mt-0.5 block truncate text-[11.5px] text-[#4D6E16]">{textoEstadia(r, hoy)}</span>
      </span>
      <span className="flex shrink-0 flex-col items-end gap-1">
        {m !== null ? <span className="text-[13px] font-semibold tabular-nums text-[#151914]">{dinero(m, r.moneda ?? 'USD')}</span> : null}
        <ChipEstadoOrbe estado={r.estado} className="!h-5 !px-2 !text-[11px]" />
      </span>
    </Link>
  );
}

function Mas({ d }: { d: DatosListaReservas }) {
  if (!d.hayMas) return null;
  return (
    <div className="flex items-center justify-between gap-3 px-1 lg:border-t lg:border-[#E6E7E0] lg:px-5 lg:py-3">
      <p className="text-[12px] text-[#7C8176] lg:text-[13px]">
        Mostrando <span className="font-medium tabular-nums text-[#141613]">{numero.format(d.filas.length)}</span>
        {d.resumen && !d.q ? <> de {numero.format(d.resumen.vistas[d.vista])}</> : null}
      </p>
      <Link href={hrefLista(d.vista, d.q, d.limite + 60)} scroll={false} className={BOTON_CLARO}>
        Ver más
      </Link>
    </div>
  );
}

// ── Escritorio: tabla agrupada por mes ──

const COLUMNAS =
  'grid-cols-[minmax(0,2.2fr)_minmax(0,1.6fr)_minmax(0,1.1fr)_minmax(0,0.9fr)_minmax(0,1.2fr)_16px] xl:grid-cols-[minmax(0,2.1fr)_minmax(0,1.6fr)_minmax(0,1.05fr)_minmax(0,0.95fr)_minmax(0,0.85fr)_minmax(0,1.1fr)_minmax(0,1.15fr)_16px]';

function Tabla({ d }: { d: DatosListaReservas }) {
  const grupos = agruparPorMes(d.filas, fechaGrupo(d));
  const porSalida = d.vista === 'pasadas' && !d.q;
  return (
    <section aria-label="Reservas" className={`hidden overflow-hidden border lg:block ${TARJETA}`}>
      <div
        aria-hidden
        className={`grid ${COLUMNAS} items-center gap-4 whitespace-nowrap border-b border-[#E6E7E0] px-5 py-3 text-[11px] font-semibold uppercase tracking-[0.12em] text-[#7C8176]`}
      >
        <span>Huésped</span>
        <span>Estadía</span>
        <span>Habitación</span>
        <span className="hidden xl:block">Personas</span>
        <span className="text-right">Monto</span>
        <span className="hidden xl:block">Canal</span>
        <span>Estado</span>
        <span />
      </div>
      {grupos.map((g) => {
        const nochesMes = g.filas.reduce((a, r) => a + (r.estado === 'Cancel' ? 0 : noches(r) * Math.max(1, r.cantidad_habitaciones ?? 1)), 0);
        return (
          <div key={g.clave}>
            <div className="flex items-baseline justify-between gap-3 border-b border-[#E6E7E0]/70 bg-[#F8F8F4] px-5 py-2">
              <span className="text-[12px] font-semibold uppercase tracking-[0.12em] text-[#3D4238]">{g.etiqueta}</span>
              <span className="text-[12px] text-[#A3A79C]">
                {plural(g.filas.length, 'reserva', 'reservas')}
                {nochesMes ? ` · ${plural(nochesMes, 'noche', 'noches')}` : ''}
                {porSalida ? ' · por fecha de salida' : ''}
              </span>
            </div>
            <ul className="divide-y divide-[#E6E7E0]/70">
              {g.filas.map((r) => (
                <li key={r.id}>
                  <FilaTabla r={r} hoy={d.hoy} />
                </li>
              ))}
            </ul>
          </div>
        );
      })}
      <Mas d={d} />
    </section>
  );
}

function FilaTabla({ r, hoy }: { r: ReservaFila; hoy: string }) {
  const m = monto(r);
  const n = noches(r);
  const canal = canalReserva(r);
  const nombre = nombreHuesped(r);
  const cancelada = r.estado === 'Cancel';
  return (
    <div className={`group relative grid ${COLUMNAS} items-center gap-4 px-5 py-3 transition hover:bg-[#F6F7F2]`}>
      {/* Toda la fila abre la reserva; el nombre lleva a la ficha del contacto. */}
      <Link href={`/reservas/${r.id}`} aria-label={`Ver la reserva de ${nombre}`} className="absolute inset-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#141613]/25" />
      <span className="flex min-w-0 items-center gap-3">
        <TileFecha iso={r.check_in} tono={tonoTile(r, hoy)} className="!h-[42px] !w-[40px] !rounded-xl" />
        <span className="min-w-0">
          <span className="flex min-w-0 items-center gap-1.5">
            {r.contacto_id ? (
              <Link href={`/contactos/${r.contacto_id}`} className="relative z-[1] truncate text-[14px] font-medium text-[#141613] underline-offset-2 hover:underline" title="Ver la ficha del contacto">
                {nombre}
              </Link>
            ) : (
              <span className="truncate text-[14px] font-medium text-[#141613]">{nombre}</span>
            )}
            {esPrueba(r) ? <ChipPrueba className="relative z-[1]" /> : null}
          </span>
          <span className="block truncate text-[12px] text-[#7C8176]">{r.id_reserva_principal}</span>
        </span>
      </span>
      <span className="min-w-0">
        <span className={`block truncate text-[13.5px] tabular-nums ${cancelada ? 'text-[#A3A79C] line-through' : 'text-[#141613]'}`}>{rangoFechas(r, hoy)}</span>
        <span className="block truncate text-[12px] text-[#7C8176]">
          {plural(n, 'noche', 'noches')}
          {cancelada ? '' : ` · ${textoEstadia(r, hoy).toLowerCase()}`}
        </span>
      </span>
      <span className="truncate text-[13px] text-[#3D4238]">{habitacionTexto(r)}</span>
      <span className="hidden truncate text-[13px] text-[#3D4238] xl:block">{personasTexto(r.adultos, r.ninos).replace(' · ', ', ')}</span>
      <span className="min-w-0 text-right">
        <span className="block truncate text-[13.5px] font-semibold tabular-nums text-[#141613]">{m !== null ? dinero(m, r.moneda ?? 'USD') : '—'}</span>
        {m !== null && n > 0 ? <span className="block truncate text-[11.5px] tabular-nums text-[#A3A79C]">{dinero(m / n, r.moneda ?? 'USD')}/noche</span> : null}
      </span>
      <span className="hidden min-w-0 xl:block">
        <span className="flex items-center gap-1.5 truncate text-[13px] text-[#3D4238]">
          <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: CANAL_RESERVA[canal].color }} aria-hidden />
          {CANAL_RESERVA[canal].label}
        </span>
        {r.agente_origen ? <span className="block truncate pl-3.5 text-[11.5px] text-[#A3A79C]">{r.agente_origen}</span> : null}
      </span>
      <span className="flex min-w-0 flex-col items-start gap-1">
        <ChipEstadoOrbe estado={r.estado} />
        {r.etiqueta_actual ? (
          <span className="max-w-full truncate text-[11.5px] text-[#7C8176]" title="Etiqueta de seguimiento (avisos antes y después de la estadía)">
            {r.etiqueta_actual}
          </span>
        ) : null}
      </span>
      <ChevronRight className="h-4 w-4 text-[#A3A79C] opacity-0 transition group-hover:opacity-100" aria-hidden />
    </div>
  );
}
