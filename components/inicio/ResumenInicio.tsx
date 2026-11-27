'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  ArrowUpRight,
  BedDouble,
  Bot,
  CalendarDays,
  ChevronRight,
  CircleCheck,
  Clock3,
  Inbox,
  LogIn,
  LogOut,
  MessageCircle,
  MessagesSquare,
  ShieldAlert,
} from 'lucide-react';
import {
  BOTON_CLARO,
  BOTON_OSCURO,
  Delta,
  ETIQUETA,
  EncabezadoEscritorio,
  EncabezadoMovil,
  M_BOTON_LIMA,
  M_DESTACADA,
  M_ENLACE,
  M_LISTA,
  M_METRICA,
  M_NOTA,
  M_PANEL,
  M_TARJETA,
  M_TITULO,
  NUMERO_GRANDE,
  Sparkline,
  TARJETA,
  TARJETA_OSCURA,
  VacioMovil,
  fechaSobretitulo,
  saludo,
} from '@/components/panel/disenio';
import { Avatar, ChipTipo, fechaRelativa, formatoTelefono, horaCorta, nombreCompleto, origenLabel, dinero } from '@/components/panel/comun';
import { usePanel } from '@/components/panel/Estructura';
import { CANALES } from '@/lib/crm/tipos';
import { bajadaDelDia, deltaPorcentual, plural, suma, ventanas, type PuntoDia } from '@/lib/inicio/calculos';
import type { ConversacionEspera, ResumenInicio as Datos, ResumenMensajes, TareaInicio } from '@/lib/inicio/resumen';
import type { ReservaFila, ResumenReservas } from '@/lib/reservas/consultas';
import { TZ, claveDiaCR, diasEntre, habitacionTexto, nombreHuesped, noches, personasTexto } from '@/lib/reservas/estadia';
import { diaCorto, etiquetaDiaAgenda } from '@/components/reservas/piezas';

// Inicio: el resumen del día, portado del Resumen del CRM de EcoViva y adaptado al lodge.
// Teléfono (InicioMovil, oculto desde lg): una columna con lo urgente arriba (quién espera
// respuesta), los números del día, "Hoy en el lodge" y el resto. Escritorio (InicioEscritorio):
// saludo grande, indicadores con tendencia, la tarjeta verde de mensajes, quién espera,
// hoy en el lodge, próximas llegadas, tareas, últimos contactos y el asistente IA.
// Todo con datos reales (lib/inicio/resumen.ts); lo que no hay, estado vacío.

const numero = new Intl.NumberFormat('es-CR');

export function ResumenInicio({ datos }: { datos: Datos }) {
  const ahora = new Date(datos.ahora);
  const m = datos.mensajes;
  const r = datos.reservas;
  const bajada = bajadaDelDia({
    llegan: r?.llegan_hoy ?? 0,
    seVan: r?.se_van_hoy ?? 0,
    personasEnCasa: r?.personas_en_casa ?? 0,
    esperan: m?.bandeja ?? 0,
    vencidas: m?.tareas_vencidas ?? 0,
  });
  return (
    <>
      <InicioMovil d={datos} ahora={ahora} bajada={bajada} />
      <InicioEscritorio d={datos} ahora={ahora} bajada={bajada} />
    </>
  );
}

const CANAL_LABEL: Record<string, string> = CANALES;

function etiquetaCanal(c: string): string {
  return CANAL_LABEL[c] ?? c;
}

function nombreConversacion(c: ConversacionEspera): string {
  return nombreCompleto({ nombre: c.nombre, apellidos: c.apellidos, empresa: c.empresa, telefono: c.telefono, email: c.email });
}

function FallaCarga({ oscuro = false, que }: { oscuro?: boolean; que: string }) {
  return <p className={`my-auto py-8 text-center text-[13px] ${oscuro ? 'text-white/50' : 'text-[#7C8176]'}`}>No se pudo cargar {que}. Recargá la página.</p>;
}

// ══════════════════════════════════════════════════════════════════════════════
//  Teléfono y tableta (< lg). Diseño: docs de EcoViva (diseno-panel-movil.md).
// ══════════════════════════════════════════════════════════════════════════════

function fechaLarga(ahora: Date): string {
  const f = new Intl.DateTimeFormat('es-CR', { timeZone: TZ, weekday: 'long', day: 'numeric', month: 'long' }).format(ahora);
  return f.charAt(0).toUpperCase() + f.slice(1);
}

function InicioMovil({ d, ahora, bajada }: { d: Datos; ahora: Date; bajada: string }) {
  const m = d.mensajes;
  const esperan = m?.bandeja ?? 0;
  return (
    <div className="lg:hidden">
      <EncabezadoMovil className="!mb-0" sobretitulo={fechaLarga(ahora)} titulo={`${saludo(ahora)}.`} bajada={bajada} />

      <section aria-label="Bandeja" className={`${M_DESTACADA} mb-[13px] mt-[18px]`}>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-[20px] font-semibold leading-tight tracking-[-0.03em]">
              {!m ? 'Bandeja' : esperan ? `${numero.format(esperan)} ${esperan === 1 ? 'espera' : 'esperan'} respuesta` : 'Bandeja al día'}
            </h2>
            <p className="mt-[5px] text-[12.5px] text-[#C0D2C7]">
              {!m ? 'No se pudo leer la bandeja.' : esperan ? 'Revisá las conversaciones pendientes.' : 'Nadie espera respuesta por ahora.'}
            </p>
          </div>
          <span className="grid h-[42px] w-[42px] shrink-0 place-items-center rounded-[13px] bg-white/[0.08] text-[#C2F567]">
            <MessagesSquare className="h-[19px] w-[19px]" strokeWidth={1.7} aria-hidden />
          </span>
        </div>
        <Link href={esperan ? '/bandeja?filtro=sin_responder' : '/bandeja'} className={`mt-[15px] w-full ${M_BOTON_LIMA}`}>
          {esperan ? 'Ir a la bandeja' : 'Abrir la bandeja'}
          <ArrowUpRight className="h-4 w-4" aria-hidden />
        </Link>
      </section>

      <MetricasMovil d={d} />
      {m ? <MensajesSieteDias m={m} /> : null}
      <HoyMovil d={d} ahora={ahora} />

      <div className="mt-6 space-y-6">
        {m && m.esperan.length ? <EsperanMovil m={m} ahora={ahora} /> : null}
        <LlegadasMovil llegadas={d.llegadas} hoy={d.hoy} />
        <ContactosMovil contactos={d.contactos} ahora={ahora} />
        {m ? <PorCanalMovil m={m} /> : null}
      </div>
    </div>
  );
}

function SeccionMovil({ titulo, enlace, children }: { titulo: string; enlace?: { href: string; texto: string }; children: ReactNode }) {
  return (
    <section>
      <div className="mb-2 flex min-h-10 items-center justify-between gap-2">
        <h2 className={M_TITULO}>{titulo}</h2>
        {enlace ? (
          <Link href={enlace.href} className={M_ENLACE}>
            {enlace.texto}
            <ArrowRight className="h-[15px] w-[15px]" aria-hidden />
          </Link>
        ) : null}
      </div>
      {children}
    </section>
  );
}

