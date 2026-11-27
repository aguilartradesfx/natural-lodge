'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { AlertTriangle, CalendarDays, CalendarRange, ChevronLeft, ChevronRight, CircleAlert, Clock, ExternalLink, FileText, List, PenSquare, Send } from 'lucide-react';
import { api, AvisoFlotante, fechaHora, mensajeError, useAviso, type DatosAviso } from '@/components/panel/comun';
import {
  BOTON_CLARO,
  BOTON_OSCURO,
  EncabezadoEscritorio,
  EncabezadoMovil,
  M_BOTON_ICONO,
  SEGMENTO_CONTENEDOR,
  SegmentoMovil,
  TARJETA,
  TarjetaIndicador,
  pildoraMovil,
  segmento,
} from '@/components/panel/disenio';
import { infoRed, numero } from '@/components/redes/comun';
import type { EstadoPublicacion } from '@/lib/redes/estado';
import { crAUtc, diasDeSemana, hoyCr, inicioSemana, moverADia, problemaProgramacion, sumarDias, sumarMeses } from '@/lib/redes/horario';
import type { CuentaRed, ItemCalendario } from '@/lib/redes/tipos';
import Calendario, { FilaMovil, textoItem } from './Calendario';
import { ChipPublicacion, RedesEnFila, type EstadoCompositor } from './comun';
import Compositor, { estadoInicial } from './Compositor';
import Detalle, { type AccionDetalle } from './Detalle';

// Publicaciones: crear, programar y seguir los posts de Instagram y Facebook (y Google
// Business Profile cuando se conecte). Calendario de mes y semana (arrastrar = reprogramar),
// lista con estados, enlaces y errores, y el compositor.

type Vista = 'mes' | 'semana' | 'lista';

const FILTROS: { id: '' | EstadoPublicacion | 'error'; label: string }[] = [
  { id: '', label: 'Todas' },
  { id: 'programada', label: 'Programadas' },
  { id: 'borrador', label: 'Borradores' },
  { id: 'publicada', label: 'Publicadas' },
  { id: 'error', label: 'Con error' },
  { id: 'cancelada', label: 'Canceladas' },
];

