'use client';

import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import { ArrowUpRight, BedDouble, Bot, ChevronRight, Loader2, MessageCircle, Pause, Play, Plus, Tag, VolumeX } from 'lucide-react';
import { CLASE_BOTON_PRIMARIO, CLASE_BOTON_SECUNDARIO, CLASE_INPUT, Campo, Hoja, api, dinero, fechaCorta, fechaHora, fechaRelativa, horaCorta, mensajeError, nombreCompleto } from '@/components/panel/comun';
import { BOTON_CLARO, ChipEstado, ETIQUETA, LG_BOTON_CLARO, TARJETA, TONO, type Tono } from '@/components/panel/disenio';
import { CANALES, type Contacto, type Tarea } from '@/lib/crm/tipos';
import { ETIQUETA_BOT_DESACTIVADO } from '@/lib/contactos/cambios';
import type { DatosFicha, OportunidadFicha, PipelineFicha, ReservaFicha } from '@/lib/contactos/ficha';
import { estadoOrbe, noches, textoEstadia } from '@/lib/reservas/estadia';
import { BotonTarjeta, ChipEtiqueta, IconoInstagram, Tarjeta, diaCR, useAhora } from '../piezas';

const ms = (iso: string | null | undefined) => (iso ? Date.parse(iso) : NaN);

// ── Reservas ─────────────────────────────────────────────────────

function rango(r: ReservaFicha): string {
  if (!r.check_in) return 'Sin fechas';
  const f = (iso: string) =>
    new Intl.DateTimeFormat('es-CR', { timeZone: 'America/Costa_Rica', weekday: 'short', day: 'numeric', month: 'short' }).format(new Date(iso)).replace(/\./g, '');
  return r.check_out ? `${f(r.check_in)} → ${f(r.check_out)}` : f(r.check_in);
}

function personas(r: ReservaFicha): string {
  const a = r.adultos ?? 0;
  const n = r.ninos ?? 0;
  const partes = [a ? `${a} ${a === 1 ? 'adulto' : 'adultos'}` : '', n ? `${n} ${n === 1 ? 'niño' : 'niños'}` : ''].filter(Boolean);
  return partes.join(' y ');
}

function detalleReserva(r: ReservaFicha): string {
  const n = noches(r);
  return [r.tipo_habitacion, n ? `${n} ${n === 1 ? 'noche' : 'noches'}` : '', personas(r), r.monto_total !== null ? dinero(r.monto_total, r.moneda ?? 'USD') : ''].filter(Boolean).join(' · ');
}

/**
 * Escritorio: la próxima estadía (o la que está en curso) en grande, como el "next showing"
 * de Brickline, y las demás debajo. Teléfono: una lista dentro de la tarjeta.
 */
export function TarjetaReservas({ reservas, className = '' }: { reservas: ReservaFicha[]; className?: string }) {
  const hoy = diaCR();
  const vigentes = reservas
    .filter((r) => r.estado !== 'Cancel' && r.check_out && diaCR(r.check_out) >= hoy)
    .sort((a, b) => ms(a.check_in) - ms(b.check_in));
  const destacada = vigentes[0] ?? null;
  const otras = reservas.filter((r) => r !== destacada);
  const estado = destacada ? textoEstadia(destacada, hoy) : '';

  return (
    <div className={className}>
      <section aria-labelledby="ficha-estadia" className={`hidden border px-5 pb-5 pt-5 lg:block ${TARJETA}`}>
        <div className="flex items-center justify-between gap-3">
          <h2 id="ficha-estadia" className={ETIQUETA}>
            {destacada ? 'Próxima estadía' : 'Reservas'}
          </h2>
          {destacada ? <span className="rounded-full bg-[#C6F36B] px-2.5 py-1 text-[12px] font-semibold text-[#141613]">{estado}</span> : null}
        </div>
        {destacada ? (
          <>
            <p className="mt-4 text-[30px] font-semibold leading-[1.05] tracking-[-0.035em] text-[#141613] first-letter:uppercase">{rango(destacada)}</p>
            <p className="mt-2 text-[14px] text-[#3D4238]">{detalleReserva(destacada) || 'Sin detalle de Orbe'}</p>
            <Link href={`/reservas/${destacada.id}`} className={`${BOTON_CLARO} mt-5`}>
              <BedDouble className="h-4 w-4" aria-hidden />
              Ver la reserva {destacada.id_reserva_principal}
            </Link>
          </>
        ) : (
          <>
            <p className="mt-4 text-[24px] font-semibold leading-tight tracking-[-0.03em] text-[#A3A79C]">{reservas.length ? 'Sin estadías por venir' : 'Sin reservas'}</p>
            <p className="mt-2 text-[13.5px] text-[#7C8176]">{reservas.length ? 'Sus estadías anteriores están abajo.' : 'Las reservas de Orbe con su correo o teléfono aparecen acá solas.'}</p>
          </>
        )}
        {otras.length ? (
          <ul className="mt-5 divide-y divide-[#E6E7E0] border-t border-[#E6E7E0]">
            {otras.slice(0, 4).map((r) => (
              <FilaReserva key={r.id} r={r} hoy={hoy} />
            ))}
          </ul>
        ) : null}
      </section>

      <div className="lg:hidden">
        <Tarjeta titulo="Reservas" id="ficha-reservas-movil">
          {reservas.length ? (
            <ul className="divide-y divide-[#E9ECE3] px-[17px] pb-1.5">
              {reservas.map((r) => (
                <FilaReserva key={r.id} r={r} hoy={hoy} />
              ))}
            </ul>
          ) : (
            <p className="px-[17px] pb-4 text-[12.5px] text-[#6F7568]">Sin reservas de Orbe con su correo o teléfono.</p>
          )}
        </Tarjeta>
      </div>
    </div>
  );
}

