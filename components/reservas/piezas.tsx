'use client';

import { ChipEstado } from '@/components/panel/disenio';
import {
  CANAL_RESERVA,
  TONO_ESTADIA,
  TZ,
  claveDiaCR,
  diasEntre,
  esCancelada,
  estadoEstadia,
  estadoOrbe,
  textoEstadia,
  type CanalReserva,
  type ReservaBase,
} from '@/lib/reservas/estadia';

// Piezas de reservas que comparten /reservas, la ficha y el Inicio: chips, fechas y la
// barra de canales de venta.

const numero = new Intl.NumberFormat('es-CR');

/** "lun 16 nov" en hora de Costa Rica. */
export function diaCorto(iso: string): string {
  return new Intl.DateTimeFormat('es-CR', { timeZone: TZ, weekday: 'short', day: 'numeric', month: 'short' }).format(new Date(iso)).replace(/\./g, '');
}

/** "16 nov" o "16 nov 2027" si no es de este año. */
export function diaMes(iso: string, hoy: string): string {
  const mismoAnio = claveDiaCR(iso).slice(0, 4) === hoy.slice(0, 4);
  return new Intl.DateTimeFormat('es-CR', { timeZone: TZ, day: 'numeric', month: 'short', ...(mismoAnio ? {} : { year: 'numeric' }) })
    .format(new Date(iso))
    .replace(/\./g, '');
}

/** "16 nov → 18 nov" (con el año si no es este). */
export function rangoFechas(r: Pick<ReservaBase, 'check_in' | 'check_out'>, hoy: string): string {
  if (!r.check_in || !r.check_out) return 'Sin fechas';
  return `${diaMes(r.check_in, hoy)} → ${diaMes(r.check_out, hoy)}`;
}

/** Encabezado de un día de agenda: "Hoy · mié 11 nov", "Mañana · jue 12 nov", "lun 16 nov · en 5 días". */
export function etiquetaDiaAgenda(iso: string, hoy: string): string {
  const dif = diasEntre(hoy, claveDiaCR(iso));
  if (dif === 0) return `Hoy · ${diaCorto(iso)}`;
  if (dif === 1) return `Mañana · ${diaCorto(iso)}`;
  return dif > 1 && dif <= 13 ? `${diaCorto(iso)} · en ${dif} días` : diaCorto(iso);
}

export function ChipEstadoOrbe({ estado, className = '' }: { estado: string | null; className?: string }) {
  const e = estadoOrbe(estado);
  return (
    <ChipEstado tono={e.tono} className={className}>
      {e.label}
    </ChipEstado>
  );
}

/** Chip con el momento de la estadía ("Llega hoy", "En casa", "Se va hoy"). */
export function ChipEstadia({ r, hoy, className = '' }: { r: Pick<ReservaBase, 'estado' | 'check_in' | 'check_out'>; hoy: string; className?: string }) {
  const e = estadoEstadia(r, hoy);
  const texto = e === 'en_casa' ? 'En casa' : e === 'proxima' ? textoEstadia(r, hoy).replace(/^Llega /, '') : e === 'pasada' ? 'Se fue' : textoEstadia(r, hoy);
  return (
    <ChipEstado tono={TONO_ESTADIA[e]} className={className}>
      {texto.charAt(0).toUpperCase() + texto.slice(1)}
    </ChipEstado>
  );
}

export function ChipPrueba({ className = '' }: { className?: string }) {
  return (
    <span
      title="Reserva de prueba: no cuenta en los indicadores"
      className={`inline-flex h-5 shrink-0 items-center rounded-full bg-[#F0F1EC] px-2 text-[11px] font-medium text-[#7C8176] ring-1 ring-inset ring-black/[0.05] ${className}`}
    >
      Prueba
    </span>
  );
}

