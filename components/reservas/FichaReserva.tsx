'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';
import { ArrowRight, BedDouble, ChevronLeft, ChevronRight, Mail, MessageCircle, Phone, UserRound } from 'lucide-react';
import {
  BOTON_CLARO,
  BOTON_OSCURO,
  ETIQUETA,
  EncabezadoEscritorio,
  EncabezadoMovil,
  M_BOTON_CLARO,
  M_BOTON_OSCURO,
  M_DESTACADA,
  M_LISTA,
  M_PANEL,
  M_TARJETA,
  M_TITULO,
  TARJETA,
  TARJETA_OSCURA,
  VacioMovil,
} from '@/components/panel/disenio';
import { Avatar, ChipTipo, dinero, fechaHora, formatoTelefono, nombreCompleto, telUrl } from '@/components/panel/comun';
import type { FichaReserva as Datos, ReservaFila } from '@/lib/reservas/consultas';
import {
  CANAL_RESERVA,
  TZ,
  canalReserva,
  esPrueba,
  estadoEstadia,
  estadoOrbe,
  etiquetaHabitacion,
  habitacionTexto,
  monto,
  nombreHuesped,
  noches,
  personasTexto,
  textoEstadia,
  type EstadoEstadia,
} from '@/lib/reservas/estadia';
import { esSoloFecha, lineaDeTiempo, type EventoReserva } from '@/lib/reservas/linea';
import { plural } from '@/lib/inicio/calculos';
import { ChipEstadia, ChipEstadoOrbe, ChipPrueba, TileFecha, diaCorto, rangoFechas, tonoTile } from './piezas';

// Ficha de una reserva de Orbe: la estadía (tarjeta verde con el avance), el huésped y su
// contacto, todos los datos que mandó Orbe, la línea de tiempo (avisos de Orbe, etiquetas de
// seguimiento, automatizaciones, check-in y check-out) y sus otras reservas.

const numero = new Intl.NumberFormat('es-CR');

