'use client';

import { useMemo, useState, type DragEvent } from 'react';
import { Plus } from 'lucide-react';
import { horaCorta } from '@/components/panel/comun';
import { infoRed } from '@/components/redes/comun';
import { accionesPermitidas, type EstadoPublicacion } from '@/lib/redes/estado';
import { cuadriculaMes, diaCr, diasDeSemana } from '@/lib/redes/horario';
import type { ItemCalendario } from '@/lib/redes/tipos';
import { ChipPublicacion, RedesEnFila } from './comun';

// Calendario de publicaciones (mes y semana). Desde la computadora se arrastra una
// publicación programada (o un borrador) a otro día: conserva la hora de Costa Rica y se
// mueve en Zernio (PUT) solo cuando la persona la suelta. En el teléfono, el mes es una
// cuadrícula con puntos y abajo la lista del día elegido.

export const DIAS_CORTOS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];

const ESTILO_CHIP: Record<EstadoPublicacion, string> = {
  programada: 'bg-[#EEF8D6] text-[#2E4410] ring-[#C9E79A]',
  borrador: 'bg-white text-[#3D4238] ring-transparent outline-1 outline-dashed -outline-offset-1 outline-[#BFC3B8]',
  publicando: 'bg-[#FDF1DC] text-[#8A5300] ring-[#F1D7A6]',
  publicada: 'bg-[#F4F5F0] text-[#3D4238] ring-[#E6E7E0]',
  parcial: 'bg-[#FDF1DC] text-[#8A5300] ring-[#F1D7A6]',
  fallida: 'bg-[#FCEAE2] text-[#B03A0B] ring-[#F3C7B3]',
  cancelada: 'bg-[#F6F7F2] text-[#A3A79C] ring-[#E6E7E0] line-through',
};

export function sePuedeMover(it: ItemCalendario): boolean {
  if (it.origen === 'red') return false;
  if (it.origen === 'zernio') return it.estado === 'programada';
  return accionesPermitidas(it.estado).mover;
}

export function agruparPorDia(items: ItemCalendario[]): Map<string, ItemCalendario[]> {
  const m = new Map<string, ItemCalendario[]>();
  for (const it of items) {
    if (!it.fecha) continue;
    const k = diaCr(it.fecha);
    const lista = m.get(k) ?? [];
    lista.push(it);
    m.set(k, lista);
  }
  for (const lista of m.values()) lista.sort((a, b) => (a.fecha ?? '').localeCompare(b.fecha ?? ''));
  return m;
}

function numeroDia(fecha: string): number {
  return Number(fecha.slice(8, 10));
}

function etiquetaDia(fecha: string): string {
  const [y, m, d] = fecha.split('-').map(Number);
  const t = new Intl.DateTimeFormat('es-CR', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(Date.UTC(y, m - 1, d, 12)));
  return t.charAt(0).toUpperCase() + t.slice(1);
}

/** Texto corto de una publicación (las historias no llevan texto). */
export function textoItem(it: ItemCalendario): string {
  if (it.contenido) return it.contenido;
  if (it.formato === 'STORY') return 'Historia';
  return it.estado === 'publicada' ? 'Publicación sin texto' : 'Sin texto';
}

function Miniatura({ it, tam }: { it: ItemCalendario; tam: number }) {
  if (!it.miniatura) return null;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={it.miniatura} alt="" loading="lazy" className="shrink-0 rounded-[6px] object-cover" style={{ width: tam, height: tam }} />
  );
}