/** Baldosa de calendario: día de la semana, número y mes. */
export function TileFecha({ iso, tono = 'claro', className = '' }: { iso: string | null; tono?: 'claro' | 'lima' | 'oscuro' | 'tachado'; className?: string }) {
  if (!iso) {
    return <span className={`grid h-[46px] w-[44px] shrink-0 place-items-center rounded-[13px] bg-[#F4F5EF] text-[11px] text-[#6F7568] ${className}`}>—</span>;
  }
  const d = new Date(iso);
  const semana = new Intl.DateTimeFormat('es-CR', { timeZone: TZ, weekday: 'short' }).format(d).replace(/\./g, '');
  const dia = new Intl.DateTimeFormat('es-CR', { timeZone: TZ, day: 'numeric' }).format(d);
  const mes = new Intl.DateTimeFormat('es-CR', { timeZone: TZ, month: 'short' }).format(d).replace(/\./g, '');
  const clase =
    tono === 'lima'
      ? 'bg-[#C6F36B] text-[#141613]'
      : tono === 'oscuro'
        ? 'bg-[#141613] text-white'
        : tono === 'tachado'
          ? 'bg-[#F4F5EF] text-[#A3A79C] line-through'
          : 'bg-[#F4F5EF] text-[#151914]';
  return (
    <span aria-hidden className={`flex h-[46px] w-[44px] shrink-0 flex-col items-center justify-center rounded-[13px] leading-none ${clase} ${className}`}>
      <span className="text-[9.5px] font-medium uppercase tracking-[0.06em] opacity-70">{semana}</span>
      <span className="mt-[3px] text-[17px] font-semibold tabular-nums tracking-[-0.02em]">{dia}</span>
      <span className="mt-[2px] text-[9.5px] opacity-70">{mes}</span>
    </span>
  );
}

/** Tono de la baldosa según el momento de la estadía. */
export function tonoTile(r: Pick<ReservaBase, 'estado' | 'check_in' | 'check_out'>, hoy: string): 'claro' | 'lima' | 'oscuro' | 'tachado' {
  if (esCancelada(r)) return 'tachado';
  const e = estadoEstadia(r, hoy);
  if (e === 'llega_hoy') return 'lima';
  if (e === 'en_casa' || e === 'se_va_hoy') return 'oscuro';
  return 'claro';
}

/** Barra apilada y leyenda de canales de venta. */
export function BarraCanales({ canales, oscuro = false }: { canales: { canal: CanalReserva; reservas: number }[]; oscuro?: boolean }) {
  const filas = canales.filter((c) => c.reservas > 0);
  const total = filas.reduce((a, c) => a + c.reservas, 0);
  if (!total) return null;
  return (
    <div>
      <div className="flex h-2 w-full gap-[3px] overflow-hidden" aria-hidden>
        {filas.map((c) => (
          <span key={c.canal} className="rounded-full" style={{ width: `${(c.reservas / total) * 100}%`, background: CANAL_RESERVA[c.canal]?.color ?? '#E6E7E0' }} />
        ))}
      </div>
      <ul className="mt-3 grid grid-cols-1 gap-x-4 gap-y-1.5 sm:grid-cols-2">
        {filas.map((c) => (
          <li key={c.canal} className="flex min-w-0 items-center gap-2 text-[12.5px]">
            <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: CANAL_RESERVA[c.canal]?.color ?? '#E6E7E0' }} aria-hidden />
            <span className={`min-w-0 flex-1 truncate ${oscuro ? 'text-white/70' : 'text-[#3D4238]'}`}>{CANAL_RESERVA[c.canal]?.label ?? c.canal}</span>
            <span className={`shrink-0 font-semibold tabular-nums ${oscuro ? 'text-white' : 'text-[#141613]'}`}>{numero.format(c.reservas)}</span>
            <span className={`w-9 shrink-0 text-right text-[11.5px] tabular-nums ${oscuro ? 'text-white/45' : 'text-[#A3A79C]'}`}>{Math.round((c.reservas / total) * 100)} %</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