function FilaReserva({ r, hoy }: { r: ReservaFicha; hoy: string }) {
  const e = estadoOrbe(r.estado);
  return (
    <li>
      <Link href={`/reservas/${r.id}`} className="group flex items-center justify-between gap-3 py-2.5 max-lg:min-h-[56px]">
        <span className="min-w-0">
          <span className={`block truncate text-[13.5px] font-medium first-letter:uppercase ${r.estado === 'Cancel' ? 'text-[#A3A79C] line-through' : 'text-[#141613]'}`}>{rango(r)}</span>
          <span className="block truncate text-[12px] text-[#7C8176]">
            {r.id_reserva_principal} · {textoEstadia(r, hoy)}
          </span>
        </span>
        <span className="flex shrink-0 items-center gap-1.5">
          <ChipEstado tono={e.tono as Tono} className="!h-[22px] !px-2 !text-[11px]">
            {e.label}
          </ChipEstado>
          <ChevronRight className="h-4 w-4 text-[#A3A79C] transition group-hover:translate-x-0.5" aria-hidden />
        </span>
      </Link>
    </li>
  );
}

// ── Oportunidades ────────────────────────────────────────────────

const TONO_ESTADO: Record<OportunidadFicha['estado'], Tono> = { abierta: 'cielo', ganada: 'lima', perdida: 'rojo', abandonada: 'gris' };
const ESTADO_LABEL: Record<OportunidadFicha['estado'], string> = { abierta: 'Abierta', ganada: 'Ganada', perdida: 'Perdida', abandonada: 'Abandonada' };