function fechaLarga(iso: string | null | undefined): string {
  if (!iso) return '—';
  if (esSoloFecha(iso)) {
    return new Intl.DateTimeFormat('es-CR', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(iso)).replace(/\./g, '');
  }
  const dia = new Intl.DateTimeFormat('es-CR', { timeZone: TZ, day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(iso)).replace(/\./g, '');
  return `${dia}, ${fechaHora(iso).split(', ').pop()}`;
}

function horaDe(iso: string): string {
  return fechaHora(iso).split(', ').pop() ?? '';
}

const PASOS = ['Reservada', 'Llega', 'En casa', 'Se fue'] as const;

function pasoActual(e: EstadoEstadia): number {
  switch (e) {
    case 'llega_hoy':
      return 1;
    case 'en_casa':
    case 'se_va_hoy':
      return 2;
    case 'pasada':
      return 3;
    default:
      return 0;
  }
}

export function FichaReserva({ d, ahora, hoy }: { d: Datos; ahora: string; hoy: string }) {
  const r = d.reserva;
  const nombre = nombreHuesped(r);
  const n = noches(r);
  const subtitulo = `${rangoFechas(r, hoy)} · ${plural(n, 'noche', 'noches')} · ${habitacionTexto(r)}`;
  const eventos = lineaDeTiempo(d, new Date(ahora));

  return (
    <div className="lg:pb-6">
      <Link href="/reservas" className="-mt-1 mb-2 inline-flex min-h-[38px] items-center gap-1 text-[12.5px] text-[#6F7568] lg:hidden">
        <ChevronLeft className="h-4 w-4" aria-hidden />
        Reservas
      </Link>

      <EncabezadoEscritorio
        sobretitulo={`Reserva · ${r.id_reserva_principal}`}
        titulo={nombre}
        bajada={
          <span className="flex flex-wrap items-center gap-2">
            <span>{subtitulo}</span>
            <ChipEstadoOrbe estado={r.estado} />
            {r.estado !== 'Cancel' ? <ChipEstadia r={r} hoy={hoy} /> : null}
            {esPrueba(r) ? <ChipPrueba /> : null}
          </span>
        }
        acciones={
          d.contacto ? (
            <>
              <Link href={`/contactos/${d.contacto.id}`} className={BOTON_CLARO}>
                <UserRound className="h-4 w-4" aria-hidden />
                Ficha del contacto
              </Link>
              <Link href={`/bandeja/${d.contacto.id}`} className={BOTON_OSCURO}>
                <MessageCircle className="h-4 w-4" aria-hidden />
                Conversar
              </Link>
            </>
          ) : null
        }
      />
      <EncabezadoMovil
        sobretitulo={r.id_reserva_principal}
        titulo={nombre}
        bajada={
          <span className="flex flex-wrap items-center gap-1.5">
            <span>{subtitulo}</span>
            <ChipEstadoOrbe estado={r.estado} className="!h-5 !text-[11px]" />
            {esPrueba(r) ? <ChipPrueba /> : null}
          </span>
        }
      />

      {d.avisos.length ? (
        <p role="alert" className="mb-4 rounded-2xl bg-[#FCEAE2] px-4 py-2.5 text-[13px] text-[#B03A0B]">
          No se pudo leer {d.avisos.join(', ')}. Lo demás está al día.
        </p>
      ) : null}

      <div className="grid gap-[13px] lg:gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="min-w-0 space-y-[13px] lg:space-y-5">
          <Estadia d={d} hoy={hoy} />
          <div className="xl:hidden">
            <Huesped d={d} />
          </div>
          <Detalle d={d} />
          <LineaDeTiempo eventos={eventos} />
        </div>
        <div className="min-w-0 space-y-[13px] lg:space-y-5">
          <div className="hidden xl:block">
            <Huesped d={d} />
          </div>
          <OtrasReservas otras={d.otras} hoy={hoy} porCorreo={!r.contacto_id} />
        </div>
      </div>
    </div>
  );
}

// ── Estadía (tarjeta verde) ──

function Estadia({ d, hoy }: { d: Datos; hoy: string }) {
  const r = d.reserva;
  const e = estadoEstadia(r, hoy);
  const cancelada = e === 'cancelada';
  const actual = pasoActual(e);
  const n = noches(r);
  const m = monto(r);
  const moneda = r.moneda ?? 'USD';

  const extremo = (titulo: string, iso: string | null) => (
    <div className="min-w-0">
      <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-white/50">{titulo}</p>
      <p className={`mt-1.5 text-[22px] font-semibold leading-tight tracking-[-0.03em] lg:text-[28px] ${cancelada ? 'text-white/50 line-through' : ''}`}>{iso ? diaCorto(iso) : '—'}</p>
      <p className="mt-0.5 text-[12.5px] text-white/55">{iso ? `${new Intl.DateTimeFormat('es-CR', { timeZone: TZ, year: 'numeric' }).format(new Date(iso))} · ${horaDe(iso)}` : 'Sin fecha'}</p>
    </div>
  );

  return (
    <section aria-label="Estadía" className={`${M_DESTACADA} lg:p-6 ${TARJETA_OSCURA}`}>
      <div className="flex items-start justify-between gap-3">
        <h2 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-white/60">Estadía</h2>
        <span className={`rounded-full px-2.5 py-1 text-[12px] font-medium ${cancelada ? 'bg-[#C2410C]/25 text-[#FDBA74]' : 'bg-white/10 text-[#C6F36B]'}`}>
          {textoEstadia(r, hoy)}
        </span>
      </div>

      <div className="mt-4 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3 lg:mt-5 lg:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)_auto] lg:gap-6">
        {extremo('Check-in', r.check_in)}
        <ArrowRight className="h-5 w-5 text-[#C6F36B]" aria-hidden />
        {extremo('Check-out', r.check_out)}
        <div className="col-span-3 flex items-baseline gap-2 border-t border-white/10 pt-3 lg:col-span-1 lg:block lg:border-0 lg:pt-0 lg:text-right">
          <p className="text-[34px] font-semibold leading-none tracking-[-0.04em] tabular-nums lg:text-[48px]">{numero.format(n)}</p>
          <p className="text-[12.5px] text-white/55 lg:mt-1">{n === 1 ? 'noche' : 'noches'}</p>
        </div>
      </div>

      {/* Avance de la estadía, tipo Brickline. */}
      <ol className="mt-5 grid grid-cols-4 gap-1.5" aria-label="Avance de la estadía">
        {PASOS.map((p, i) => {
          const hecho = !cancelada && i < actual;
          const activo = !cancelada && i === actual;
          return (
            <li key={p} aria-current={activo ? 'step' : undefined}>
              <span className={`block h-1.5 rounded-full ${activo ? 'bg-[#C6F36B]' : hecho ? 'bg-[#C6F36B]/45' : 'bg-white/10'}`} />
              <span className={`mt-1.5 block truncate text-[11.5px] ${activo ? 'font-semibold text-[#C6F36B]' : hecho ? 'text-white/70' : 'text-white/40'}`}>{p}</span>
            </li>
          );
        })}
      </ol>

      <dl className="mt-5 grid grid-cols-3 gap-2">
        {[
          { t: 'Huéspedes', v: personasTexto(r.adultos, r.ninos) },
          { t: 'Habitación', v: habitacionTexto(r) },
          { t: 'Monto', v: m !== null ? dinero(m, moneda) : '—', s: m !== null && n > 0 ? `${dinero(m / n, moneda)}/noche` : null },
        ].map((x) => (
          <div key={x.t} className="min-w-0 rounded-[14px] bg-white/[0.07] px-3 py-2.5 lg:rounded-2xl">
            <dt className="text-[11px] text-white/50">{x.t}</dt>
            <dd className="mt-0.5 truncate text-[13.5px] font-semibold lg:text-[15px]">{x.v}</dd>
            {x.s ? <dd className="hidden truncate text-[11px] text-white/45 min-[400px]:block">{x.s}</dd> : null}
          </div>
        ))}
      </dl>
    </section>
  );
}

// ── Huésped ──

function Huesped({ d }: { d: Datos }) {
  const r = d.reserva;
  const c = d.contacto;
  const correo = c?.email ?? r.email;
  const telefono = c?.telefono ?? (r.telefono?.trim() || null);
  const filas: { icono: ReactNode; t: string; v: ReactNode }[] = [
    { icono: <Mail className="h-4 w-4" aria-hidden />, t: 'Correo', v: correo ? <span className="break-all">{correo}</span> : '—' },
    {
      icono: <Phone className="h-4 w-4" aria-hidden />,
      t: 'Teléfono',
      v: telefono ? (
        <a href={telUrl(telefono)} className="underline-offset-2 hover:underline">
          {formatoTelefono(telefono)}
        </a>
      ) : (
        '—'
      ),
    },
  ];
  if (c?.pais) filas.push({ icono: <span className="text-[11px] font-semibold">País</span>, t: 'País', v: c.pais });
  if (c?.idioma) filas.push({ icono: <span className="text-[11px] font-semibold">Id.</span>, t: 'Idioma', v: c.idioma.toUpperCase() });

  return (
    <section aria-label="Huésped" className={`${M_PANEL} lg:p-6 border ${TARJETA}`}>
      <div className="flex items-center justify-between gap-2">
        <h2 className={`${M_TITULO} lg:text-[11px] ${ETIQUETA}`}>Huésped</h2>
        {c ? <ChipTipo tipo={c.tipo} /> : null}
      </div>
      <div className="mt-4 flex items-center gap-3">
        {c ? (
          <Avatar c={c} foto={c.foto_url} tam={48} />
        ) : (
          <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-[#F1F2EC] text-[#7C8176]" aria-hidden>
            <UserRound className="h-5 w-5" />
          </span>
        )}
        <div className="min-w-0">
          {c ? (
            <Link href={`/contactos/${c.id}`} className="block truncate text-[16px] font-semibold tracking-[-0.01em] text-[#141613] underline-offset-2 hover:underline">
              {nombreCompleto(c)}
            </Link>
          ) : (
            <p className="truncate text-[16px] font-semibold text-[#141613]">{nombreHuesped(r)}</p>
          )}
          <p className="truncate text-[12.5px] text-[#7C8176]">{c ? (c.etiquetas.length ? c.etiquetas.slice(0, 3).join(' · ') : 'Contacto del CRM') : 'Sin contacto enlazado en el CRM'}</p>
        </div>
      </div>
      <dl className="mt-4 divide-y divide-[#EEEFE8] border-t border-[#EEEFE8]">
        {filas.map((f) => (
          <div key={f.t} className="flex items-center gap-3 py-2.5">
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-[#F1F2EC] text-[#7C8176]" aria-hidden>
              {f.icono}
            </span>
            <dt className="sr-only">{f.t}</dt>
            <dd className="min-w-0 flex-1 text-[13.5px] text-[#141613]">{f.v}</dd>
          </div>
        ))}
      </dl>
      {c ? (
        <div className="mt-3 grid grid-cols-2 gap-2 lg:hidden">
          <Link href={`/contactos/${c.id}`} className={M_BOTON_CLARO}>
            Ver ficha
          </Link>
          <Link href={`/bandeja/${c.id}`} className={M_BOTON_OSCURO}>
            Conversar
          </Link>
        </div>
      ) : null}
      {c ? (
        <Link href={`/contactos/${c.id}`} className="mt-3 hidden items-center gap-1 text-[13px] font-medium text-[#4A6B17] transition hover:text-[#141613] lg:inline-flex">
          Ver la ficha completa <ArrowRight className="h-3.5 w-3.5" aria-hidden />
        </Link>
      ) : null}
    </section>
  );
}

// ── Detalle (todo lo que mandó Orbe) ──

function Detalle({ d }: { d: Datos }) {
  const r = d.reserva;
  const canal = canalReserva(r);
  const m = monto(r);
  const base = monto({ monto_total: r.monto_tarifa_base });
  const moneda = r.moneda ?? 'USD';
  const filas: { t: string; v: ReactNode }[] = [
    { t: 'Código de la reserva', v: <span className="font-mono text-[12.5px]">{r.id_reserva_principal}</span> },
    { t: 'Código en Orbe', v: r.id_reserva_secundario ? <span className="font-mono text-[12.5px]">{r.id_reserva_secundario}</span> : '—' },
    { t: 'Estado en Orbe', v: r.estado ? `${estadoOrbe(r.estado).label} · ${r.estado}` : '—' },
    {
      t: 'Canal de venta',
      v: (
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full" style={{ background: CANAL_RESERVA[canal].color }} aria-hidden />
          {CANAL_RESERVA[canal].label}
          {r.tipo_canal_venta ? <span className="text-[#A3A79C]">· tipo {r.tipo_canal_venta}</span> : null}
        </span>
      ),
    },
    { t: 'Agente de origen', v: r.agente_origen || '—' },
    { t: 'Hotel', v: r.nombre_hotel || '—' },
    { t: 'Habitación', v: `${etiquetaHabitacion(r.tipo_habitacion)}${r.tipo_habitacion && etiquetaHabitacion(r.tipo_habitacion) !== r.tipo_habitacion ? ` (${r.tipo_habitacion})` : ''}` },
    { t: 'Cantidad de habitaciones', v: numero.format(r.cantidad_habitaciones ?? 1) },
    { t: 'Adultos', v: numero.format(r.adultos ?? 0) },
    { t: 'Niños', v: numero.format(r.ninos ?? 0) },
    { t: 'Monto total', v: m !== null ? dinero(m, moneda) : '—' },
    { t: 'Tarifa base', v: base !== null && base > 0 ? `${dinero(base, moneda)} por noche` : '—' },
    { t: 'Check-in', v: fechaLarga(r.check_in) },
    { t: 'Check-out', v: fechaLarga(r.check_out) },
    { t: 'Reservada el', v: fechaLarga(r.fecha_creacion_reserva) },
    { t: 'Último aviso de Orbe', v: fechaLarga(r.timestamp_webhook) },
    {
      t: 'Etiqueta de seguimiento',
      v: r.etiqueta_actual ? (
        <span>
          {r.etiqueta_actual}
          {r.etiqueta_actualizada_en ? <span className="text-[#A3A79C]"> · {fechaLarga(r.etiqueta_actualizada_en)}</span> : null}
        </span>
      ) : (
        '—'
      ),
    },
    { t: 'Actualizada en el panel', v: fechaLarga(r.updated_at) },
  ];
  return (
    <section aria-label="Detalle de la reserva">
      <h2 className={`mb-2 ${M_TITULO} lg:hidden`}>Detalle</h2>
      <div className={`${M_TARJETA} px-3.5 lg:p-6 border ${TARJETA}`}>
        <h2 className={`hidden lg:block ${ETIQUETA}`}>Detalle de la reserva</h2>
        <dl className="divide-y divide-[#E9ECE3] lg:mt-3 lg:grid lg:grid-cols-2 lg:gap-x-8 lg:divide-y-0">
          {filas.map((f) => (
            <div key={f.t} className="flex min-h-11 items-baseline justify-between gap-4 py-2.5 lg:border-b lg:border-[#EEEFE8]">
              <dt className="shrink-0 text-[12.5px] text-[#7C8176]">{f.t}</dt>
              <dd className="min-w-0 text-right text-[13.5px] text-[#141613]">{f.v}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}

// ── Línea de tiempo ──

const PUNTO: Record<EventoReserva['tono'], string> = {
  lima: 'bg-[#6FA82B]',
  ambar: 'bg-[#E0A030]',
  rojo: 'bg-[#C2410C]',
  tinta: 'bg-[#141613]',
  gris: 'bg-[#A3A79C]',
  cielo: 'bg-[#4A8BB8]',
};

function LineaDeTiempo({ eventos }: { eventos: EventoReserva[] }) {
  const automatizaciones = eventos.some((e) => e.tipo === 'automatizacion');
  const etiquetas = eventos.some((e) => e.tipo === 'etiqueta');
  return (
    <section aria-label="Línea de tiempo">
      <h2 className={`mb-2 ${M_TITULO} lg:hidden`}>Línea de tiempo</h2>
      <div className={`${M_PANEL} lg:p-6 border ${TARJETA}`}>
        <h2 className={`hidden lg:block ${ETIQUETA}`}>Línea de tiempo</h2>
        {eventos.length === 0 ? (
          <p className="py-6 text-center text-[13px] text-[#7C8176]">Todavía no hay movimientos de esta reserva.</p>
        ) : (
          <ol className="relative lg:mt-4">
            {eventos.map((ev, i) => (
              <li key={ev.id} className="relative flex gap-3 pb-4 last:pb-0">
                {i < eventos.length - 1 ? <span className="absolute left-[5px] top-4 h-[calc(100%-8px)] w-px bg-[#E6E7E0]" aria-hidden /> : null}
                <span className={`relative mt-[5px] h-[11px] w-[11px] shrink-0 rounded-full ring-[3px] ring-white ${ev.futuro ? 'border border-dashed border-[#A3A79C] bg-white' : PUNTO[ev.tono]}`} aria-hidden />
                <div className="min-w-0 flex-1">
                  <p className="lg:flex lg:items-baseline lg:justify-between lg:gap-x-3">
                    <span className={`block text-[13.5px] font-medium ${ev.futuro ? 'text-[#7C8176]' : 'text-[#141613]'}`}>{ev.titulo}</span>
                    <span className="block shrink-0 text-[12px] tabular-nums text-[#A3A79C]">{fechaLarga(ev.at)}</span>
                  </p>
                  {ev.detalle ? <p className="mt-0.5 text-[12.5px] text-[#7C8176]">{ev.detalle}</p> : null}
                </div>
              </li>
            ))}
          </ol>
        )}
        {!automatizaciones ? (
          <p className="mt-4 border-t border-[#EEEFE8] pt-3 text-[12px] text-[#A3A79C]">
            Ninguna automatización del panel corrió todavía para esta reserva.
            {etiquetas ? ' Las etiquetas de seguimiento son las del sistema anterior (GoHighLevel).' : ''}
          </p>
        ) : null}
      </div>
    </section>
  );
}

// ── Otras reservas del huésped ──

function OtrasReservas({ otras, hoy, porCorreo }: { otras: ReservaFila[]; hoy: string; porCorreo: boolean }) {
  return (
    <section aria-label="Otras reservas">
      <h2 className={`mb-2 ${M_TITULO} lg:hidden`}>Otras reservas</h2>
      <div className={`${M_TARJETA} lg:p-6 border ${TARJETA}`}>
        <div className="hidden items-center justify-between gap-2 lg:flex">
          <h2 className={ETIQUETA}>Otras reservas</h2>
          {otras.length ? <span className="text-[12px] text-[#A3A79C]">{numero.format(otras.length)}</span> : null}
        </div>
        {otras.length === 0 ? (
          <>
            <div className="lg:hidden">
              <VacioMovil icono={<BedDouble className="h-[18px] w-[18px]" strokeWidth={1.7} />} titulo="Es su única reserva" />
            </div>
            <p className="hidden py-6 text-center text-[13px] text-[#7C8176] lg:block">Es su única reserva{porCorreo ? ' con este correo' : ''}.</p>
          </>
        ) : (
          <ul className={`${M_LISTA} border-0 lg:mt-3 lg:divide-[#EEEFE8] lg:px-0`}>
            {otras.map((o) => (
              <li key={o.id}>
                <Link href={`/reservas/${o.id}`} className="-mx-2 flex min-h-[64px] items-center gap-3 rounded-xl px-2 py-2.5 transition hover:bg-[#F6F7F2]">
                  <TileFecha iso={o.check_in} tono={tonoTile(o, hoy)} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13.5px] font-medium text-[#141613]">{rangoFechas(o, hoy)}</span>
                    <span className="mt-0.5 flex min-w-0 items-center gap-1.5 text-[12px] text-[#7C8176]">
                      <span className="truncate">
                        {plural(noches(o), 'noche', 'noches')} · {habitacionTexto(o)}
                      </span>
                      <ChipEstadoOrbe estado={o.estado} className="!h-5 !px-2 !text-[11px]" />
                    </span>
                  </span>
                  <ChevronRight className="h-4 w-4 shrink-0 text-[#A3A79C]" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
