'use client';

import { useState } from 'react';
import { NUMERO_GRANDE, TARJETA, TITULO_TARJETA } from '@/components/panel/disenio';
import { numero, RED_INFO, type RedPanel } from './comun';

// Gráficos de Redes en SVG, sin librerías: la línea de alcance por día (una por red) y las
// barras apiladas de mensajes recibidos por día (port de GraficoPorDia de EcoViva). Ejes
// recesivos (base y techo), leyenda cuando hay más de una serie, detalle al pasar el mouse o
// tocar, y la misma información como tabla.

function diaCorto(dia: string, largo: boolean): string {
  const [y, m, d] = dia.split('-').map(Number);
  const f = new Date(Date.UTC(y, m - 1, d, 12));
  return new Intl.DateTimeFormat('es-CR', { timeZone: 'UTC', ...(largo ? { weekday: 'short', day: 'numeric', month: 'short' } : { day: 'numeric', month: 'short' }) })
    .format(f)
    .replace(/\./g, '');
}

/** Techo "redondo" del eje: 1, 2, 5 × 10ⁿ. */
function techo(n: number): number {
  if (n <= 5) return 5;
  const p = 10 ** Math.floor(Math.log10(n));
  for (const k of [1, 2, 5, 10]) if (k * p >= n) return k * p;
  return 10 * p;
}

function cadaCuanto(n: number, ancho: 'movil' | 'escritorio'): number {
  if (ancho === 'movil') return n > 60 ? 21 : n > 14 ? 7 : 2;
  return n > 60 ? 10 : n > 14 ? 4 : 1;
}

export interface SerieLinea {
  nombre: string;
  color: string;
  puntos: { fecha: string; valor: number }[];
}