export function TarjetaOportunidades({
  contacto,
  oportunidades,
  pipelines,
  onCreada,
  className = '',
}: {
  contacto: Contacto;
  oportunidades: OportunidadFicha[];
  pipelines: PipelineFicha[];
  onCreada: (texto: string) => void;
  className?: string;
}) {
  const [abierta, setAbierta] = useState(false);
  return (
    <Tarjeta
      titulo="Oportunidades"
      id="ficha-oportunidades"
      className={className}
      accion={
        pipelines.length ? (
          <BotonTarjeta icono={Plus} onClick={() => setAbierta(true)}>
            Nueva
          </BotonTarjeta>
        ) : null
      }
    >
      {oportunidades.length ? (
        <ul className="divide-y divide-[#E9ECE3] px-[17px] pb-2 lg:px-5">
          {oportunidades.map((o) => (
            <li key={o.id} className="flex items-start justify-between gap-3 py-3">
              <div className="min-w-0">
                <p className="truncate text-[14px] font-medium text-[#141613]">{o.nombre}</p>
                <p className="mt-0.5 flex min-w-0 flex-wrap items-center gap-x-1.5 text-[12px] text-[#7C8176]">
                  <span className="truncate">{o.pipeline?.nombre ?? 'Pipeline'}</span>
                  <span aria-hidden>·</span>
                  <span className="inline-flex items-center gap-1">
                    <span className="h-2 w-2 rounded-full ring-1 ring-black/10" style={{ background: o.etapa?.color ?? '#E6E7E0' }} aria-hidden />
                    {o.etapa?.nombre ?? 'Sin etapa'}
                  </span>
                  <span aria-hidden>·</span>
                  <span>desde {fechaRelativa(o.etapa_cambiada_at)}</span>
                </p>
              </div>
              <div className="shrink-0 text-right">
                {o.valor !== null ? <p className="text-[14px] font-semibold tabular-nums text-[#141613]">{dinero(o.valor, o.moneda)}</p> : null}
                <ChipEstado tono={TONO_ESTADO[o.estado]} className="mt-0.5 !h-[22px] !px-2 !text-[11px]">
                  {ESTADO_LABEL[o.estado]}
                </ChipEstado>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="px-[17px] pb-3 text-[13px] text-[#7C8176] lg:px-5">Sin oportunidades. Creá una para seguirla en el pipeline.</p>
      )}
      <div className="border-t border-[#E9ECE3] px-[17px] py-2 lg:border-[#E6E7E0] lg:px-5">
        <Link href="/pipeline" className="inline-flex min-h-10 items-center gap-1 text-[12.5px] font-medium text-[#4A6B17] hover:underline">
          Ver el pipeline <ArrowUpRight className="h-3.5 w-3.5" aria-hidden />
        </Link>
      </div>
      <HojaNuevaOportunidad abierta={abierta} onCerrar={() => setAbierta(false)} contacto={contacto} pipelines={pipelines} onCreada={onCreada} />
    </Tarjeta>
  );
}

const MONEDAS = ['USD', 'CRC', 'CAD', 'EUR'];

/** Crea la oportunidad con la ruta del pipeline (paquete 3): misma posición, estado e historial que el tablero. */
function HojaNuevaOportunidad({
  abierta,
  onCerrar,
  contacto,
  pipelines,
  onCreada,
}: {
  abierta: boolean;
  onCerrar: () => void;
  contacto: Contacto;
  pipelines: PipelineFicha[];
  onCreada: (texto: string) => void;
}) {
  const [pipelineId, setPipelineId] = useState(pipelines[0]?.id ?? '');
  const pipeline = pipelines.find((p) => p.id === pipelineId) ?? pipelines[0];
  const etapasAbiertas = (pipeline?.etapas ?? []).filter((e) => e.tipo === 'abierta');
  const [etapaId, setEtapaId] = useState(etapasAbiertas[0]?.id ?? '');
  const [nombre, setNombre] = useState(contacto.empresa || nombreCompleto(contacto));
  const [valor, setValor] = useState('');
  const [moneda, setMoneda] = useState('USD');
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function guardar(e: FormEvent) {
    e.preventDefault();
    if (guardando) return;
    if (!nombre.trim()) {
      setError('Escribí un nombre para la oportunidad.');
      return;
    }
    setGuardando(true);
    setError(null);
    try {
      await api('/api/pipeline/oportunidades', {
        method: 'POST',
        body: { contacto_id: contacto.id, nombre: nombre.trim(), etapa_id: etapaId, valor: valor.trim() || null, moneda },
      });
      const etapa = pipeline?.etapas.find((x) => x.id === etapaId)?.nombre;
      onCerrar();
      setValor('');
      onCreada(`Oportunidad creada${etapa ? ` en «${etapa}»` : ''}.`);
    } catch (err) {
      setError(mensajeError(err, 'No se pudo crear la oportunidad.'));
    } finally {
      setGuardando(false);
    }
  }

  return (
    <Hoja
      abierta={abierta}
      onCerrar={() => !guardando && onCerrar()}
      titulo="Nueva oportunidad"
      descripcion={`Para ${nombreCompleto(contacto)}. Queda arriba de la etapa en el pipeline.`}
      mostrarDescripcion
      pie={
        <div className="space-y-2">
          {error ? (
            <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-[12.5px] text-red-700">
              {error}
            </p>
          ) : null}
          <div className="flex gap-2">
            <button type="button" onClick={onCerrar} disabled={guardando} className={`${CLASE_BOTON_SECUNDARIO} max-lg:hidden`}>
              Cancelar
            </button>
            <button type="submit" form="nueva-oportunidad" disabled={guardando || !etapaId} className={`${CLASE_BOTON_PRIMARIO} flex-1`}>
              {guardando ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
              Crear oportunidad
            </button>
          </div>
        </div>
      }
    >
      <form id="nueva-oportunidad" onSubmit={guardar} className="space-y-4 lg:space-y-3">
        <Campo label="Nombre">
          <input className={CLASE_INPUT} value={nombre} onChange={(e) => setNombre(e.target.value)} autoComplete="off" />
        </Campo>
        {pipelines.length > 1 ? (
          <Campo label="Pipeline">
            <select
              className={CLASE_INPUT}
              value={pipelineId}
              onChange={(e) => {
                setPipelineId(e.target.value);
                const p = pipelines.find((x) => x.id === e.target.value);
                setEtapaId(p?.etapas.find((x) => x.tipo === 'abierta')?.id ?? p?.etapas[0]?.id ?? '');
              }}
            >
              {pipelines.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nombre}
                </option>
              ))}
            </select>
          </Campo>
        ) : null}
        <Campo label="Etapa" ayuda={pipelines.length === 1 ? `Pipeline «${pipelines[0].nombre}».` : undefined}>
          <select className={CLASE_INPUT} value={etapaId} onChange={(e) => setEtapaId(e.target.value)}>
            {(pipeline?.etapas ?? []).map((e) => (
              <option key={e.id} value={e.id}>
                {e.nombre}
                {e.tipo === 'ganada' ? ' (ganada)' : e.tipo === 'perdida' ? ' (perdida)' : ''}
              </option>
            ))}
          </select>
        </Campo>
        <div className="grid grid-cols-[minmax(0,1fr)_7rem] gap-3">
          <Campo label="Valor (opcional)">
            <input className={CLASE_INPUT} inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value.replace(/[^\d.,]/g, ''))} placeholder="0" autoComplete="off" />
          </Campo>
          <Campo label="Moneda">
            <select className={CLASE_INPUT} value={moneda} onChange={(e) => setMoneda(e.target.value)}>
              {MONEDAS.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </Campo>
        </div>
      </form>
    </Hoja>
  );
}