/** Publicación en una celda del mes (escritorio). */
function ChipItem({ it, onAbrir, onArrastrar }: { it: ItemCalendario; onAbrir: () => void; onArrastrar: (id: string | null) => void }) {
  const movible = sePuedeMover(it);
  return (
    <button
      type="button"
      draggable={movible}
      onDragStart={(ev) => {
        ev.dataTransfer.setData('text/plain', it.id);
        ev.dataTransfer.effectAllowed = 'move';
        onArrastrar(it.id);
      }}
      onDragEnd={() => onArrastrar(null)}
      onClick={onAbrir}
      title={`${it.fecha ? horaCorta(it.fecha) : ''} · ${it.contenido.slice(0, 120)}`}
      className={`flex w-full min-w-0 items-center gap-1.5 rounded-lg px-1.5 py-1 text-left text-[11.5px] leading-tight ring-1 ring-inset transition hover:brightness-[0.97] ${ESTILO_CHIP[it.estado]} ${movible ? 'cursor-grab active:cursor-grabbing' : ''}`}
    >
      <Miniatura it={it} tam={20} />
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1">
          {it.plataformas.map((p) => (
            <span key={p} aria-hidden className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: infoRed(p).color }} />
          ))}
          <span className="shrink-0 font-semibold tabular-nums">{it.fecha ? horaCorta(it.fecha).replace(' a. m.', 'a').replace(' p. m.', 'p') : ''}</span>
        </span>
        <span className="block truncate">{textoItem(it)}</span>
      </span>
    </button>
  );
}