export function GraficoLineas({ titulo, series, resumen, unidad = '' }: { titulo: string; series: SerieLinea[]; resumen?: string; unidad?: string }) {
  const [activo, setActivo] = useState<number | null>(null);
  const dias = series[0]?.puntos.map((p) => p.fecha) ?? [];
  const n = dias.length;
  const max = techo(Math.max(0, ...series.flatMap((s) => s.puntos.map((p) => p.valor))));
  const W = 1000;
  const H = 240;
  // Cada punto al centro de su columna, alineado con las etiquetas y la zona de hover.
  const x = (i: number) => ((i + 0.5) / Math.max(n, 1)) * W;
  const y = (v: number) => H - (v / max) * (H - 8) - 2;
  const hayDatos = series.some((s) => s.puntos.some((p) => p.valor > 0));

  return (
    <figure className={`rounded-[19px] border border-[#E9ECE3] bg-white p-[17px] ${TARJETA} lg:p-6`}>
      <figcaption className="flex flex-wrap items-end justify-between gap-2 lg:gap-4">
        <span className="min-w-0">
          <span className={`block text-[16px] font-semibold tracking-[-0.02em] text-[#151914] ${TITULO_TARJETA}`}>{titulo}</span>
          {resumen ? <span className="mt-1 block text-[12px] text-[#6F7568] lg:mt-2 lg:text-[13px] lg:text-[#7C8176]">{resumen}</span> : null}
        </span>
        {series.length > 1 ? (
          <span className="flex flex-wrap gap-x-4 gap-y-1">
            {series.map((s) => (
              <span key={s.nombre} className="inline-flex items-center gap-1.5 text-[11.5px] text-[#3D4238] lg:text-[12px]">
                <span aria-hidden className="h-[3px] w-3.5 rounded-full" style={{ background: s.color }} />
                {s.nombre}
                <span className="tabular-nums text-[#A3A79C]">{numero.format(s.puntos.reduce((a, p) => a + p.valor, 0))}</span>
              </span>
            ))}
          </span>
        ) : null}
      </figcaption>

      {!hayDatos ? (
        <p className="mt-4 grid h-36 place-items-center rounded-xl bg-[#F6F7F2] text-center text-[12.5px] text-[#7C8176] lg:h-64">Todavía no hay datos de este periodo.</p>
      ) : (
        <>
          <div className="relative mt-4 h-40 pl-7 lg:mt-6 lg:h-64" onMouseLeave={() => setActivo(null)}>
            <span aria-hidden className="absolute left-0 top-0 -translate-y-1/2 text-[10px] tabular-nums text-[#A3A79C] lg:text-[11px]">
              {numero.format(max)}
            </span>
            <span aria-hidden className="absolute bottom-0 left-0 translate-y-1/2 text-[10px] tabular-nums text-[#A3A79C] lg:text-[11px]">
              0
            </span>
            <div className="relative h-full">
              <div aria-hidden className="absolute inset-x-0 top-0 border-t border-dashed border-[#E6E7E0]" />
              <div aria-hidden className="absolute inset-x-0 top-1/2 border-t border-dashed border-[#F0F1EC]" />
              <div aria-hidden className="absolute inset-x-0 bottom-0 border-t border-[#E6E7E0]" />
              <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible" aria-hidden>
                <defs>
                  {series.map((s, k) => (
                    <linearGradient key={s.nombre} id={`gl-${k}-${titulo.length}`} x1="0" x2="0" y1="0" y2="1">
                      <stop offset="0%" stopColor={s.color} stopOpacity="0.14" />
                      <stop offset="100%" stopColor={s.color} stopOpacity="0" />
                    </linearGradient>
                  ))}
                </defs>
                {series.map((s, k) => {
                  const linea = s.puntos.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.valor).toFixed(1)}`).join(' ');
                  return (
                    <g key={s.nombre}>
                      {series.length === 1 ? <path d={`${linea} L${x(n - 1)},${H} L${x(0)},${H} Z`} fill={`url(#gl-${k}-${titulo.length})`} /> : null}
                      <path d={linea} fill="none" stroke={s.color} strokeWidth="2.25" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
                    </g>
                  );
                })}
                {activo !== null ? <line x1={x(activo)} x2={x(activo)} y1={0} y2={H} stroke="#141613" strokeOpacity="0.18" strokeWidth="1" vectorEffect="non-scaling-stroke" /> : null}
              </svg>
              {activo !== null
                ? series.map((s) => (
                    <span
                      key={s.nombre}
                      aria-hidden
                      className="pointer-events-none absolute h-2.5 w-2.5 -translate-x-1/2 translate-y-[-50%] rounded-full border-2 border-white shadow"
                      style={{ left: `${(x(activo) / W) * 100}%`, top: `${(y(s.puntos[activo]?.valor ?? 0) / H) * 100}%`, background: s.color }}
                    />
                  ))
                : null}
              <div className="absolute inset-0 flex">
                {dias.map((d, i) => (
                  <button
                    key={d}
                    type="button"
                    aria-label={`${diaCorto(d, true)}: ${series.map((s) => `${s.nombre} ${numero.format(s.puntos[i]?.valor ?? 0)}`).join(', ')}`}
                    onMouseEnter={() => setActivo(i)}
                    onFocus={() => setActivo(i)}
                    onClick={() => setActivo(activo === i ? null : i)}
                    className="h-full min-w-0 flex-1 outline-none focus-visible:bg-[#141613]/5"
                  />
                ))}
              </div>
              {activo !== null ? (
                <div
                  role="status"
                  className="pointer-events-none absolute top-0 z-10 w-44 -translate-x-1/2 rounded-xl border border-black/[0.06] bg-white px-3 py-2.5 text-[12px] shadow-lg"
                  style={{ left: `clamp(5.5rem, ${(x(activo) / W) * 100}%, calc(100% - 5.5rem))` }}
                >
                  <p className="font-medium capitalize text-[#141613]">{diaCorto(dias[activo], true)}</p>
                  {series.map((s) => (
                    <p key={s.nombre} className="mt-0.5 flex items-center justify-between gap-2 text-[#3D4238]">
                      <span className="inline-flex items-center gap-1.5">
                        <span aria-hidden className="h-2 w-2 rounded-full" style={{ background: s.color }} />
                        {s.nombre}
                      </span>
                      <span className="tabular-nums text-[#141613]">
                        {numero.format(s.puntos[activo]?.valor ?? 0)}
                        {unidad}
                      </span>
                    </p>
                  ))}
                </div>
              ) : null}
            </div>
          </div>
          <div aria-hidden className="mt-1.5 flex pl-7 lg:mt-2">
            {dias.map((d, i) => (
              <span key={d} className="min-w-0 flex-1 text-center text-[10px] text-[#A3A79C] lg:text-[11px]">
                <span className="lg:hidden">{i % cadaCuanto(n, 'movil') === 0 ? diaCorto(d, false) : ''}</span>
                <span className="hidden lg:inline">{i % cadaCuanto(n, 'escritorio') === 0 ? diaCorto(d, false) : ''}</span>
              </span>
            ))}
          </div>
          <TablaSeries dias={dias} series={series.map((s) => ({ nombre: s.nombre, valores: s.puntos.map((p) => p.valor) }))} />
        </>
      )}
    </figure>
  );
}