// ── Tareas (tarjeta oscura en escritorio, como Brickline) ─────────

const CAMPO_OSCURO =
  'lg:border-white/10 lg:bg-white/[0.06] lg:text-white lg:placeholder:text-white/40 lg:[color-scheme:dark] lg:focus:border-[#C6F36B]/60 lg:focus:ring-[#C6F36B]/20';

function cuandoVence(iso: string): string {
  const k = diaCR(iso);
  const hoy = diaCR();
  if (k === hoy) return `hoy, ${horaCorta(iso)}`;
  if (k === diaCR(new Date(Date.now() + 86_400_000))) return `mañana, ${horaCorta(iso)}`;
  if (k === diaCR(new Date(Date.now() - 86_400_000))) return `ayer, ${horaCorta(iso)}`;
  return fechaHora(iso);
}

export function TarjetaTareas({ contactoId, tareas, generado, onCambio, className = '' }: { contactoId: string; tareas: Tarea[]; generado: number; onCambio: (texto?: string) => void; className?: string }) {
  const [titulo, setTitulo] = useState('');
  const [fecha, setFecha] = useState('');
  const [hora, setHora] = useState('');
  const [creando, setCreando] = useState(false);
  const [ocupadas, setOcupadas] = useState<ReadonlySet<string>>(() => new Set());
  const [optimistas, setOptimistas] = useState<Record<string, boolean>>({});
  const [error, setError] = useState<string | null>(null);

  const conEstado = tareas.map((t) => (t.id in optimistas ? { ...t, hecha: optimistas[t.id] } : t));
  const pendientes = conEstado.filter((t) => !t.hecha).sort((a, b) => (ms(a.vence_at) || Infinity) - (ms(b.vence_at) || Infinity));
  const hechas = conEstado.filter((t) => t.hecha).sort((a, b) => (ms(b.hecha_at) || 0) - (ms(a.hecha_at) || 0));
  const ahora = useAhora(generado);

  async function alternar(t: Tarea) {
    const hecha = !t.hecha;
    setOcupadas((s) => new Set(s).add(t.id));
    setOptimistas((o) => ({ ...o, [t.id]: hecha }));
    setError(null);
    try {
      await api(`/api/contactos/${contactoId}/tareas/${t.id}`, { method: 'PATCH', body: { hecha } });
      onCambio(hecha ? 'Tarea hecha.' : 'Tarea reabierta.');
    } catch (e) {
      setOptimistas((o) => {
        const n = { ...o };
        delete n[t.id];
        return n;
      });
      setError(mensajeError(e, 'No se pudo actualizar la tarea.'));
    } finally {
      setOcupadas((s) => {
        const n = new Set(s);
        n.delete(t.id);
        return n;
      });
    }
  }

  async function agregar(e: FormEvent) {
    e.preventDefault();
    const tit = titulo.trim();
    if (!tit || creando) return;
    // Hora sin fecha = hoy. Fecha sin hora = 9:00 a. m. Siempre en hora de Costa Rica.
    const dia = fecha || (hora ? diaCR() : '');
    const vence_at = dia ? `${dia}T${hora || '09:00'}:00-06:00` : null;
    setCreando(true);
    setError(null);
    try {
      await api(`/api/contactos/${contactoId}/tareas`, { method: 'POST', body: { titulo: tit, vence_at } });
      setTitulo('');
      setFecha('');
      setHora('');
      onCambio('Tarea creada.');
    } catch (err) {
      setError(mensajeError(err, 'No se pudo crear la tarea.'));
    } finally {
      setCreando(false);
    }
  }

  function fila(t: Tarea) {
    const vencida = !t.hecha && !!t.vence_at && ms(t.vence_at) < ahora;
    return (
      <li key={t.id} className="flex items-start gap-1 lg:border-t lg:border-white/10 lg:py-1 lg:first:border-t-0">
        <label className="grid h-11 w-11 shrink-0 cursor-pointer place-items-center rounded-lg transition hover:bg-[#F4F5EF] lg:h-10 lg:w-10 lg:hover:bg-white/[0.06]">
          <input
            type="checkbox"
            checked={t.hecha}
            disabled={ocupadas.has(t.id)}
            onChange={() => alternar(t)}
            aria-label={t.hecha ? `Marcar «${t.titulo}» como pendiente` : `Marcar «${t.titulo}» como hecha`}
            className="h-[18px] w-[18px] cursor-pointer accent-[#141613] lg:accent-[#C6F36B]"
          />
        </label>
        <div className="min-w-0 flex-1 py-2.5 lg:py-2">
          <p className={`break-words text-[13.5px] leading-snug lg:text-sm ${t.hecha ? 'text-[#A3A79C] line-through lg:text-white/40' : 'text-[#141613] lg:text-white'}`}>{t.titulo}</p>
          {t.hecha && t.hecha_at ? (
            <p className="mt-0.5 text-[11px] text-[#A3A79C] lg:text-[12px] lg:text-white/40">Hecha {fechaRelativa(t.hecha_at)}</p>
          ) : t.vence_at ? (
            <p className={`mt-0.5 text-[11px] lg:text-[12px] ${vencida ? 'font-medium text-[#C2410C] lg:text-[#FF9B73]' : 'text-[#7C8176] lg:text-white/55'}`}>
              {vencida ? 'Venció' : 'Vence'} {cuandoVence(t.vence_at)}
            </p>
          ) : null}
          {t.notas && t.notas !== t.titulo ? <p className="mt-0.5 whitespace-pre-wrap break-words text-[12px] text-[#7C8176] lg:text-white/55">{t.notas}</p> : null}
        </div>
      </li>
    );
  }

  return (
    <Tarjeta
      oscura
      id="ficha-tareas"
      className={className}
      titulo={
        <>
          Tareas
          {pendientes.length ? (
            <span className="ml-1.5 text-[12px] font-normal tracking-normal text-[#6F7568] lg:hidden">
              {pendientes.length} {pendientes.length === 1 ? 'pendiente' : 'pendientes'}
            </span>
          ) : null}
        </>
      }
      accion={
        <span className="hidden pr-2 text-[15px] font-semibold tabular-nums text-[#C6F36B] lg:inline">
          {pendientes.length ? `${pendientes.length} ${pendientes.length === 1 ? 'pendiente' : 'pendientes'}` : 'Al día'}
        </span>
      }
    >
      <div className="px-1.5 pb-2 lg:px-3 lg:pb-4">
        {conEstado.length ? (
          <ul>
            {pendientes.map(fila)}
            {hechas.slice(0, 5).map(fila)}
          </ul>
        ) : (
          <p className="px-[11px] pb-2 text-[12.5px] text-[#6F7568] lg:px-2 lg:py-1 lg:text-[13px] lg:text-white/50">Sin tareas.</p>
        )}
        {error ? (
          <p role="alert" className="mx-1.5 mt-1 rounded-lg bg-red-50 px-3 py-2 text-[12px] text-red-700">
            {error}
          </p>
        ) : null}
        <form onSubmit={agregar} className="mt-1 space-y-2 border-t border-[#E9ECE3] pb-2 pt-3 max-lg:mx-[11px] lg:mt-2 lg:border-white/10 lg:px-2 lg:pb-1">
          <div className="flex gap-2">
            <input
              value={titulo}
              onChange={(e) => setTitulo(e.target.value)}
              placeholder="Nueva tarea"
              aria-label="Nueva tarea"
              enterKeyHint="done"
              autoComplete="off"
              className={`${CLASE_INPUT} lg:h-10 lg:rounded-full lg:px-4 ${CAMPO_OSCURO}`}
            />
            <button
              type="submit"
              disabled={!titulo.trim() || creando}
              aria-label="Agregar tarea"
              className={`${CLASE_BOTON_PRIMARIO} shrink-0 px-3 lg:bg-[#C6F36B] lg:px-4 lg:font-semibold lg:text-[#141613] lg:hover:bg-[#B9E85C]`}
            >
              {creando ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Plus className="h-4 w-4" aria-hidden />}
              <span className="hidden sm:inline">Agregar</span>
            </button>
          </div>
          {titulo.trim() ? (
            <div>
              <p className="mb-1 text-[11px] text-[#7C8176] lg:text-white/55">Para cuándo (opcional)</p>
              <div className="flex gap-2">
                <input type="date" value={fecha} min={diaCR()} onChange={(e) => setFecha(e.target.value)} aria-label="Fecha de la tarea" className={`${CLASE_INPUT} min-w-0 flex-1 ${CAMPO_OSCURO}`} />
                <input type="time" value={hora} onChange={(e) => setHora(e.target.value)} aria-label="Hora de la tarea" className={`${CLASE_INPUT} w-32 shrink-0 ${CAMPO_OSCURO}`} />
              </div>
            </div>
          ) : null}
        </form>
      </div>
    </Tarjeta>
  );
}