function pctTexto(p: number): string {
  return `${p > 0 ? '+' : p < 0 ? '−' : ''}${numero.format(Math.abs(p))} %`;
}

function MetricasMovil({ d }: { d: Datos }) {
  const m = d.mensajes;
  const r = d.reservas;
  const v = m ? ventanas(m.serie_entrantes) : null;
  const pct = v ? deltaPorcentual(v.actuales, v.previos) : null;
  const tarjetas = [
    {
      etiqueta: 'Mensajes · 7 días',
      valor: v ? v.actuales : null,
      pie: pct !== null ? (
        <>
          {pctTexto(pct)}
          <span className="sr-only"> respecto a los 7 días anteriores</span>
        </>
      ) : m ? (
        `${plural(m.personas_hoy, 'persona escribió', 'personas escribieron')} hoy`
      ) : (
        'No se pudo leer'
      ),
      href: '/bandeja',
    },
    {
      etiqueta: 'Llegadas · 7 días',
      valor: r ? r.llegadas_7d : null,
      pie: r ? (r.personas_en_casa ? `${plural(r.personas_en_casa, 'huésped', 'huéspedes')} en casa hoy` : 'Nadie en casa esta noche') : 'No se pudo leer',
      href: '/reservas?vista=proximas',
    },
  ];
  return (
    <div className="grid grid-cols-2 gap-2.5">
      {tarjetas.map((t) => (
        <Link key={t.etiqueta} href={t.href} className={`${M_METRICA} block min-w-0`}>
          <span className="block text-[11.5px] text-[#6F7568]">{t.etiqueta}</span>
          <strong className="mt-1 block text-[28px] font-semibold leading-[1.3] tracking-[-0.03em] tabular-nums text-[#151914]">{t.valor === null ? '—' : numero.format(t.valor)}</strong>
          <span className="block text-[11.5px] leading-snug text-[#4D6E16]">{t.pie}</span>
        </Link>
      ))}
    </div>
  );
}

function MensajesSieteDias({ m }: { m: ResumenMensajes }) {
  const serie = m.serie_entrantes.slice(-7);
  if (serie.length < 2) return null;
  const max = Math.max(1, ...serie.map((x) => x.n));
  const ALTO = 72;
  const descripcion = `Mensajes recibidos por día, últimos ${serie.length} días: ${serie
    .map((x, i) => `${i === serie.length - 1 ? 'hoy' : Number(x.dia.slice(8, 10))}, ${x.n}`)
    .join('; ')}.`;
  return (
    <section aria-label="Mensajes recibidos" className={`${M_PANEL} mt-[13px] !px-[17px] !py-4`}>
      <div className="flex items-baseline justify-between gap-2">
        <h2 className={M_TITULO}>Mensajes recibidos</h2>
        <span className={M_NOTA}>{serie.length} días</span>
      </div>
      <div role="img" aria-label={descripcion} className="mt-[11px] grid grid-cols-7 items-end gap-2.5 min-[381px]:gap-[13px]" style={{ height: ALTO + 40 }}>
        {serie.map((x, i) => {
          const hoy = i === serie.length - 1;
          return (
            <div key={x.dia} className="flex h-full flex-col items-center justify-end gap-[5px] text-[10.5px] text-[#6F7568]">
              <b className="text-[11px] font-medium tabular-nums text-[#151914]">{x.n || ''}</b>
              <span
                className={`w-full max-w-[26px] rounded-b-[2px] rounded-t-[5px] ${hoy ? 'bg-[#C2F567]' : 'bg-[#EEF8D6]'}`}
                style={{ height: x.n ? Math.max(6, Math.round((x.n / max) * ALTO)) : 3 }}
              />
              <span className={hoy ? 'font-medium text-[#151914]' : undefined}>{hoy ? 'Hoy' : Number(x.dia.slice(8, 10))}</span>
            </div>
          );
        })}
      </div>
      <div className="mt-3 flex items-center justify-between gap-2">
        <span className={M_NOTA}>{plural(m.personas_30d, 'persona escribió', 'personas escribieron')} en 30 días</span>
        <Link href="/bandeja" className={M_ENLACE}>
          Bandeja
          <ArrowRight className="h-[15px] w-[15px]" aria-hidden />
        </Link>
      </div>
    </section>
  );
}