function TablaSeries({ dias, series }: { dias: string[]; series: { nombre: string; valores: number[] }[] }) {
  return (
    <details className="mt-2 lg:mt-4">
      <summary className="flex min-h-10 cursor-pointer items-center text-[12px] font-medium text-[#4D6E16] lg:min-h-0 lg:font-normal lg:text-[#7C8176] lg:hover:text-[#141613]">Ver como tabla</summary>
      <div className="mt-2 max-h-56 overflow-auto">
        <table className="w-full text-left text-[11.5px]">
          <thead className="text-[#7C8176]">
            <tr>
              <th className="py-1 font-medium">Día</th>
              {series.map((s) => (
                <th key={s.nombre} className="py-1 text-right font-medium">
                  {s.nombre}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="tabular-nums text-[#3D4238]">
            {dias.map((d, i) => (
              <tr key={d} className="border-t border-[#F0F1EC]">
                <td className="py-1 capitalize">{diaCorto(d, true)}</td>
                {series.map((s) => (
                  <td key={s.nombre} className="py-1 text-right">
                    {numero.format(s.valores[i] ?? 0)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}

type FilaBarras = { dia: string } & Record<string, number | string>;

/** Mensajes recibidos por día, apilados por canal. */
export function GraficoBarras({ titulo, serie, redes }: { titulo: string; serie: FilaBarras[]; redes: RedPanel[] }) {
  const [activo, setActivo] = useState<number | null>(null);
  const val = (d: FilaBarras, r: RedPanel) => Number(d[r === 'facebook' ? 'messenger' : r] ?? 0);
  const totales = serie.map((d) => redes.reduce((s, r) => s + val(d, r), 0));
  const max = techo(Math.max(0, ...totales));
  const total = totales.reduce((a, b) => a + b, 0);
  const n = serie.length;
  const etiqueta = (r: RedPanel) => (r === 'facebook' ? 'Messenger' : RED_INFO[r].label);

  return (
    <figure className={`rounded-[19px] border border-[#E9ECE3] bg-white p-[17px] ${TARJETA} lg:p-6`}>
      <figcaption className="flex flex-wrap items-end justify-between gap-2 lg:gap-4">
        <span className="min-w-0">
          <span className={`block text-[16px] font-semibold tracking-[-0.02em] text-[#151914] ${TITULO_TARJETA}`}>{titulo}</span>
          <span className="mt-2 hidden items-baseline gap-2 lg:flex">
            <span className={NUMERO_GRANDE}>{numero.format(total)}</span>
            <span className="text-[13px] text-[#7C8176]">recibidos en {n} días</span>
          </span>
        </span>
        {redes.length > 1 ? (
          <span className="flex flex-wrap gap-x-4 gap-y-1">
            {redes.map((r) => (
              <span key={r} className="inline-flex items-center gap-1.5 text-[11.5px] text-[#3D4238] lg:text-[12px]">
                <span aria-hidden className="h-2.5 w-2.5 rounded-sm" style={{ background: RED_INFO[r].color }} />
                {etiqueta(r)} <span className="tabular-nums text-[#A3A79C]">{numero.format(serie.reduce((s, d) => s + val(d, r), 0))}</span>
              </span>
            ))}
          </span>
        ) : null}
      </figcaption>

      {total === 0 ? (
        <p className="mt-4 grid h-36 place-items-center rounded-xl bg-[#F6F7F2] text-center text-[12.5px] text-[#7C8176] lg:h-56">No llegaron mensajes en este periodo.</p>
      ) : (
        <>
          <div className="relative mt-4 h-36 lg:mt-6 lg:h-56" onMouseLeave={() => setActivo(null)}>
            <div aria-hidden className="absolute inset-x-0 top-2 border-t border-dashed border-[#E6E7E0]" />
            <span aria-hidden className="absolute left-0 top-0 -translate-y-1/2 bg-white pr-1 text-[10px] tabular-nums text-[#A3A79C] lg:text-[11px]">
              {numero.format(max)}
            </span>
            <div aria-hidden className="absolute inset-x-0 bottom-0 border-t border-[#E6E7E0]" />
            <div className={`absolute inset-x-0 bottom-0 top-2 flex items-end pl-7 ${n > 40 ? 'gap-px' : 'gap-[3px] lg:gap-1.5'}`}>
              {serie.map((d, i) => {
                const visibles = redes.filter((r) => val(d, r) > 0);
                return (
                  <button
                    key={d.dia}
                    type="button"
                    aria-label={`${diaCorto(d.dia, true)}: ${totales[i]} recibidos`}
                    onMouseEnter={() => setActivo(i)}
                    onFocus={() => setActivo(i)}
                    onClick={() => setActivo(activo === i ? null : i)}
                    className="relative flex h-full min-w-0 flex-1 flex-col-reverse gap-[2px] rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-[#141613]/30"
                  >
                    {visibles.map((r, k) => (
                      <span
                        key={r}
                        className={`w-full lg:max-w-[40px] lg:self-center ${k === visibles.length - 1 ? 'rounded-t-[3px] lg:rounded-t-[5px]' : ''}`}
                        style={{ height: `${(val(d, r) / max) * 100}%`, background: RED_INFO[r].color, opacity: activo === null || activo === i ? 1 : 0.45 }}
                      />
                    ))}
                  </button>
                );
              })}
            </div>
            {activo !== null ? (
              <div
                role="status"
                className="pointer-events-none absolute top-0 z-10 w-40 -translate-x-1/2 rounded-xl border border-black/[0.06] bg-white px-3 py-2.5 text-[12px] shadow-lg"
                style={{ left: `clamp(5rem, calc(1.75rem + (100% - 1.75rem) * ${(activo + 0.5) / n}), calc(100% - 5rem))` }}
              >
                <p className="font-medium capitalize text-[#141613]">{diaCorto(serie[activo].dia, true)}</p>
                {redes.map((r) => (
                  <p key={r} className="mt-0.5 flex items-center justify-between gap-2 text-[#3D4238]">
                    <span className="inline-flex items-center gap-1.5">
                      <span aria-hidden className="h-2 w-2 rounded-sm" style={{ background: RED_INFO[r].color }} />
                      {etiqueta(r)}
                    </span>
                    <span className="tabular-nums text-[#141613]">{val(serie[activo], r)}</span>
                  </p>
                ))}
                {redes.length > 1 ? (
                  <p className="mt-1 flex justify-between border-t border-[#F0F1EC] pt-1 font-medium text-[#141613]">
                    <span>Total</span>
                    <span className="tabular-nums">{totales[activo]}</span>
                  </p>
                ) : null}
              </div>
            ) : null}
          </div>
          <div aria-hidden className={`mt-1.5 flex pl-7 lg:mt-2 ${n > 40 ? 'gap-px' : 'gap-[3px] lg:gap-1.5'}`}>
            {serie.map((d, i) => (
              <span key={d.dia} className="min-w-0 flex-1 text-center text-[10px] text-[#A3A79C] lg:text-[11px]">
                <span className="lg:hidden">{i % cadaCuanto(n, 'movil') === 0 ? diaCorto(d.dia, false) : ''}</span>
                <span className="hidden lg:inline">{i % cadaCuanto(n, 'escritorio') === 0 ? diaCorto(d.dia, false) : ''}</span>
              </span>
            ))}
          </div>
          <TablaSeries dias={serie.map((d) => d.dia)} series={redes.map((r) => ({ nombre: etiqueta(r), valores: serie.map((d) => val(d, r)) }))} />
        </>
      )}
    </figure>
  );
}