// ── Etiquetas ────────────────────────────────────────────────────

export function TarjetaEtiquetas({
  contacto: c,
  sugeridas,
  onGuardado,
  className = '',
}: {
  contacto: Contacto;
  sugeridas: string[];
  onGuardado: (c: Contacto, texto: string) => void;
  className?: string;
}) {
  const [nueva, setNueva] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const actuales = c.etiquetas ?? [];
  const tiene = new Set(actuales.map((t) => t.toLowerCase()));
  const q = nueva.trim().toLowerCase();
  const opciones = sugeridas.filter((t) => !tiene.has(t.toLowerCase()) && (!q || t.toLowerCase().includes(q))).slice(0, 8);

  async function cambiar(accion: 'agregar' | 'quitar', etiqueta: string) {
    if (ocupado || !etiqueta.trim()) return;
    setOcupado(true);
    setError(null);
    try {
      const r = await api<{ contacto: Contacto }>(`/api/contactos/${c.id}`, { method: 'PATCH', body: { etiqueta, accion } });
      if (accion === 'agregar') setNueva('');
      onGuardado(r.contacto, accion === 'agregar' ? `Etiqueta «${etiqueta.trim()}» agregada.` : `Etiqueta «${etiqueta}» quitada.`);
    } catch (e) {
      setError(mensajeError(e, 'No se pudo cambiar la etiqueta.'));
    } finally {
      setOcupado(false);
    }
  }

  return (
    <Tarjeta titulo={`Etiquetas${actuales.length ? ` · ${actuales.length}` : ''}`} id="ficha-etiquetas" className={className}>
      <div className="space-y-3 px-[17px] pb-[17px] lg:px-5 lg:pb-5">
        {actuales.length ? (
          <ul className="flex flex-wrap gap-1.5">
            {actuales.map((t) => (
              <li key={t} className="min-w-0 max-w-full">
                <ChipEtiqueta onQuitar={ocupado ? undefined : () => cambiar('quitar', t)} className={t.toLowerCase() === ETIQUETA_BOT_DESACTIVADO ? '!bg-[#FCEAE2] !text-[#B03A0B]' : ''}>
                  {t}
                </ChipEtiqueta>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-[13px] text-[#7C8176]">Sin etiquetas.</p>
        )}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void cambiar('agregar', nueva);
          }}
          className="flex gap-2"
        >
          <label className="relative min-w-0 flex-1">
            <Tag className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#A3A79C]" aria-hidden />
            <input value={nueva} onChange={(e) => setNueva(e.target.value)} placeholder="Agregar etiqueta" aria-label="Etiqueta nueva" autoComplete="off" className={`${CLASE_INPUT} pl-8 lg:h-9 lg:rounded-full`} />
          </label>
          <button type="submit" disabled={!nueva.trim() || ocupado} className={`${CLASE_BOTON_SECUNDARIO} ${LG_BOTON_CLARO} shrink-0 lg:h-9`}>
            {ocupado ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Plus className="h-4 w-4" aria-hidden />}
            Agregar
          </button>
        </form>
        {opciones.length ? (
          <div>
            <p className="mb-1.5 text-[11px] text-[#A3A79C]">{q ? 'Coinciden' : 'Las más usadas'}</p>
            <div className="flex flex-wrap gap-1.5">
              {opciones.map((t) => (
                <button
                  key={t}
                  type="button"
                  disabled={ocupado}
                  onClick={() => cambiar('agregar', t)}
                  className="inline-flex h-7 max-w-full items-center gap-1 truncate rounded-full border border-dashed border-[#D2D4CC] px-2.5 text-[12px] text-[#3D4238] transition hover:border-[#141613]/30 hover:bg-[#F6F7F2] max-lg:h-9"
                >
                  <Plus className="h-3 w-3 shrink-0 text-[#A3A79C]" aria-hidden />
                  <span className="truncate">{t}</span>
                </button>
              ))}
            </div>
          </div>
        ) : null}
        {error ? (
          <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-[12.5px] text-red-700">
            {error}
          </p>
        ) : null}
      </div>
    </Tarjeta>
  );
}

// ── Asistente IA y canales ───────────────────────────────────────

const ICONO_CANAL = { whatsapp: MessageCircle, instagram: IconoInstagram, messenger: MessageCircle, correo: MessageCircle, sms: MessageCircle } as const;

export function TarjetaAsistente({
  contacto: c,
  canales,
  generado,
  onGuardado,
  className = '',
}: {
  contacto: Contacto;
  canales: DatosFicha['canales'];
  generado: number;
  onGuardado: (c: Contacto, texto: string) => void;
  className?: string;
}) {
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const silenciado = (c.etiquetas ?? []).some((t) => t.toLowerCase() === ETIQUETA_BOT_DESACTIVADO);
  const ahora = useAhora(generado);
  const pausado = !!c.bot_pausado_hasta && ms(c.bot_pausado_hasta) > ahora;

  async function accion(bot: 'pausar' | 'reanudar' | 'silenciar' | 'activar', texto: string) {
    if (ocupado) return;
    setOcupado(bot);
    setError(null);
    try {
      const r = await api<{ contacto: Contacto }>(`/api/contactos/${c.id}`, { method: 'PATCH', body: { bot } });
      onGuardado(r.contacto, texto);
    } catch (e) {
      setError(mensajeError(e, 'No se pudo cambiar el asistente.'));
    } finally {
      setOcupado(null);
    }
  }

  const estado = silenciado
    ? { tono: 'rojo' as Tono, titulo: 'Silenciado', texto: 'El asistente no le contesta a esta persona.' }
    : pausado
      ? { tono: 'ambar' as Tono, titulo: `Pausado hasta ${fechaRelativa(c.bot_pausado_hasta)}`, texto: c.bot_pausado_por ? `Lo pausó ${c.bot_pausado_por === 'bot' ? 'el asistente' : c.bot_pausado_por}. Vuelve a contestar solo.` : 'Vuelve a contestar solo.' }
      : { tono: 'lima' as Tono, titulo: 'Contesta', texto: 'Si escribe por un canal conectado, el asistente responde.' };

  return (
    <Tarjeta titulo="Asistente IA y canales" id="ficha-asistente" className={className}>
      <div className="px-[17px] pb-[17px] lg:px-5 lg:pb-5">
        <div className="flex items-start gap-3 rounded-2xl bg-[#F6F7F2] p-3.5">
          <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${TONO[estado.tono]}`}>
            <Bot className="h-5 w-5" aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[14px] font-semibold text-[#141613]">{estado.titulo}</p>
            <p className="mt-0.5 text-[12.5px] text-[#7C8176]">{estado.texto}</p>
            {!silenciado ? (
              <div className="mt-2.5 flex flex-wrap gap-2">
                {pausado ? (
                  <button type="button" onClick={() => accion('reanudar', 'El asistente vuelve a contestar.')} disabled={!!ocupado} className={`${CLASE_BOTON_SECUNDARIO} ${LG_BOTON_CLARO} lg:h-8 lg:text-[12.5px]`}>
                    {ocupado === 'reanudar' ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <Play className="h-3.5 w-3.5" aria-hidden />}
                    Reanudar
                  </button>
                ) : (
                  <button type="button" onClick={() => accion('pausar', 'Asistente en pausa por 12 h.')} disabled={!!ocupado} className={`${CLASE_BOTON_SECUNDARIO} ${LG_BOTON_CLARO} lg:h-8 lg:text-[12.5px]`}>
                    {ocupado === 'pausar' ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <Pause className="h-3.5 w-3.5" aria-hidden />}
                    Pausar 12 h
                  </button>
                )}
              </div>
            ) : null}
          </div>
        </div>
        <label className="mt-3 flex min-h-11 cursor-pointer items-center justify-between gap-3">
          <span className="flex min-w-0 items-center gap-2 text-[13px] text-[#3D4238]">
            <VolumeX className="h-4 w-4 shrink-0 text-[#7C8176]" aria-hidden />
            Silenciar el bot para esta persona
          </span>
          <Interruptor
            activo={silenciado}
            ocupado={ocupado === 'silenciar' || ocupado === 'activar'}
            etiqueta="Silenciar el bot para esta persona"
            onCambiar={() => (silenciado ? accion('activar', 'El asistente le vuelve a contestar.') : accion('silenciar', 'Asistente silenciado para esta persona.'))}
          />
        </label>
        {error ? (
          <p role="alert" className="mt-2 rounded-xl bg-red-50 px-3 py-2 text-[12.5px] text-red-700">
            {error}
          </p>
        ) : null}

        <div className="mt-3 border-t border-[#E9ECE3] pt-3 lg:border-[#E6E7E0]">
          <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#A3A79C]">Canales</p>
          {canales.length ? (
            <ul className="space-y-1.5">
              {canales.map((k) => {
                const I = ICONO_CANAL[k.canal] ?? MessageCircle;
                return (
                  <li key={k.id} className="flex items-center gap-2.5">
                    <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-[#EEF8D6] text-[#4A6B17]">
                      <I className="h-4 w-4" aria-hidden />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13px] font-medium text-[#141613]">
                        {CANALES[k.canal]}
                        {k.usuario ? ` · @${k.usuario.replace(/^@/, '')}` : k.nombre ? ` · ${k.nombre}` : ''}
                      </span>
                      <span className="block truncate text-[11.5px] text-[#7C8176]">
                        {k.ultimo_entrante_at ? `Escribió ${fechaRelativa(k.ultimo_entrante_at)}` : `Desde ${fechaCorta(k.created_at)}`}
                        {k.proveedor === 'ghl' ? ' · de GHL' : ''}
                      </span>
                    </span>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-[12.5px] text-[#7C8176]">Todavía no escribió por WhatsApp, Instagram ni Messenger desde que se conectó Zernio. Lo de antes está en el historial.</p>
          )}
          <Link href={`/bandeja/${c.id}`} className="mt-2.5 inline-flex min-h-10 items-center gap-1 text-[12.5px] font-medium text-[#4A6B17] hover:underline">
            Abrir la conversación <ArrowUpRight className="h-3.5 w-3.5" aria-hidden />
          </Link>
        </div>
      </div>
    </Tarjeta>
  );
}

function Interruptor({ activo, ocupado, etiqueta, onCambiar }: { activo: boolean; ocupado: boolean; etiqueta: string; onCambiar: () => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={activo}
      aria-label={etiqueta}
      onClick={onCambiar}
      disabled={ocupado}
      className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition disabled:opacity-60 ${activo ? 'bg-[#141613]' : 'bg-[#DADDD2]'}`}
    >
      <span className={`inline-block h-5 w-5 rounded-full bg-white shadow transition ${activo ? 'translate-x-6' : 'translate-x-1'}`}>
        {ocupado ? <Loader2 className="h-5 w-5 animate-spin p-0.5 text-[#7C8176]" aria-hidden /> : null}
      </span>
    </button>
  );
}