function tituloPeriodo(vista: Vista, ancla: string): string {
  const [y, m, d] = ancla.split('-').map(Number);
  const f = (fecha: Date, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('es-CR', { timeZone: 'UTC', ...o }).format(fecha).replace(/\./g, '');
  if (vista === 'semana') {
    const dias = diasDeSemana(ancla);
    const a = dias[0].split('-').map(Number);
    const b = dias[6].split('-').map(Number);
    return `${f(new Date(Date.UTC(a[0], a[1] - 1, a[2], 12)), { day: 'numeric', month: 'short' })} – ${f(new Date(Date.UTC(b[0], b[1] - 1, b[2], 12)), { day: 'numeric', month: 'short', year: 'numeric' })}`;
  }
  const t = f(new Date(Date.UTC(y, m - 1, d, 12)), { month: 'long', year: 'numeric' });
  return t.charAt(0).toUpperCase() + t.slice(1);
}

export default function Publicaciones({
  items,
  cuentas,
  avisos,
  abrirNueva,
  vistaInicial,
}: {
  items: ItemCalendario[];
  cuentas: CuentaRed[];
  avisos: string[];
  abrirNueva: boolean;
  vistaInicial: Vista;
}) {
  const router = useRouter();
  // Hora de referencia fija mientras la pantalla está abierta (router.refresh() trae datos nuevos).
  const [ahora] = useState(() => Date.now());
  const hoy = hoyCr(new Date(ahora));
  const [vista, setVista] = useState<Vista>(vistaInicial);
  const [ancla, setAncla] = useState(hoy);
  const [filtro, setFiltro] = useState<(typeof FILTROS)[number]['id']>('');
  const [compositor, setCompositor] = useState<{ abierta: boolean; inicial: EstadoCompositor; clave: number }>(() => ({
    abierta: abrirNueva,
    inicial: estadoInicial(cuentas),
    clave: 0,
  }));
  const [detalle, setDetalle] = useState<ItemCalendario | null>(null);
  const [ocupado, setOcupado] = useState<AccionDetalle | null>(null);
  const [aviso, setAviso] = useState<DatosAviso | null>(null);
  const { crear } = useAviso();
  // Movimientos ya hechos que todavía no llegaron con router.refresh().
  const [movidas, setMovidas] = useState<Record<string, string>>({});

  const vistos = useMemo(() => items.map((it) => (movidas[it.id] ? { ...it, fecha: movidas[it.id] } : it)), [items, movidas]);

  const programadas = vistos.filter((i) => i.estado === 'programada' && i.fecha && Date.parse(i.fecha) >= ahora - 3_600_000).sort((a, b) => (a.fecha ?? '').localeCompare(b.fecha ?? ''));
  const borradores = vistos.filter((i) => i.estado === 'borrador');
  const publicadas30 = vistos.filter((i) => (i.estado === 'publicada' || i.estado === 'parcial') && i.fecha && Date.parse(i.fecha) >= ahora - 30 * 86_400_000 && i.formato !== 'STORY');
  const conError = vistos.filter((i) => i.estado === 'fallida' || i.estado === 'parcial');
  const sinFecha = borradores.filter((i) => !i.fecha);
  const proxima = programadas[0] ?? null;

  function abrirCompositor(inicial: EstadoCompositor) {
    setDetalle(null);
    setCompositor((c) => ({ abierta: true, inicial, clave: c.clave + 1 }));
  }

  function nueva(dia?: string) {
    abrirCompositor(estadoInicial(cuentas, undefined, dia));
  }

  function avisar(texto: string, tono: 'ok' | 'error' = 'ok') {
    setAviso(crear(texto, { tono }));
  }

  async function mover(it: ItemCalendario, dia: string) {
    const nuevaFecha = it.fecha ? moverADia(it.fecha, dia) : crAUtc(dia, '09:00');
    if (it.fecha && nuevaFecha === new Date(it.fecha).toISOString()) return;
    if (it.estado === 'programada') {
      const p = problemaProgramacion(nuevaFecha);
      if (p) return avisar(p, 'error');
    }
    setMovidas((m) => ({ ...m, [it.id]: nuevaFecha }));
    try {
      if (it.origen === 'zernio' && it.zernioPostId) await api(`/api/publicaciones/zernio/${it.zernioPostId}`, { method: 'PATCH', body: { programadaPara: nuevaFecha } });
      else await api(`/api/publicaciones/${it.id}`, { method: 'PATCH', body: { programadaPara: nuevaFecha } });
      avisar(`${it.estado === 'borrador' ? 'Borrador movido' : 'Reprogramada'} para el ${fechaHora(nuevaFecha)}`);
      router.refresh();
    } catch (e) {
      setMovidas((m) => {
        const r = { ...m };
        delete r[it.id];
        return r;
      });
      avisar(mensajeError(e, 'No se pudo mover.'), 'error');
    }
  }

  async function accion(a: AccionDetalle, it: ItemCalendario) {
    if (a === 'editar' && it.fila) return abrirCompositor(estadoInicial(cuentas, it.fila));
    if (a === 'duplicar') {
      return abrirCompositor(
        it.fila ? estadoInicial(cuentas, { ...it.fila, duplicar: true }) : estadoInicial(cuentas, { contenido: it.contenido, plataformas: it.plataformas, duplicar: true }),
      );
    }
    setOcupado(a);
    try {
      if (a === 'cancelar') await api(`/api/publicaciones/${it.id}/cancelar`, { method: 'POST' });
      if (a === 'reintentar') await api(`/api/publicaciones/${it.id}/reintentar`, { method: 'POST' });
      if (a === 'borrar') await api(`/api/publicaciones/${it.id}`, { method: 'DELETE' });
      avisar(a === 'cancelar' ? 'Publicación cancelada: no va a salir.' : a === 'reintentar' ? 'Reintentando en las redes que fallaron.' : 'Publicación borrada.');
      setDetalle(null);
      router.refresh();
    } catch (e) {
      avisar(mensajeError(e, 'No se pudo hacer.'), 'error');
    } finally {
      setOcupado(null);
    }
  }

  function navegar(hacia: -1 | 0 | 1) {
    if (hacia === 0) return setAncla(hoy);
    setAncla((a) => (vista === 'semana' ? sumarDias(inicioSemana(a), 7 * hacia) : sumarMeses(a, hacia)));
  }

  const lista = useMemo(() => {
    const filtrados = vistos.filter((i) => (filtro === '' ? true : filtro === 'error' ? i.estado === 'fallida' || i.estado === 'parcial' : filtro === 'publicada' ? i.estado === 'publicada' : i.estado === filtro));
    const futuras = filtrados.filter((i) => (i.estado === 'programada' || i.estado === 'borrador' || i.estado === 'publicando') && (!i.fecha || Date.parse(i.fecha) >= ahora - 86_400_000));
    const resto = filtrados.filter((i) => !futuras.includes(i));
    futuras.sort((a, b) => (a.fecha ?? '9').localeCompare(b.fecha ?? '9'));
    resto.sort((a, b) => (b.fecha ?? '').localeCompare(a.fecha ?? ''));
    return [...futuras, ...resto];
  }, [vistos, filtro, ahora]);

  const bajada = proxima
    ? `${numero.format(programadas.length)} ${programadas.length === 1 ? 'programada' : 'programadas'} · próxima: ${fechaHora(proxima.fecha!)}`
    : 'Nada programado todavía. Armá la próxima publicación y elegí cuándo sale.';

  return (
    <>
      <EncabezadoMovil
        titulo="Publicaciones"
        bajada={proxima ? `Próxima: ${fechaHora(proxima.fecha!)}` : 'Instagram y Facebook'}
        accion={
          <button type="button" onClick={() => nueva()} className={M_BOTON_ICONO} aria-label="Nueva publicación">
            <PenSquare className="h-[19px] w-[19px]" strokeWidth={1.7} aria-hidden />
          </button>
        }
        className="!mb-4"
      />
      <EncabezadoEscritorio
        sobretitulo="Marketing · Instagram y Facebook"
        titulo="Publicaciones"
        bajada={bajada}
        acciones={
          <>
            <div role="group" aria-label="Vista" className={SEGMENTO_CONTENEDOR}>
              {(
                [
                  ['mes', 'Mes', CalendarDays],
                  ['semana', 'Semana', CalendarRange],
                  ['lista', 'Lista', List],
                ] as const
              ).map(([k, l, I]) => (
                <button key={k} type="button" aria-pressed={vista === k} onClick={() => setVista(k)} className={`inline-flex items-center gap-1.5 ${segmento(vista === k)}`}>
                  <I className="h-3.5 w-3.5" aria-hidden />
                  {l}
                </button>
              ))}
            </div>
            <button type="button" onClick={() => nueva()} className={BOTON_OSCURO}>
              <PenSquare className="h-4 w-4" aria-hidden />
              Nueva publicación
            </button>
          </>
        }
      />

      <div className="space-y-3 lg:space-y-5">
        {avisos.map((a) => (
          <p key={a} className="flex items-center gap-2 rounded-xl bg-[#FDF1DC] px-3 py-2 text-[12.5px] text-[#8A5300]">
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden />
            {a}
          </p>
        ))}

        {/* Indicadores (escritorio) */}
        <div className="hidden gap-4 lg:grid lg:grid-cols-4 xl:gap-5">
          <TarjetaIndicador icono={<Clock className="h-5 w-5" aria-hidden />} tono="lima" valor={numero.format(programadas.length)} etiqueta="Programadas" detalle={proxima ? `Próxima: ${fechaHora(proxima.fecha!)}` : 'Nada en cola'} />
          <TarjetaIndicador icono={<FileText className="h-5 w-5" aria-hidden />} tono="gris" valor={numero.format(borradores.length)} etiqueta="Borradores" detalle={sinFecha.length ? `${sinFecha.length} sin fecha` : 'Todos con fecha'} />
          <TarjetaIndicador icono={<Send className="h-5 w-5" aria-hidden />} tono="cielo" valor={numero.format(publicadas30.length)} etiqueta="Publicadas en 30 días" detalle="Instagram y Facebook, sin historias" />
          <TarjetaIndicador icono={<CircleAlert className="h-5 w-5" aria-hidden />} tono={conError.length ? 'rojo' : 'gris'} valor={numero.format(conError.length)} etiqueta="Con error" detalle={conError.length ? 'Abrilas para reintentar' : 'Todo salió bien'} />
        </div>

        {/* Teléfono: la próxima en la tarjeta verde y la vista. */}
        <div className="space-y-3 lg:hidden">
          <section className="rounded-[20px] bg-[#123C2D] p-[18px] text-white">
            <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-white/60">Próxima publicación</p>
            {proxima ? (
              <button type="button" onClick={() => setDetalle(proxima)} className="mt-2 flex w-full items-center gap-3 text-left">
                {proxima.miniatura ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={proxima.miniatura} alt="" className="h-14 w-14 shrink-0 rounded-xl object-cover" />
                ) : null}
                <span className="min-w-0">
                  <span className="block text-[15px] font-semibold text-[#C2F567]">{fechaHora(proxima.fecha!)}</span>
                  <span className="mt-0.5 line-clamp-2 text-[12.5px] text-white/80">{proxima.contenido || 'Sin texto'}</span>
                </span>
              </button>
            ) : (
              <p className="mt-2 text-[13px] text-white/80">No hay nada programado.</p>
            )}
            <div className="mt-4 grid grid-cols-3 gap-2 text-center">
              {[
                ['Programadas', programadas.length],
                ['Borradores', borradores.length],
                ['Con error', conError.length],
              ].map(([k, v]) => (
                <div key={k as string} className="rounded-xl bg-white/[0.08] px-2 py-2">
                  <p className="text-[18px] font-semibold tabular-nums">{v}</p>
                  <p className="text-[10.5px] text-white/60">{k}</p>
                </div>
              ))}
            </div>
            <button type="button" onClick={() => nueva()} className="mt-4 inline-flex min-h-11 w-full items-center justify-center gap-1.5 rounded-[13px] bg-[#C2F567] px-3.5 text-[13px] font-semibold text-[#18361C] active:brightness-95">
              <PenSquare className="h-4 w-4" aria-hidden />
              Nueva publicación
            </button>
          </section>
          <SegmentoMovil
            etiqueta="Vista"
            opciones={[
              { id: 'mes', label: 'Mes' },
              { id: 'semana', label: 'Semana' },
              { id: 'lista', label: 'Lista' },
            ]}
            valor={vista}
            onCambiar={(v) => setVista(v as Vista)}
          />
        </div>

        {sinFecha.length && vista !== 'lista' ? (
          <div className={`flex items-center gap-3 overflow-x-auto rounded-[19px] border border-[#E9ECE3] bg-white px-[17px] py-3 ${TARJETA} lg:px-6`}>
            <span className="shrink-0 text-[12px] font-medium text-[#7C8176]">Borradores sin fecha</span>
            {sinFecha.map((b) => (
              <button
                key={b.id}
                type="button"
                onClick={() => setDetalle(b)}
                className="inline-flex max-w-[240px] shrink-0 items-center gap-2 rounded-full bg-white py-1 pl-1 pr-3 text-[12.5px] text-[#3D4238] outline-1 -outline-offset-1 outline-dashed outline-[#BFC3B8] hover:bg-[#F6F7F2]"
              >
                <RedesEnFila plataformas={b.plataformas} tam="xs" />
                <span className="truncate">{b.contenido || 'Sin texto'}</span>
              </button>
            ))}
          </div>
        ) : null}

        {vista !== 'lista' ? (
          <section aria-label="Calendario de publicaciones" className={`overflow-hidden rounded-[19px] border border-[#E9ECE3] bg-white ${TARJETA}`}>
            <div className="flex items-center justify-between gap-3 border-b border-[#E9ECE3] py-2 pl-[17px] pr-2 lg:border-[#EEEFE8] lg:px-5 lg:py-3.5">
              <h2 className="text-[15px] font-semibold tracking-[-0.02em] text-[#141613] lg:text-[17px]">{tituloPeriodo(vista, ancla)}</h2>
              <div className="flex items-center gap-1">
                <button type="button" onClick={() => navegar(-1)} aria-label={vista === 'semana' ? 'Semana anterior' : 'Mes anterior'} className="grid h-10 w-10 place-items-center rounded-full text-[#3D4238] hover:bg-[#F1F2EC]">
                  <ChevronLeft className="h-4 w-4" aria-hidden />
                </button>
                <button type="button" onClick={() => navegar(0)} className="h-9 rounded-full px-3 text-[13px] font-medium text-[#3D4238] ring-1 ring-inset ring-black/[0.08] hover:bg-[#F6F7F2]">
                  Hoy
                </button>
                <button type="button" onClick={() => navegar(1)} aria-label={vista === 'semana' ? 'Semana siguiente' : 'Mes siguiente'} className="grid h-10 w-10 place-items-center rounded-full text-[#3D4238] hover:bg-[#F1F2EC]">
                  <ChevronRight className="h-4 w-4" aria-hidden />
                </button>
              </div>
            </div>
            <Calendario vista={vista} ancla={ancla} hoy={hoy} items={vistos} onAbrir={setDetalle} onMover={mover} onNuevaEnDia={(d) => nueva(d)} />
            <div className="hidden flex-wrap items-center gap-x-4 gap-y-1 border-t border-[#EEEFE8] px-5 py-3 text-[12px] text-[#7C8176] lg:flex">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-[#EEF8D6] ring-1 ring-[#C9E79A]" /> Programada
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-white outline-1 outline-dashed outline-[#BFC3B8]" /> Borrador
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-[#F4F5F0] ring-1 ring-[#E6E7E0]" /> Publicada
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-[#FCEAE2] ring-1 ring-[#F3C7B3]" /> Con error
              </span>
              <span className="ml-auto">Arrastrá una programada a otro día para moverla (misma hora). Tocá un día vacío para crear una ahí.</span>
            </div>
          </section>
        ) : (
          <section aria-label="Lista de publicaciones" className="space-y-3">
            <div role="group" aria-label="Estado" className="-mx-4 flex gap-1.5 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-0 [&::-webkit-scrollbar]:hidden">
              {FILTROS.map((f) => (
                <button key={f.id || 'todas'} type="button" aria-pressed={filtro === f.id} onClick={() => setFiltro(f.id)} className={`${pildoraMovil(filtro === f.id)} lg:min-h-9`}>
                  {f.label}
                </button>
              ))}
            </div>
            {lista.length ? (
              <>
                <ul className={`hidden divide-y divide-[#EEEFE8] overflow-hidden rounded-[20px] border lg:block ${TARJETA}`}>
                  {lista.map((it) => (
                    <FilaLista key={it.id} it={it} onAbrir={() => setDetalle(it)} onAccion={accion} />
                  ))}
                </ul>
                <ul className="space-y-2 lg:hidden">
                  {lista.map((it) => (
                    <li key={it.id}>
                      <FilaMovil it={it} onAbrir={() => setDetalle(it)} />
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <p className="rounded-[20px] border border-dashed border-[#E6E7E0] bg-white/60 px-4 py-10 text-center text-[13px] text-[#7C8176]">No hay publicaciones con ese estado.</p>
            )}
          </section>
        )}
      </div>

      <Compositor
        key={compositor.clave}
        abierta={compositor.abierta}
        inicial={compositor.inicial}
        cuentas={cuentas}
        onCerrar={() => {
          setCompositor((c) => ({ ...c, abierta: false }));
          if (abrirNueva) router.replace('/publicaciones', { scroll: false });
        }}
        onListo={(m) => {
          setCompositor((c) => ({ ...c, abierta: false }));
          avisar(m);
          router.replace('/publicaciones', { scroll: false });
          router.refresh();
        }}
      />
      <Detalle key={detalle?.id ?? 'nada'} item={detalle} onCerrar={() => setDetalle(null)} onAccion={accion} ocupado={ocupado} />
      <AvisoFlotante aviso={aviso} onCerrar={() => setAviso(null)} />
    </>
  );
}

function FilaLista({ it, onAbrir, onAccion }: { it: ItemCalendario; onAbrir: () => void; onAccion: (a: AccionDetalle, it: ItemCalendario) => void }) {
  const enlaces = Object.values(it.resultados ?? {}).filter((r) => r.url);
  return (
    <li className="flex items-start gap-4 bg-white px-6 py-4 transition hover:bg-[#FAFAF7]">
      <button type="button" onClick={onAbrir} className="shrink-0" aria-label="Abrir detalle">
        {it.miniatura ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={it.miniatura} alt="" loading="lazy" className="h-16 w-16 rounded-xl object-cover" />
        ) : (
          <span className="grid h-16 w-16 place-items-center rounded-xl bg-[#F1F2EC] text-[11px] text-[#7C8176]">Texto</span>
        )}
      </button>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <ChipPublicacion estado={it.estado} />
          <RedesEnFila plataformas={it.plataformas} />
          <span className="text-[13px] font-medium text-[#141613]">{it.fecha ? fechaHora(it.fecha) : 'Sin fecha'}</span>
          {it.origen !== 'panel' ? <span className="text-[12px] text-[#A3A79C]">{it.origen === 'red' ? 'publicada directo en la red' : 'desde Zernio'}</span> : null}
        </div>
        <button type="button" onClick={onAbrir} className="mt-1.5 block w-full text-left">
          <span className="line-clamp-2 text-[13.5px] leading-snug text-[#3D4238]">{it.contenido || <span className="text-[#A3A79C]">{textoItem(it)}</span>}</span>
        </button>
        {it.error ? <p className="mt-1 text-[12.5px] text-[#B03A0B]">{it.error}</p> : null}
        {enlaces.length ? (
          <p className="mt-1 flex flex-wrap gap-x-3">
            {enlaces.map((r) => (
              <a key={r.plataforma} href={r.url!} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[12.5px] font-medium text-[#4A6B17] hover:underline">
                Ver en {infoRed(r.plataforma).label} <ExternalLink className="h-3 w-3" aria-hidden />
              </a>
            ))}
          </p>
        ) : null}
      </div>
      <div className="flex shrink-0 items-center gap-1.5">
        {it.origen === 'panel' && (it.estado === 'borrador' || it.estado === 'programada' || it.estado === 'fallida' || it.estado === 'cancelada') ? (
          <button type="button" onClick={() => onAccion('editar', it)} className="h-8 rounded-full px-3 text-[12.5px] font-medium text-[#3D4238] ring-1 ring-inset ring-black/[0.08] hover:bg-[#F6F7F2]">
            Editar
          </button>
        ) : null}
        {it.origen === 'panel' && (it.estado === 'fallida' || it.estado === 'parcial') ? (
          <button type="button" onClick={() => onAccion('reintentar', it)} className="h-8 rounded-full bg-[#141613] px-3 text-[12.5px] font-medium text-white hover:bg-black">
            Reintentar
          </button>
        ) : null}
        <button type="button" onClick={() => onAccion('duplicar', it)} className="h-8 rounded-full px-3 text-[12.5px] font-medium text-[#3D4238] ring-1 ring-inset ring-black/[0.08] hover:bg-[#F6F7F2]">
          Duplicar
        </button>
        <button type="button" onClick={onAbrir} className={`${BOTON_CLARO} !h-8 !px-3 !text-[12.5px]`}>
          Ver
        </button>
      </div>
    </li>
  );
}