function HoyMovil({ d, ahora }: { d: Datos; ahora: Date }) {
  const r = d.reservas;
  const m = d.mensajes;
  const proxima = (d.llegadas ?? [])[0];
  const proximaTexto = proxima?.check_in ? `${etiquetaDiaAgenda(proxima.check_in, d.hoy)} · ${nombreHuesped(proxima)}` : 'No hay llegadas por delante.';
  const vencidas = m?.tareas_vencidas ?? 0;
  const paraHoy = m?.tareas_hoy ?? 0;
  const bot7 = m ? suma(m.bot_serie.slice(-7).map((x) => x.n)) : 0;
  const porCanal = (m?.por_canal ?? []).filter((c) => c.entrantes > 0);
  const principal = porCanal[0];
  const totalEnt = Math.max(1, suma(porCanal.map((c) => c.entrantes)));

  const filas: { href: string; icono: ReactNode; titulo: string; detalle: string; chip?: ReactNode }[] = [
    {
      href: '/reservas?vista=hoy',
      icono: <BedDouble className="h-[18px] w-[18px]" strokeWidth={1.7} />,
      titulo: !r
        ? 'Reservas'
        : r.llegan_hoy || r.se_van_hoy
          ? [r.llegan_hoy ? plural(r.llegan_hoy, 'llega', 'llegan') : null, r.se_van_hoy ? plural(r.se_van_hoy, 'se va', 'se van') : null].filter(Boolean).join(' · ')
          : r.en_casa
            ? `${plural(r.personas_en_casa, 'huésped', 'huéspedes')} en casa`
            : 'Nadie llega ni se va hoy',
      detalle: !r ? 'No se pudo leer.' : r.llegan_hoy || r.se_van_hoy ? `${plural(r.personas_en_casa, 'huésped', 'huéspedes')} en casa esta noche` : `Próxima: ${proximaTexto}`,
    },
    {
      href: '/tareas',
      icono: <CircleCheck className="h-[18px] w-[18px]" strokeWidth={1.7} />,
      titulo: vencidas ? plural(vencidas, 'tarea vencida', 'tareas vencidas') : paraHoy ? plural(paraHoy, 'tarea para hoy', 'tareas para hoy') : 'Tareas al día',
      detalle: vencidas ? (paraHoy ? `y ${numero.format(paraHoy)} para hoy` : 'Revisalas en Tareas.') : paraHoy ? 'Pendientes del día.' : 'No hay pendientes.',
      chip: vencidas ? (
        <span className="rounded-lg bg-[#FFF0E7] px-2 py-1 text-[10.5px] font-medium text-[#C34117]">Atrasadas</span>
      ) : paraHoy ? null : (
        <span className="rounded-lg bg-[#EEF8D6] px-2 py-1 text-[10.5px] font-medium text-[#4D6E16]">Al día</span>
      ),
    },
    {
      href: '/bandeja',
      icono: <MessageCircle className="h-[18px] w-[18px]" strokeWidth={1.7} />,
      titulo: m?.personas_hoy ? plural(m.personas_hoy, 'persona escribió', 'personas escribieron') : 'Nadie escribió todavía',
      detalle: m
        ? [`${plural(m.personas_30d, 'persona', 'personas')} en 30 días`, principal ? `${etiquetaCanal(principal.canal)} ${Math.round((principal.entrantes / totalEnt) * 100)} %` : null]
            .filter(Boolean)
            .join(' · ')
        : 'No se pudo leer.',
    },
    {
      href: '/revision',
      icono: <Bot className="h-[18px] w-[18px]" strokeWidth={1.7} />,
      titulo: bot7 ? `El asistente respondió ${plural(bot7, 'mensaje', 'mensajes')}` : 'El asistente no respondió esta semana',
      detalle: m
        ? [`${plural(m.bot_conversaciones_7d, 'conversación', 'conversaciones')} en 7 días`, m.escalamientos_7d ? plural(m.escalamientos_7d, 'escalamiento', 'escalamientos') : null]
            .filter(Boolean)
            .join(' · ')
        : 'No se pudo leer.',
    },
  ];

  return (
    <section aria-labelledby="hoy-lodge" className="mt-[18px]">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h2 id="hoy-lodge" className={M_TITULO}>
          Hoy en el lodge
        </h2>
        <Link href="/reservas" className={M_ENLACE}>
          Reservas
          <ArrowRight className="h-[15px] w-[15px]" aria-hidden />
        </Link>
      </div>
      <ul className={M_LISTA}>
        {filas.map((f) => (
          <li key={f.href}>
            <Link href={f.href} className="flex min-h-[64px] items-center gap-[11px] py-3">
              <span className="grid h-[35px] w-[35px] shrink-0 place-items-center rounded-xl bg-[#F4F5EF] text-[#6F7568]" aria-hidden>
                {f.icono}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[14px] font-semibold leading-snug text-[#151914]">{f.titulo}</span>
                <span className="block truncate text-[11.5px] text-[#6F7568]">{f.detalle}</span>
              </span>
              {f.chip ?? <ChevronRight className="h-4 w-4 shrink-0 text-[#9DA295]" aria-hidden />}
            </Link>
          </li>
        ))}
      </ul>
      <span className="sr-only">Actualizado {horaCorta(ahora.toISOString())}</span>
    </section>
  );
}

function EsperanMovil({ m, ahora }: { m: ResumenMensajes; ahora: Date }) {
  return (
    <SeccionMovil titulo="Esperan respuesta" enlace={{ href: '/bandeja?filtro=sin_responder', texto: 'Bandeja' }}>
      <ul className={M_LISTA}>
        {m.esperan.slice(0, 5).map((c) => (
          <li key={c.contacto_id}>
            <Link href={`/bandeja/${c.contacto_id}`} className="flex min-h-[68px] items-center gap-2.5 py-3">
              <Avatar c={c} foto={c.foto_url} tam={37} className="!bg-[#F4F5EF] !text-[#6F7568]" />
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline justify-between gap-2">
                  <span className="truncate text-[13.5px] font-semibold tracking-[-0.01em] text-[#151914]">{nombreConversacion(c)}</span>
                  <span className="shrink-0 text-[11px] text-[#6F7568]">{fechaRelativa(c.ocurrio_at, ahora)}</span>
                </span>
                <span className="mt-1 block truncate text-[11.5px] text-[#6F7568]">
                  {etiquetaCanal(c.tipo)} · {c.contenido?.trim() || 'Mensaje sin texto'}
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </SeccionMovil>
  );
}

function LlegadasMovil({ llegadas, hoy }: { llegadas: ReservaFila[] | null; hoy: string }) {
  return (
    <SeccionMovil titulo="Próximas llegadas" enlace={{ href: '/reservas?vista=proximas', texto: 'Reservas' }}>
      {!llegadas ? (
        <div className={M_TARJETA}>
          <VacioMovil titulo="No se pudieron cargar" texto="Recargá la página." />
        </div>
      ) : !llegadas.length ? (
        <div className={M_TARJETA}>
          <VacioMovil icono={<CalendarDays className="h-[18px] w-[18px]" strokeWidth={1.7} />} titulo="No hay llegadas próximas" texto="Las reservas llegan solas desde Orbe." />
        </div>
      ) : (
        <ul className={M_LISTA}>
          {llegadas.slice(0, 5).map((r) => {
            const esHoy = !!r.check_in && claveDiaCR(r.check_in) === hoy;
            return (
              <li key={r.id}>
                <Link href={`/reservas/${r.id}`} className="flex min-h-[64px] items-center gap-[11px] py-3">
                  <span
                    className={`grid h-[35px] w-[35px] shrink-0 place-items-center rounded-xl ${esHoy ? 'bg-[#C2F567] text-[#18361C]' : 'bg-[#F4F5EF] text-[#6F7568]'}`}
                    aria-hidden
                  >
                    <Clock3 className="h-[18px] w-[18px]" strokeWidth={1.7} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[14px] font-semibold text-[#151914]">{nombreHuesped(r)}</span>
                    <span className="mt-0.5 block truncate text-[11.5px] text-[#6F7568]">
                      {r.check_in ? etiquetaDiaAgenda(r.check_in, hoy) : 'Sin fecha'} · {plural(noches(r), 'noche', 'noches')}
                    </span>
                  </span>
                  <ChevronRight className="h-4 w-4 shrink-0 text-[#9DA295]" aria-hidden />
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </SeccionMovil>
  );
}

function ContactosMovil({ contactos, ahora }: { contactos: Datos['contactos']; ahora: Date }) {
  return (
    <SeccionMovil titulo="Últimos contactos" enlace={{ href: '/contactos', texto: 'Ver todos' }}>
      {!contactos ? (
        <div className={M_TARJETA}>
          <VacioMovil titulo="No se pudieron cargar" texto="Recargá la página." />
        </div>
      ) : !contactos.length ? (
        <div className={M_TARJETA}>
          <VacioMovil titulo="Todavía no hay contactos" />
        </div>
      ) : (
        <ul className={M_LISTA}>
          {contactos.map((c) => (
            <li key={c.id}>
              <Link href={`/contactos/${c.id}`} className="flex min-h-[72px] w-full items-center gap-2.5 py-3.5">
                <Avatar c={c} foto={c.foto_url} tam={37} className="!bg-[#F4F5EF] !text-[#6F7568]" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13.5px] font-semibold tracking-[-0.01em] text-[#151914]">{nombreCompleto(c)}</span>
                  <span className="mt-1 block truncate text-[11.5px] text-[#6F7568]">
                    {origenLabel(c.origen)} · {fechaRelativa(c.created_at, ahora)}
                  </span>
                </span>
                <ChipTipo tipo={c.tipo} className="shrink-0 !rounded-lg" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </SeccionMovil>
  );
}

function PorCanalMovil({ m }: { m: ResumenMensajes }) {
  const filas = m.por_canal.filter((c) => c.entrantes > 0);
  if (!filas.length) return null;
  const total = suma(filas.map((c) => c.entrantes));
  return (
    <SeccionMovil titulo="Mensajes por canal · 30 días">
      <ul className={M_LISTA}>
        {filas.map((c) => (
          <li key={c.canal} className="flex min-h-12 items-center justify-between gap-3 py-2 text-[13.5px]">
            <span className="truncate text-[#3D4238]">{etiquetaCanal(c.canal)}</span>
            <span className="shrink-0 tabular-nums">
              <span className="font-semibold text-[#151914]">{numero.format(c.entrantes)}</span>
              <span className="ml-1.5 text-[12px] text-[#6F7568]">{Math.round((c.entrantes / total) * 100)} %</span>
            </span>
          </li>
        ))}
      </ul>
    </SeccionMovil>
  );
}

// ══════════════════════════════════════════════════════════════════════════════
//  Escritorio (≥ lg). Todo va dentro de `hidden lg:block`: el teléfono no lo ve.
// ══════════════════════════════════════════════════════════════════════════════

const FOCO = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#141613]/25';
const ENLACE_TARJETA = `inline-flex items-center gap-1 rounded-full text-[13px] font-medium text-[#4A6B17] transition hover:text-[#141613] ${FOCO}`;
const FILA_ESCRITORIO = `-mx-2 rounded-xl px-2 transition hover:bg-[#F6F7F2] ${FOCO}`;
const TARJETA_BLANCA = `border ${TARJETA}`;

function EncabezadoTarjeta({ etiqueta, children }: { etiqueta: ReactNode; children?: ReactNode }) {
  return (
    <div className="flex min-h-6 items-center justify-between gap-3">
      <h2 className={ETIQUETA}>{etiqueta}</h2>
      {children}
    </div>
  );
}

function InicioEscritorio({ d, ahora, bajada }: { d: Datos; ahora: Date; bajada: string }) {
  const m = d.mensajes;
  const esperan = m?.bandeja ?? 0;
  return (
    <div className="hidden lg:block">
      <EncabezadoEscritorio
        sobretitulo={fechaSobretitulo(ahora)}
        titulo={
          <>
            {saludo(ahora)}.<span className="mt-1 block text-[#7C8176]">{bajada}</span>
          </>
        }
        acciones={
          <>
            <Link href="/reservas" className={`${BOTON_CLARO} ${FOCO}`}>
              <BedDouble className="h-4 w-4" aria-hidden />
              Reservas
            </Link>
            <Link href={esperan ? '/bandeja?filtro=sin_responder' : '/bandeja'} className={`${BOTON_OSCURO} ${FOCO}`}>
              <Inbox className="h-4 w-4" aria-hidden />
              {esperan ? 'Responder' : 'Ver bandeja'}
              {esperan ? (
                <span className="grid h-5 min-w-5 place-items-center rounded-full bg-[#C6F36B] px-1.5 text-[11px] font-semibold tabular-nums text-[#141613]">{numero.format(esperan)}</span>
              ) : null}
            </Link>
          </>
        }
      />

      {d.fallas.length ? (
        <p role="alert" className="mb-4 rounded-2xl bg-[#FCEAE2] px-4 py-2.5 text-[13px] text-[#B03A0B]">
          No se pudo cargar {d.fallas.join(', ')}. Lo demás está al día.
        </p>
      ) : null}

      <IndicadoresEscritorio d={d} />

      <div className="mt-4 grid gap-4 lg:grid-cols-2 xl:mt-5 xl:grid-cols-12 xl:gap-5">
        <MensajesPorDia m={m} className="lg:col-span-2 xl:col-span-7" />
        <EsperanEscritorio m={m} ahora={ahora} className="xl:col-span-5" />
        <HoyEscritorio d={d} className="xl:col-span-4" />
        <LlegadasEscritorio llegadas={d.llegadas} hoy={d.hoy} className="xl:col-span-4" />
        <TareasEscritorio tareas={d.tareas} m={m} ahora={ahora} className="xl:col-span-4" />
        <ContactosEscritorio contactos={d.contactos} ahora={ahora} className="lg:col-span-2 xl:col-span-8" />
        <AsistenteEscritorio m={m} ahora={ahora} className="lg:col-span-2 xl:col-span-4" />
      </div>
    </div>
  );
}

// ── Indicadores ──

function IndicadoresEscritorio({ d }: { d: Datos }) {
  const m = d.mensajes;
  const r = d.reservas;
  const ent = m ? ventanas(m.serie_entrantes) : null;
  const pctEnt = ent ? deltaPorcentual(ent.actuales, ent.previos) : null;
  const nue = m ? ventanas(m.serie_contactos) : null;
  const pctNue = nue ? deltaPorcentual(nue.actuales, nue.previos) : null;
  const valorAbierto = m?.oportunidades_valor ?? 0;

  return (
    <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-4 xl:gap-5">
      <Kpi
        etiqueta="Mensajes · 7 días"
        valor={ent?.actuales ?? null}
        delta={pctEnt !== null ? <Delta valor={pctEnt} /> : null}
        pie={pctEnt !== null ? 'vs. 7 días anteriores' : m ? `${plural(m.personas_hoy, 'persona escribió', 'personas escribieron')} hoy` : 'No se pudo leer'}
        grafico={m && m.serie_entrantes.length >= 2 ? <Sparkline valores={m.serie_entrantes.slice(-14).map((x) => x.n)} ancho={92} alto={34} /> : null}
        href="/bandeja"
      />
      <Kpi
        etiqueta="Contactos nuevos · 7 días"
        valor={nue?.actuales ?? null}
        delta={pctNue !== null ? <Delta valor={pctNue} /> : null}
        pie={m ? `${numero.format(m.contactos_total)} contactos en total` : 'No se pudo leer'}
        grafico={m && m.serie_contactos.length >= 2 ? <MiniBarras valores={m.serie_contactos.slice(-7).map((x) => x.n)} /> : null}
        href="/contactos"
      />
      <Kpi
        etiqueta="Llegadas · 7 días"
        valor={r?.llegadas_7d ?? null}
        delta={r ? <Delta valor={r.llegadas_7d - r.llegadas_prev_7d} sufijo="" /> : null}
        pie={
          r ? (
            r.personas_en_casa ? (
              <>
                <span className="font-medium text-[#141613]">{numero.format(r.personas_en_casa)}</span> {r.personas_en_casa === 1 ? 'huésped' : 'huéspedes'} en casa esta noche
              </>
            ) : (
              `vs. ${plural(r.llegadas_prev_7d, 'llegada', 'llegadas')} los 7 días pasados`
            )
          ) : (
            'No se pudo leer'
          )
        }
        grafico={r && r.serie_llegadas.length ? <MiniBarras valores={r.serie_llegadas.map((x) => x.n)} resaltar={0} /> : null}
        href="/reservas?vista=proximas"
      />
      <Kpi
        etiqueta="Oportunidades B2B"
        valor={m?.oportunidades_abiertas ?? null}
        pie={
          m ? (
            valorAbierto > 0 ? (
              <>
                <span className="font-medium text-[#141613]">{dinero(valorAbierto)}</span> en juego
              </>
            ) : (
              <>abiertas · {plural(m.oportunidades_nuevas_30d, 'nueva', 'nuevas')} en 30 días</>
            )
          ) : (
            'No se pudo leer'
          )
        }
        grafico={
          <span className="inline-flex items-center gap-1 rounded-full bg-[#EEF8D6] px-2.5 py-1 text-[12px] font-semibold text-[#4A6B17]">
            Pipeline
            <ArrowRight className="h-3.5 w-3.5" aria-hidden />
          </span>
        }
        href="/pipeline"
      />
    </div>
  );
}

function Kpi({
  etiqueta,
  valor,
  delta,
  pie,
  grafico,
  href,
}: {
  etiqueta: string;
  valor: number | null;
  delta?: ReactNode;
  pie: ReactNode;
  grafico?: ReactNode;
  href: string;
}) {
  return (
    <Link href={href} className={`group flex flex-col p-5 ${TARJETA_BLANCA} transition hover:border-black/[0.08] ${FOCO}`}>
      <span className="flex items-center justify-between gap-2">
        <span className={ETIQUETA}>{etiqueta}</span>
        <ChevronRight className="h-4 w-4 text-[#A3A79C] transition group-hover:translate-x-0.5 group-hover:text-[#141613]" aria-hidden />
      </span>
      <span className="mt-4 flex items-baseline gap-2">
        <span className={NUMERO_GRANDE}>{valor === null ? '—' : numero.format(valor)}</span>
        {delta}
      </span>
      <span className="mt-4 flex items-end justify-between gap-3">
        <span className="min-w-0 text-[12px] leading-snug text-[#7C8176]">{pie}</span>
        {grafico ? <span className="shrink-0">{grafico}</span> : null}
      </span>
    </Link>
  );
}

/** Barritas de días; la resaltada (por defecto la última, hoy) en tinta. */
function MiniBarras({ valores, resaltar }: { valores: number[]; resaltar?: number }) {
  const max = Math.max(1, ...valores);
  const marcada = resaltar ?? valores.length - 1;
  return (
    <span className="flex h-[34px] items-end gap-[3px]" aria-hidden>
      {valores.map((n, i) => (
        <span key={i} className={`w-[6px] rounded-[2px] ${i === marcada ? 'bg-[#141613]' : 'bg-[#DADCD3]'}`} style={{ height: `${n ? Math.max(12, (n / max) * 100) : 6}%` }} />
      ))}
    </span>
  );
}

// ── Tarjeta verde: mensajes por día ──

const CANAL_COLOR_OSCURO: Record<string, string> = {
  whatsapp: '#C6F36B',
  instagram: '#8BC852',
  messenger: '#4E9A4C',
  sms: 'rgba(255,255,255,0.42)',
  correo: 'rgba(255,255,255,0.2)',
};

function MensajesPorDia({ m, className }: { m: ResumenMensajes | null; className: string }) {
  if (!m) {
    return (
      <section className={`flex flex-col p-6 ${TARJETA_OSCURA} ${className}`}>
        <h2 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-white/60">Mensajes recibidos · 30 días</h2>
        <FallaCarga oscuro que="los mensajes" />
      </section>
    );
  }
  const serie = m.serie_entrantes;
  const total = suma(serie.map((x) => x.n));
  const hoyN = serie.length ? serie[serie.length - 1].n : 0;
  const pct = deltaPorcentual(total, m.entrantes_prev_30);
  const canales = m.por_canal.filter((c) => c.entrantes > 0);
  const totalCanales = suma(canales.map((c) => c.entrantes));
  const max = Math.max(1, ...serie.map((x) => x.n));
  const ALTO = 170;

  return (
    <section className={`flex flex-col p-6 ${TARJETA_OSCURA} ${className}`}>
      <div className="flex items-start justify-between gap-4">
        <h2 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-white/60">Mensajes recibidos · 30 días</h2>
        <span className="rounded-full bg-white/10 px-2.5 py-1 text-[12px] font-medium text-[#C6F36B]">{numero.format(hoyN)} hoy</span>
      </div>
      <div className="mt-4 flex items-end gap-3">
        <p className="text-[56px] font-semibold leading-none tracking-[-0.045em] tabular-nums">{numero.format(total)}</p>
        {pct !== null ? (
          <span className={`mb-1.5 rounded-full px-2 py-0.5 text-[12px] font-semibold ${pct >= 0 ? 'bg-[#C6F36B]/15 text-[#C6F36B]' : 'bg-[#FB923C]/15 text-[#FDBA74]'}`}>
            {pctTexto(pct)} <span className="font-normal text-white/50">vs. 30 días antes</span>
          </span>
        ) : null}
      </div>
      <p className="mt-2 text-[14px] text-white/70">
        <span className="font-medium text-white">{numero.format(m.personas_30d)}</span> {m.personas_30d === 1 ? 'persona escribió' : 'personas escribieron'} ·{' '}
        <span className="font-medium text-white">{numero.format(m.personas_hoy)}</span> hoy
      </p>

      {totalCanales ? (
        <div className="mt-5">
          <div className="flex h-1.5 w-full gap-[3px] overflow-hidden" aria-hidden>
            {canales.map((c) => (
              <span key={c.canal} className="rounded-full" style={{ width: `${(c.entrantes / totalCanales) * 100}%`, background: CANAL_COLOR_OSCURO[c.canal] ?? 'rgba(255,255,255,0.3)' }} />
            ))}
          </div>
          <ul className="mt-2.5 flex flex-wrap gap-x-5 gap-y-1 text-[12.5px]" aria-label="Mensajes recibidos por canal, 30 días">
            {canales.map((c) => (
              <li key={c.canal} className="flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full" style={{ background: CANAL_COLOR_OSCURO[c.canal] ?? 'rgba(255,255,255,0.3)' }} aria-hidden />
                <span className="text-white/65">{etiquetaCanal(c.canal)}</span>
                <span className="font-semibold tabular-nums text-white">{numero.format(c.entrantes)}</span>
                <span className="tabular-nums text-white/40">{Math.round((c.entrantes / totalCanales) * 100)} %</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {serie.length ? (
        <figure className="mt-auto pt-6" aria-label={`Mensajes recibidos por día, últimos ${serie.length} días`}>
          <div className="flex items-end gap-1" style={{ height: ALTO + 22 }}>
            {serie.map((x, i) => {
              const hoy = i === serie.length - 1;
              return (
                <div key={x.dia} className="flex min-w-0 flex-1 flex-col items-center justify-end gap-1.5" title={`${diaCorto(`${x.dia}T12:00:00-06:00`)}: ${x.n}`}>
                  <span className={`text-[10.5px] tabular-nums ${hoy ? 'font-semibold text-[#C6F36B]' : 'text-white/45'}`}>{x.n || ''}</span>
                  <span
                    className={`w-full rounded-b-[2px] rounded-t-[5px] ${hoy ? 'bg-[#C6F36B]' : 'bg-white/[0.13]'}`}
                    style={{ height: x.n ? Math.max(6, Math.round((x.n / max) * ALTO)) : 3 }}
                  />
                </div>
              );
            })}
          </div>
          <div className="mt-2 flex gap-1" aria-hidden>
            {serie.map((x, i) => {
              const ultimo = i === serie.length - 1;
              const dia = Number(x.dia.slice(8, 10));
              // Una etiqueta cada tres días (y hoy) para que no se amontonen.
              const visible = ultimo || (serie.length - 1 - i) % 3 === 0;
              return (
                <span key={x.dia} className={`min-w-0 flex-1 text-center text-[10.5px] ${ultimo ? 'font-semibold text-[#C6F36B]' : 'text-white/45'}`}>
                  {visible ? (ultimo ? 'Hoy' : dia) : ''}
                </span>
              );
            })}
          </div>
        </figure>
      ) : null}
    </section>
  );
}

// ── Esperan respuesta ──

function EsperanEscritorio({ m, ahora, className }: { m: ResumenMensajes | null; ahora: Date; className: string }) {
  const resto = m ? Math.max(0, m.bandeja - m.esperan.length) : 0;
  return (
    <section className={`flex flex-col p-6 ${TARJETA_BLANCA} ${className}`}>
      <EncabezadoTarjeta
        etiqueta={
          <span className="flex items-center gap-2">
            Esperan respuesta
            {m?.bandeja ? <span className="rounded-full bg-[#FFF1E8] px-2 py-0.5 text-[11px] font-semibold tracking-normal text-[#C2410C]">{numero.format(m.bandeja)}</span> : null}
          </span>
        }
      >
        <Link href="/bandeja?filtro=sin_responder" className={ENLACE_TARJETA}>
          Bandeja <ArrowRight className="h-3.5 w-3.5" aria-hidden />
        </Link>
      </EncabezadoTarjeta>
      {!m ? (
        <FallaCarga que="la bandeja" />
      ) : !m.esperan.length ? (
        <div className="my-auto py-10 text-center">
          <span className="mx-auto mb-3 grid h-10 w-10 place-items-center rounded-xl bg-[#EEF8D6] text-[#4A6B17]">
            <CircleCheck className="h-5 w-5" aria-hidden />
          </span>
          <p className="text-[14px] font-medium text-[#141613]">Bandeja al día</p>
          <p className="mt-0.5 text-[13px] text-[#7C8176]">Nadie espera respuesta por ahora.</p>
        </div>
      ) : (
        <>
          <ul className="mt-3 divide-y divide-[#EEEFE8]">
            {m.esperan.map((c) => (
              <li key={c.contacto_id}>
                <Link href={`/bandeja/${c.contacto_id}`} className={`flex items-center gap-3 py-2.5 ${FILA_ESCRITORIO}`}>
                  <Avatar c={c} foto={c.foto_url} tam={36} />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline justify-between gap-3">
                      <span className="truncate text-[14px] font-medium text-[#141613]">{nombreConversacion(c)}</span>
                      <span className="shrink-0 text-[12px] text-[#A3A79C]">{fechaRelativa(c.ocurrio_at, ahora)}</span>
                    </span>
                    <span className="mt-0.5 flex min-w-0 items-center gap-1.5 text-[12px] text-[#7C8176]">
                      <span className="shrink-0 rounded-md bg-[#F1F2EC] px-1.5 py-px text-[11px] font-medium text-[#3D4238]">{etiquetaCanal(c.tipo)}</span>
                      <span className={`truncate ${c.contenido?.trim() ? '' : 'italic text-[#A3A79C]'}`}>{c.contenido?.trim() || 'Mensaje sin texto'}</span>
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          {resto ? <p className="mt-auto pt-3 text-[12px] text-[#A3A79C]">y {plural(resto, 'conversación más', 'conversaciones más')} en la bandeja</p> : null}
        </>
      )}
    </section>
  );
}

// ── Hoy en el lodge ──

function HoyEscritorio({ d, className }: { d: Datos; className: string }) {
  const r: ResumenReservas | null = d.reservas;
  const m = d.mensajes;
  const esperan = m?.bandeja ?? 0;
  const filas: { href: string; icono: ReactNode; texto: string; detalle: string; n: number | null; urgente?: boolean; destacado?: boolean }[] = [
    {
      href: '/reservas?vista=hoy',
      icono: <LogIn className="h-4 w-4" />,
      texto: 'Llegan hoy',
      detalle: r ? (r.llegan_hoy ? plural(r.personas_llegan, 'huésped', 'huéspedes') : 'Nadie llega hoy') : 'No se pudo leer',
      n: r?.llegan_hoy ?? null,
      destacado: !!r?.llegan_hoy,
    },
    {
      href: '/reservas?vista=hoy',
      icono: <LogOut className="h-4 w-4" />,
      texto: 'Se van hoy',
      detalle: r ? (r.se_van_hoy ? plural(r.personas_se_van, 'huésped', 'huéspedes') : 'Nadie se va hoy') : 'No se pudo leer',
      n: r?.se_van_hoy ?? null,
    },
    {
      href: '/reservas?vista=hoy',
      icono: <BedDouble className="h-4 w-4" />,
      texto: 'En casa esta noche',
      detalle: r ? (r.en_casa ? `${plural(r.personas_en_casa, 'huésped', 'huéspedes')} · ${plural(r.habitaciones_en_casa, 'habitación', 'habitaciones')}` : 'Sin huéspedes esta noche') : 'No se pudo leer',
      n: r?.en_casa ?? null,
    },
    {
      href: '/reservas?vista=proximas',
      icono: <CalendarDays className="h-4 w-4" />,
      texto: 'Llegan esta semana',
      detalle: r ? (r.llegadas_7d ? `${plural(r.personas_7d, 'huésped', 'huéspedes')} en 7 días` : 'Sin llegadas en 7 días') : 'No se pudo leer',
      n: r?.llegadas_7d ?? null,
    },
    {
      href: '/bandeja?filtro=sin_responder',
      icono: <Inbox className="h-4 w-4" />,
      texto: 'Esperan respuesta',
      detalle: esperan ? 'En la bandeja' : 'Nadie espera',
      n: m ? esperan : null,
      urgente: esperan > 0,
    },
  ];
  return (
    <section className={`flex flex-col p-6 ${TARJETA_BLANCA} ${className}`}>
      <EncabezadoTarjeta etiqueta="Hoy en el lodge">
        <Link href="/reservas?vista=hoy" className={ENLACE_TARJETA}>
          Reservas <ArrowRight className="h-3.5 w-3.5" aria-hidden />
        </Link>
      </EncabezadoTarjeta>
      <ul className="mt-3 divide-y divide-[#EEEFE8]">
        {filas.map((f) => (
          <li key={f.texto}>
            <Link href={f.href} className={`flex items-center gap-3 py-2.5 ${FILA_ESCRITORIO}`}>
              <span
                className={`grid h-9 w-9 shrink-0 place-items-center rounded-full ${f.urgente ? 'bg-[#FFF1E8] text-[#C2410C]' : f.destacado ? 'bg-[#C6F36B] text-[#141613]' : 'bg-[#F1F2EC] text-[#3D4238]'}`}
                aria-hidden
              >
                {f.icono}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[14px] font-medium text-[#141613]">{f.texto}</span>
                <span className="block truncate text-[12px] text-[#7C8176]">{f.detalle}</span>
              </span>
              <span className={`text-[20px] font-semibold tabular-nums tracking-[-0.02em] ${f.urgente ? 'text-[#C2410C]' : 'text-[#141613]'}`}>{f.n === null ? '—' : numero.format(f.n)}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

// ── Próximas llegadas (agenda) ──

function LlegadasEscritorio({ llegadas, hoy, className }: { llegadas: ReservaFila[] | null; hoy: string; className: string }) {
  const grupos: { clave: string; etiqueta: string; filas: ReservaFila[] }[] = [];
  for (const r of (llegadas ?? []).slice(0, 5)) {
    if (!r.check_in) continue;
    const k = claveDiaCR(r.check_in);
    let g = grupos.find((x) => x.clave === k);
    if (!g) {
      g = { clave: k, etiqueta: etiquetaDiaAgenda(r.check_in, hoy), filas: [] };
      grupos.push(g);
    }
    g.filas.push(r);
  }
  return (
    <section className={`flex flex-col p-6 ${TARJETA_BLANCA} ${className}`}>
      <EncabezadoTarjeta etiqueta="Próximas llegadas">
        <Link href="/reservas?vista=proximas" className={ENLACE_TARJETA}>
          Reservas <ArrowRight className="h-3.5 w-3.5" aria-hidden />
        </Link>
      </EncabezadoTarjeta>
      {!llegadas ? (
        <FallaCarga que="las llegadas" />
      ) : grupos.length === 0 ? (
        <p className="my-auto py-10 text-center text-[13px] text-[#7C8176]">No hay llegadas próximas.</p>
      ) : (
        <div className="mt-3 space-y-3">
          {grupos.map((g) => {
            const esHoy = g.clave === hoy;
            const pronto = diasEntre(hoy, g.clave) <= 1;
            return (
              <div key={g.clave}>
                <p className={`mb-0.5 text-[11px] font-semibold uppercase tracking-[0.12em] ${esHoy || pronto ? 'text-[#3A8A2E]' : 'text-[#A3A79C]'}`}>{g.etiqueta}</p>
                <ul className="divide-y divide-[#EEEFE8]">
                  {g.filas.map((r) => (
                    <li key={r.id}>
                      <Link href={`/reservas/${r.id}`} className={`grid grid-cols-[4.75rem_0.5rem_minmax(0,1fr)] items-center gap-3 py-2.5 ${FILA_ESCRITORIO}`}>
                        <span className="text-[13px] font-semibold tabular-nums text-[#141613]">{plural(noches(r), 'noche', 'noches')}</span>
                        <span className={`h-2 w-2 rounded-full ${esHoy ? 'bg-[#3A8A2E]' : 'bg-[#D5D7CE]'}`} aria-hidden />
                        <span className="min-w-0">
                          <span className="block truncate text-[14px] font-medium text-[#141613]">{nombreHuesped(r)}</span>
                          <span className="block truncate text-[12px] text-[#7C8176]">
                            {habitacionTexto(r)} · {personasTexto(r.adultos, r.ninos)}
                          </span>
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

// ── Tareas (tarjeta oscura tipo Brickline) ──

function estadoTarea(vence: string | null, ahora: Date, hoy: string): { texto: string; tono: string; punto: string } {
  if (!vence) return { texto: 'Sin fecha', tono: 'text-white/40', punto: 'bg-white/25' };
  const t = new Date(vence);
  const dif = diasEntre(hoy, claveDiaCR(t));
  if (t.getTime() < ahora.getTime()) {
    const texto = dif === 0 ? 'Venció hoy' : dif === -1 ? 'Venció ayer' : `${-dif} d atrasada`;
    return { texto, tono: 'text-[#FDBA74]', punto: 'bg-[#FB923C]' };
  }
  if (dif === 0) return { texto: `Hoy, ${horaCorta(vence)}`, tono: 'text-white', punto: 'bg-[#C6F36B]' };
  if (dif === 1) return { texto: 'Mañana', tono: 'text-white/70', punto: 'bg-white/35' };
  return { texto: diaCorto(vence), tono: 'text-white/55', punto: 'bg-white/25' };
}

function TareasEscritorio({ tareas, m, ahora, className }: { tareas: TareaInicio[] | null; m: ResumenMensajes | null; ahora: Date; className: string }) {
  const vencidas = m?.tareas_vencidas ?? 0;
  const paraHoy = m?.tareas_hoy ?? 0;
  const hoy = claveDiaCR(ahora);
  return (
    <section className={`flex flex-col rounded-[20px] bg-[#141613] p-6 text-white ${className}`}>
      <div className="flex min-h-6 items-center justify-between gap-3">
        <h2 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-white/55">Tareas</h2>
        {vencidas > 0 ? (
          <span className="rounded-full bg-[#C2410C]/25 px-2.5 py-1 text-[12px] font-medium text-[#FDBA74]">{plural(vencidas, 'vencida', 'vencidas')}</span>
        ) : (
          <span className="rounded-full bg-[#C6F36B]/15 px-2.5 py-1 text-[12px] font-medium text-[#C6F36B]">Al día</span>
        )}
      </div>
      {!tareas ? (
        <FallaCarga oscuro que="las tareas" />
      ) : !tareas.length ? (
        <div className="my-auto py-8 text-center">
          <p className="text-[14px] font-medium text-white/80">Nada vencido ni para hoy.</p>
          {m?.tareas_pendientes ? <p className="mt-1 text-[12.5px] text-white/45">{plural(m.tareas_pendientes, 'tarea pendiente', 'tareas pendientes')} más adelante</p> : null}
        </div>
      ) : (
        <ul className="mt-2">
          {tareas.map((t) => {
            const e = estadoTarea(t.vence_at, ahora, hoy);
            return (
              <li key={t.id} className="border-b border-white/10 last:border-0">
                <Link
                  href={t.contacto_id ? `/contactos/${t.contacto_id}` : '/tareas'}
                  className="-mx-2 flex items-start gap-3 rounded-xl px-2 py-3 transition hover:bg-white/[0.05] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C6F36B]/50"
                >
                  <span className={`mt-[7px] h-2 w-2 shrink-0 rounded-full ${e.punto}`} aria-hidden />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[14px] font-medium">{t.titulo}</span>
                    <span className="mt-0.5 flex items-baseline justify-between gap-3 text-[12px]">
                      <span className="min-w-0 truncate text-white/50">{t.contacto ? nombreCompleto(t.contacto) : t.notas || 'Sin contacto'}</span>
                      <span className={`shrink-0 font-medium ${e.tono}`}>{e.texto}</span>
                    </span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      <div className="mt-auto flex items-center justify-between gap-3 pt-4 text-[12px]">
        <span className="text-white/55">{numero.format(paraHoy)} para hoy</span>
        <Link
          href="/tareas"
          className="inline-flex items-center gap-1 rounded-full font-medium text-[#C6F36B] transition hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C6F36B]/50"
        >
          Ver tareas <ArrowRight className="h-3.5 w-3.5" aria-hidden />
        </Link>
      </div>
    </section>
  );
}

// ── Últimos contactos ──

function ContactosEscritorio({ contactos, ahora, className }: { contactos: Datos['contactos']; ahora: Date; className: string }) {
  const columnas = 'grid grid-cols-[minmax(0,1fr)_7.5rem_10rem_6.5rem] items-center gap-3';
  return (
    <section className={`flex flex-col p-6 ${TARJETA_BLANCA} ${className}`}>
      <EncabezadoTarjeta etiqueta="Últimos contactos">
        <Link href="/contactos" className={ENLACE_TARJETA}>
          Ver todos <ArrowRight className="h-3.5 w-3.5" aria-hidden />
        </Link>
      </EncabezadoTarjeta>
      {!contactos ? (
        <FallaCarga que="los contactos" />
      ) : contactos.length === 0 ? (
        <p className="my-auto py-10 text-center text-[13px] text-[#7C8176]">Todavía no hay contactos.</p>
      ) : (
        <>
          <div className={`${columnas} mt-4 border-b border-[#EEEFE8] pb-2 text-[11px] font-medium text-[#A3A79C]`} aria-hidden>
            <span>Contacto</span>
            <span>Tipo</span>
            <span>Origen</span>
            <span className="text-right">Entró</span>
          </div>
          <ul className="divide-y divide-[#EEEFE8]">
            {contactos.map((c) => {
              const tieneNombre = Boolean((c.nombre ?? '').trim() || (c.apellidos ?? '').trim());
              const sub = tieneNombre ? formatoTelefono(c.telefono) || c.email : c.empresa && (c.telefono || c.email) ? formatoTelefono(c.telefono) || c.email : null;
              return (
                <li key={c.id}>
                  <Link href={`/contactos/${c.id}`} className={`${columnas} py-2.5 ${FILA_ESCRITORIO}`}>
                    <span className="flex min-w-0 items-center gap-3">
                      <Avatar c={c} foto={c.foto_url} tam={36} />
                      <span className="min-w-0">
                        <span className="block truncate text-[14px] font-medium text-[#141613]">{nombreCompleto(c)}</span>
                        {sub ? <span className="block truncate text-[12px] text-[#7C8176]">{sub}</span> : null}
                      </span>
                    </span>
                    <span className="min-w-0">
                      <ChipTipo tipo={c.tipo} />
                    </span>
                    <span className="truncate text-[13px] text-[#3D4238]">{origenLabel(c.origen)}</span>
                    <span className="text-right text-[12px] text-[#7C8176]">{fechaRelativa(c.created_at, ahora)}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </section>
  );
}

// ── El asistente IA ──

function AsistenteEscritorio({ m, ahora, className }: { m: ResumenMensajes | null; ahora: Date; className: string }) {
  const { conteos } = usePanel();
  if (!m) {
    return (
      <section className={`flex flex-col p-6 ${TARJETA_BLANCA} ${className}`}>
        <EncabezadoTarjeta etiqueta="El asistente IA" />
        <FallaCarga que="el asistente" />
      </section>
    );
  }
  const serie: PuntoDia[] = m.bot_serie;
  const v = ventanas(serie);
  const pct = deltaPorcentual(v.actuales, v.previos);
  const ultimos = serie.slice(-7);
  const max = Math.max(1, ...ultimos.map((x) => x.n));
  const filas: { href: string; icono: ReactNode; texto: string; valor: string; alerta?: boolean }[] = [
    {
      href: '/revision',
      icono: <ShieldAlert className="h-4 w-4" />,
      texto: 'Escalamientos a ventas · 7 días',
      valor: numero.format(m.escalamientos_7d),
      alerta: m.escalamientos_7d > 0,
    },
    {
      href: '/revision',
      icono: <MessagesSquare className="h-4 w-4" />,
      texto: 'Conversaciones por revisar',
      valor: conteos.listo ? numero.format(conteos.revision) : '—',
    },
    {
      href: '/bot',
      icono: <Clock3 className="h-4 w-4" />,
      texto: 'Última respuesta',
      valor: m.bot_ultima_at ? fechaRelativa(m.bot_ultima_at, ahora) : 'Nunca',
    },
  ];
  return (
    <section className={`flex flex-col p-6 ${TARJETA_BLANCA} ${className}`}>
      <EncabezadoTarjeta etiqueta="El asistente IA">
        <Link href="/bot" className={ENLACE_TARJETA}>
          Agentes <ArrowRight className="h-3.5 w-3.5" aria-hidden />
        </Link>
      </EncabezadoTarjeta>
      <div className="mt-4 flex items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="flex items-baseline gap-2">
            <span className="text-[44px] font-semibold leading-none tracking-[-0.04em] tabular-nums text-[#141613]">{numero.format(v.actuales)}</span>
            {pct !== null ? <Delta valor={pct} /> : null}
          </p>
          <p className="mt-2 text-[13px] text-[#7C8176]">
            respuestas en 7 días · <span className="font-medium text-[#141613]">{plural(m.bot_conversaciones_7d, 'conversación', 'conversaciones')}</span>
          </p>
        </div>
        <span className="flex h-[52px] shrink-0 items-end gap-[5px]" aria-hidden>
          {ultimos.map((x, i) => (
            <span
              key={x.dia}
              title={`${x.dia}: ${x.n}`}
              className={`w-[9px] rounded-b-[2px] rounded-t-[4px] ${i === ultimos.length - 1 ? 'bg-[#C6F36B]' : 'bg-[#E3E5DC]'}`}
              style={{ height: `${x.n ? Math.max(14, (x.n / max) * 100) : 8}%` }}
            />
          ))}
        </span>
      </div>
      <ul className="mt-5 divide-y divide-[#EEEFE8]">
        {filas.map((f) => (
          <li key={f.texto}>
            <Link href={f.href} className={`flex items-center gap-3 py-2.5 ${FILA_ESCRITORIO}`}>
              <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-full ${f.alerta ? 'bg-[#FFF1E8] text-[#C2410C]' : 'bg-[#F1F2EC] text-[#3D4238]'}`} aria-hidden>
                {f.icono}
              </span>
              <span className="min-w-0 flex-1 truncate text-[13.5px] text-[#3D4238]">{f.texto}</span>
              <span className={`shrink-0 text-[14px] font-semibold tabular-nums ${f.alerta ? 'text-[#C2410C]' : 'text-[#141613]'}`}>{f.valor}</span>
            </Link>
          </li>
        ))}
      </ul>
      <p className="mt-auto pt-3 text-[11.5px] text-[#A3A79C]">
        Cuenta las respuestas que el asistente envió por WhatsApp, Instagram, Messenger y SMS.
      </p>
    </section>
  );
}