export default function Calendario({
  vista,
  ancla,
  hoy,
  items,
  onAbrir,
  onMover,
  onNuevaEnDia,
}: {
  vista: 'mes' | 'semana';
  ancla: string;
  hoy: string;
  items: ItemCalendario[];
  onAbrir: (it: ItemCalendario) => void;
  onMover: (it: ItemCalendario, dia: string) => void;
  onNuevaEnDia: (dia: string) => void;
}) {
  const porDia = useMemo(() => agruparPorDia(items), [items]);
  const [arrastrando, setArrastrando] = useState<string | null>(null);
  const [sobre, setSobre] = useState<string | null>(null);
  const dias = vista === 'mes' ? cuadriculaMes(ancla) : diasDeSemana(ancla);
  const mes = ancla.slice(0, 7);
  const [elegido, setElegido] = useState<string | null>(null);
  const diaMovil = elegido && dias.includes(elegido) ? elegido : dias.includes(hoy) ? hoy : (dias.find((d) => d.startsWith(mes) && porDia.has(d)) ?? dias.find((d) => d.startsWith(mes)) ?? dias[0]);

  const soltar = (dia: string, id: string) => {
    setSobre(null);
    setArrastrando(null);
    const it = items.find((x) => x.id === id);
    if (it && sePuedeMover(it)) onMover(it, dia);
  };

  const propsCelda = (dia: string) => ({
    onDragOver: (ev: DragEvent) => {
      if (!arrastrando || dia < hoy) return;
      ev.preventDefault();
      ev.dataTransfer.dropEffect = 'move';
      if (sobre !== dia) setSobre(dia);
    },
    onDragLeave: () => setSobre((s) => (s === dia ? null : s)),
    onDrop: (ev: DragEvent) => {
      ev.preventDefault();
      const id = ev.dataTransfer.getData('text/plain') || arrastrando;
      if (id) soltar(dia, id);
    },
  });

  return (
    <>
      {/* ── Escritorio ── */}
      <div className="hidden lg:block">
        <div className="grid grid-cols-7 border-b border-[#EEEFE8]">
          {DIAS_CORTOS.map((d) => (
            <div key={d} className="px-3 py-2.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-[#7C8176]">
              {d}
            </div>
          ))}
        </div>
        <div className="grid grid-cols-7">
          {dias.map((dia, i) => {
            const lista = porDia.get(dia) ?? [];
            const fuera = vista === 'mes' && !dia.startsWith(mes);
            const pasado = dia < hoy;
            const max = vista === 'mes' ? 3 : 50;
            return (
              <div
                key={dia}
                {...propsCelda(dia)}
                className={`group/celda relative min-w-0 border-[#EEEFE8] p-1.5 ${i % 7 ? 'border-l' : ''} ${i >= 7 ? 'border-t' : ''} ${vista === 'mes' ? 'min-h-[124px]' : 'min-h-[420px]'} ${
                  fuera ? 'bg-[#FAFAF7]' : 'bg-white'
                } ${sobre === dia ? '!bg-[#EEF8D6] ring-2 ring-inset ring-[#9BCB4A]' : ''}`}
              >
                <div className="mb-1 flex items-center justify-between px-1">
                  <span
                    className={`grid h-6 min-w-6 place-items-center rounded-full px-1 text-[12px] tabular-nums ${
                      dia === hoy ? 'bg-[#141613] font-semibold text-[#C6F36B]' : fuera ? 'text-[#C2C5BB]' : pasado ? 'text-[#A3A79C]' : 'font-medium text-[#3D4238]'
                    }`}
                  >
                    {vista === 'semana' ? `${DIAS_CORTOS[i]} ${numeroDia(dia)}` : numeroDia(dia)}
                  </span>
                  {!pasado ? (
                    <button
                      type="button"
                      onClick={() => onNuevaEnDia(dia)}
                      aria-label={`Nueva publicación el ${etiquetaDia(dia)}`}
                      className="grid h-6 w-6 place-items-center rounded-full text-[#7C8176] opacity-0 transition hover:bg-[#F1F2EC] hover:text-[#141613] focus-visible:opacity-100 group-hover/celda:opacity-100"
                    >
                      <Plus className="h-3.5 w-3.5" aria-hidden />
                    </button>
                  ) : null}
                </div>
                <div className={vista === 'mes' ? 'space-y-1' : 'space-y-1.5'}>
                  {lista.slice(0, max).map((it) =>
                    vista === 'mes' ? (
                      <ChipItem key={it.id} it={it} onAbrir={() => onAbrir(it)} onArrastrar={setArrastrando} />
                    ) : (
                      <TarjetaSemana key={it.id} it={it} onAbrir={() => onAbrir(it)} onArrastrar={setArrastrando} />
                    ),
                  )}
                  {lista.length > max ? (
                    <button type="button" onClick={() => onAbrir(lista[max])} className="w-full rounded-md px-1.5 text-left text-[11.5px] font-medium text-[#4A6B17] hover:underline">
                      +{lista.length - max} más
                    </button>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* ── Teléfono ── */}
      <div className="lg:hidden">
        <div className="grid grid-cols-7 px-1 pt-2">
          {DIAS_CORTOS.map((d) => (
            <span key={d} className="py-1 text-center text-[10px] font-semibold uppercase tracking-[0.1em] text-[#6F7568]">
              {d.slice(0, 2)}
            </span>
          ))}
          {dias.map((dia) => {
            const lista = porDia.get(dia) ?? [];
            const fuera = vista === 'mes' && !dia.startsWith(mes);
            const activo = dia === diaMovil;
            return (
              <button
                key={dia}
                type="button"
                onClick={() => setElegido(dia)}
                aria-pressed={activo}
                aria-label={`${etiquetaDia(dia)}: ${lista.length} ${lista.length === 1 ? 'publicación' : 'publicaciones'}`}
                className="flex min-h-[48px] flex-col items-center justify-start gap-1 rounded-xl pt-1.5"
              >
                <span
                  className={`grid h-7 w-7 place-items-center rounded-full text-[13px] tabular-nums ${
                    activo ? 'bg-[#141813] font-semibold text-white' : dia === hoy ? 'font-semibold text-[#4D6E16] ring-1 ring-[#4D6E16]' : fuera ? 'text-[#C2C5BB]' : 'text-[#151914]'
                  }`}
                >
                  {numeroDia(dia)}
                </span>
                <span className="flex h-1.5 gap-[3px]">
                  {lista.slice(0, 3).map((it) => (
                    <span key={it.id} className="h-1.5 w-1.5 rounded-full" style={{ background: it.estado === 'fallida' ? '#C2410C' : infoRed(it.plataformas[0] ?? 'instagram').color, opacity: it.estado === 'borrador' || it.estado === 'cancelada' ? 0.4 : 1 }} />
                  ))}
                </span>
              </button>
            );
          })}
        </div>
        <div className="mt-2 border-t border-[#E9ECE3] px-[17px] pb-2 pt-3">
          <div className="mb-2 flex items-center justify-between gap-2">
            <p className="text-[13px] font-semibold text-[#151914]">{etiquetaDia(diaMovil)}</p>
            {diaMovil >= hoy ? (
              <button type="button" onClick={() => onNuevaEnDia(diaMovil)} className="inline-flex min-h-10 items-center gap-1 text-[12.5px] font-medium text-[#4D6E16]">
                <Plus className="h-4 w-4" aria-hidden />
                Nueva
              </button>
            ) : null}
          </div>
          {(porDia.get(diaMovil) ?? []).length ? (
            <ul className="space-y-2">
              {(porDia.get(diaMovil) ?? []).map((it) => (
                <li key={it.id}>
                  <FilaMovil it={it} onAbrir={() => onAbrir(it)} />
                </li>
              ))}
            </ul>
          ) : (
            <p className="py-4 text-center text-[12px] text-[#6F7568]">Nada este día.</p>
          )}
        </div>
      </div>
    </>
  );
}

function TarjetaSemana({ it, onAbrir, onArrastrar }: { it: ItemCalendario; onAbrir: () => void; onArrastrar: (id: string | null) => void }) {
  const movible = sePuedeMover(it);
  return (
    <button
      type="button"
      draggable={movible}
      onDragStart={(ev) => {
        ev.dataTransfer.setData('text/plain', it.id);
        onArrastrar(it.id);
      }}
      onDragEnd={() => onArrastrar(null)}
      onClick={onAbrir}
      className={`block w-full min-w-0 rounded-xl p-2 text-left ring-1 ring-inset transition hover:brightness-[0.97] ${ESTILO_CHIP[it.estado]} ${movible ? 'cursor-grab active:cursor-grabbing' : ''}`}
    >
      <span className="flex items-center justify-between gap-1">
        <span className="text-[12px] font-semibold tabular-nums">{it.fecha ? horaCorta(it.fecha) : ''}</span>
        <RedesEnFila plataformas={it.plataformas} tam="xs" />
      </span>
      {it.miniatura ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={it.miniatura} alt="" loading="lazy" className="mt-1.5 aspect-[4/3] w-full rounded-lg object-cover" />
      ) : null}
      <span className="mt-1.5 line-clamp-3 text-[11.5px] leading-snug">{textoItem(it)}</span>
    </button>
  );
}

export function FilaMovil({ it, onAbrir }: { it: ItemCalendario; onAbrir: () => void }) {
  return (
    <button type="button" onClick={onAbrir} className="flex w-full items-center gap-3 rounded-2xl border border-[#E9ECE3] bg-white p-2.5 text-left transition active:bg-[#F4F5EF]">
      {it.miniatura ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={it.miniatura} alt="" loading="lazy" className="h-14 w-14 shrink-0 rounded-xl object-cover" />
      ) : (
        <span className="grid h-14 w-14 shrink-0 place-items-center rounded-xl bg-[#F4F5EF] text-[10px] text-[#6F7568]">Texto</span>
      )}
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2">
          <span className="text-[12.5px] font-semibold tabular-nums text-[#151914]">{it.fecha ? horaCorta(it.fecha) : 'Sin fecha'}</span>
          <RedesEnFila plataformas={it.plataformas} tam="xs" />
        </span>
        <span className="mt-0.5 block truncate text-[12px] text-[#3D4238]">{textoItem(it)}</span>
        <ChipPublicacion estado={it.estado} className="mt-1 !h-5 !px-2 !text-[11px]" />
      </span>
    </button>
  );
}
