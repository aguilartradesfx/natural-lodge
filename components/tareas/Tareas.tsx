'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import * as Menu from '@radix-ui/react-dropdown-menu';
import { CalendarClock, Check, ChevronDown, CircleCheck, MoreHorizontal, Pencil, Plus, Trash2, UserRound } from 'lucide-react';
import { AvisoFlotante, Vacio, api, fechaHora, fechaRelativa, horaCorta, iniciales, mensajeError, nombreCompleto, type DatosAviso } from '@/components/panel/comun';
import {
  BOTON_OSCURO,
  EncabezadoEscritorio,
  EncabezadoMovil,
  M_BOTON_ICONO,
  M_TARJETA,
  SEGMENTO_CONTENEDOR,
  SegmentoMovil,
  TARJETA,
  VacioMovil,
  pildoraMovil,
  segmento,
} from '@/components/panel/disenio';
import { usePanel } from '@/components/panel/Estructura';
import { inicialesPersona, nombresEquipo, personaDeCorreo } from '@/components/pipeline/equipo';
import { GRUPOS, agruparTareas, diaRelativo, filtrarPorResponsable, horaPasada, ordenarHechas, soloFecha } from '@/lib/tareas/agrupar';
import type { PersonaEquipo } from '@/lib/pipeline/tipos';
import type { TareaLista } from '@/lib/tareas/tipos';
import { HojaTarea } from './HojaTarea';

// Tareas de todo el equipo, portadas de EcoViva. Las pendientes se agrupan según cuándo
// vencen, en hora de Costa Rica (igual que el conteo del menú). Marcar una la saca de la
// lista al instante, con "Deshacer" por si fue un toque sin querer.
//
// Escritorio (lg): cada grupo es una tarjeta con filas tipo tabla (tarea, contacto,
// responsable, vencimiento); las vencidas en rojo. Teléfono: una columna, cada grupo una
// lista blanca con divisores, la casilla de 44 px a la izquierda y el menú a la derecha.

type Estado = 'pendientes' | 'hechas';

const numero = new Intl.NumberFormat('es-CR');

/** Columnas de las filas en escritorio: casilla, tarea, contacto, responsable, cuándo, menú. */
const COLUMNAS =
  'lg:grid-cols-[40px_minmax(0,1fr)_minmax(0,170px)_minmax(0,130px)_minmax(0,150px)_40px] xl:grid-cols-[40px_minmax(0,1fr)_minmax(0,230px)_minmax(0,170px)_minmax(0,190px)_40px]';

const CLASE_GRUPO = `lg:overflow-hidden lg:border ${TARJETA}`;

function EncabezadoGrupo({ titulo, cantidad, rojo = false, cuando }: { titulo: string; cantidad: number; rojo?: boolean; cuando: string }) {
  return (
    <div
      aria-hidden
      className={`hidden items-center gap-3 border-b px-3 py-3 text-[11px] font-semibold uppercase tracking-[0.12em] lg:grid ${COLUMNAS} ${
        rojo ? 'border-[#F6D9CB] bg-[#FDF4EF] text-[#C2410C]' : 'border-[#E6E7E0] text-[#7C8176]'
      }`}
    >
      <span className="col-span-2 pl-2">
        {titulo} <span className={`tabular-nums ${rojo ? 'text-[#C2410C]/60' : 'text-[#A3A79C]'}`}>{numero.format(cantidad)}</span>
      </span>
      <span>Contacto</span>
      <span>Responsable</span>
      <span>{cuando}</span>
      <span />
    </div>
  );
}

/** "Hoy, 4:00 p. m.", "Mañana", "Ayer, …" o "sáb 8 nov, 10:00 a. m."; sin hora si es solo fecha. */
function cuandoCorto(iso: string, ahora: Date): string {
  const rel = diaRelativo(iso, ahora);
  const sinHora = soloFecha(iso);
  if (rel) return sinHora ? rel : `${rel}, ${horaCorta(iso)}`;
  if (sinHora) {
    return new Intl.DateTimeFormat('es-CR', { timeZone: 'America/Costa_Rica', weekday: 'short', day: 'numeric', month: 'short' }).format(new Date(iso)).replace(/\./g, '');
  }
  return fechaHora(iso);
}

export function Tareas({
  tareas: inicial,
  hechasTotal,
  equipo,
  email,
  ahoraIso,
}: {
  tareas: TareaLista[];
  hechasTotal: number;
  equipo: PersonaEquipo[];
  email: string;
  ahoraIso: string;
}) {
  const { recargar } = usePanel();
  const [base, setBase] = useState(inicial);
  const [tareas, setTareas] = useState(inicial);
  if (base !== inicial) {
    setBase(inicial);
    setTareas(inicial);
  }

  const [estado, setEstado] = useState<Estado>('pendientes');
  const [responsable, setResponsable] = useState('');
  const [aviso, setAviso] = useState<DatosAviso | null>(null);
  const [hoja, setHoja] = useState<{ abierta: boolean; tarea: TareaLista | null; n: number }>({ abierta: false, tarea: null, n: 0 });
  const idAviso = useRef(0);
  const avisar = useCallback((texto: string, extra: Omit<DatosAviso, 'id' | 'texto'> = {}) => setAviso({ id: ++idAviso.current, texto, ...extra }), []);

  // Con la pestaña abierta todo el día, una tarea de "Hoy" pasa sola a "Vencidas".
  const [ahora, setAhora] = useState(() => new Date(ahoraIso));
  useEffect(() => {
    const id = window.setInterval(() => setAhora(new Date()), 60_000);
    return () => window.clearInterval(id);
  }, []);

  // El "Deshacer" de una pestaña no tiene sentido en la otra.
  function cambiarEstado(e: Estado) {
    setEstado(e);
    setAviso(null);
  }

  const nombres = useMemo(() => nombresEquipo(equipo), [equipo]);
  const yo = useMemo(() => personaDeCorreo(equipo, email), [equipo, email]);
  const porId = useMemo(() => new Map(equipo.map((p) => [p.id, p])), [equipo]);

  const filtradas = useMemo(() => filtrarPorResponsable(tareas, responsable), [tareas, responsable]);
  const grupos = useMemo(() => agruparTareas(filtradas, ahora), [filtradas, ahora]);
  const hechas = useMemo(() => ordenarHechas(filtradas), [filtradas]);
  const pendientes = grupos.vencidas.length + grupos.hoy.length + grupos.proximas.length + grupos.sin_fecha.length;

  const opcionesResponsable = [
    { id: '', label: 'Todo el equipo' },
    ...(yo ? [{ id: yo.id, label: 'Mías' }] : []),
    { id: 'sin', label: 'Sin asignar' },
    ...equipo.filter((p) => p.id !== yo?.id).map((p) => ({ id: p.id, label: nombres.get(p.id) ?? p.nombre })),
  ];

  async function guardarHecha(t: TareaLista, hecha: boolean) {
    const r = await api<{ tarea: TareaLista }>(`/api/tareas/${t.id}`, { method: 'PATCH', body: { hecha } });
    setTareas((xs) => xs.map((x) => (x.id === t.id ? r.tarea : x)));
    recargar();
  }

  async function alternar(t: TareaLista) {
    const hecha = !t.hecha;
    setTareas((xs) => xs.map((x) => (x.id === t.id ? { ...x, hecha, hecha_at: hecha ? new Date().toISOString() : null } : x)));
    try {
      await guardarHecha(t, hecha);
      avisar(hecha ? 'Tarea hecha.' : 'Tarea pendiente otra vez.', { accion: { label: 'Deshacer', onClick: () => void deshacer(t) } });
    } catch (e) {
      setTareas((xs) => xs.map((x) => (x.id === t.id ? t : x)));
      avisar(mensajeError(e, 'No se pudo guardar la tarea.'), { tono: 'error' });
    }
  }

  async function deshacer(t: TareaLista) {
    setAviso(null);
    setTareas((xs) => xs.map((x) => (x.id === t.id ? t : x)));
    try {
      await guardarHecha(t, t.hecha);
    } catch (e) {
      avisar(mensajeError(e, 'No se pudo deshacer.'), { tono: 'error' });
    }
  }

  async function borrar(t: TareaLista) {
    if (!window.confirm(`¿Borrar la tarea «${t.titulo}»?`)) return;
    setTareas((xs) => xs.filter((x) => x.id !== t.id));
    try {
      await api(`/api/tareas/${t.id}`, { method: 'DELETE' });
      avisar('Tarea borrada.');
      recargar();
    } catch (e) {
      setTareas((xs) => (xs.some((x) => x.id === t.id) ? xs : [...xs, t]));
      avisar(mensajeError(e, 'No se pudo borrar la tarea.'), { tono: 'error' });
    }
  }

  function guardada(t: TareaLista, nueva: boolean) {
    setHoja((h) => ({ ...h, abierta: false }));
    setTareas((xs) => (nueva ? [...xs, t] : xs.map((x) => (x.id === t.id ? t : x))));
    if (nueva && estado === 'hechas') setEstado('pendientes');
    avisar(nueva ? 'Tarea creada.' : 'Tarea guardada.');
    recargar();
  }

  const filaProps = (t: TareaLista, vencida = false) => ({
    t,
    vencida,
    ahora,
    responsable: t.responsable_id ? porId.get(t.responsable_id) : undefined,
    nombreResponsable: t.responsable_id ? nombres.get(t.responsable_id) : undefined,
    onAlternar: () => void alternar(t),
    onEditar: () => setHoja((h) => ({ abierta: true, tarea: t, n: h.n + 1 })),
    onBorrar: () => void borrar(t),
  });

  const nueva = () => setHoja((h) => ({ abierta: true, tarea: null, n: h.n + 1 }));

  const bajada =
    estado === 'pendientes' ? (
      <>
        {grupos.vencidas.length ? (
          <>
            <span className="font-semibold tabular-nums text-[#C2410C]">{numero.format(grupos.vencidas.length)}</span>{' '}
            <span className="text-[#C2410C]">{grupos.vencidas.length === 1 ? 'vencida' : 'vencidas'}</span>
            {' · '}
          </>
        ) : null}
        <span className="font-semibold tabular-nums text-[#141613]">{numero.format(grupos.hoy.length)}</span> para hoy
        {' · '}
        <span className="font-semibold tabular-nums text-[#141613]">{numero.format(pendientes)}</span> {pendientes === 1 ? 'pendiente' : 'pendientes'} en total
      </>
    ) : (
      <>
        <span className="font-semibold tabular-nums text-[#141613]">{numero.format(hechas.length)}</span> {hechas.length === 1 ? 'hecha' : 'hechas'}, la más reciente arriba
      </>
    );

  const bajadaMovil =
    estado === 'pendientes'
      ? pendientes === 0
        ? 'Nada pendiente'
        : [
            grupos.vencidas.length ? `${numero.format(grupos.vencidas.length)} ${grupos.vencidas.length === 1 ? 'vencida' : 'vencidas'}` : null,
            `${numero.format(grupos.hoy.length)} para hoy`,
            `${numero.format(pendientes)} ${pendientes === 1 ? 'pendiente' : 'pendientes'}`,
          ]
            .filter(Boolean)
            .join(' · ')
      : `${numero.format(hechas.length)} ${hechas.length === 1 ? 'hecha' : 'hechas'}`;

  const vacia = estado === 'pendientes' ? pendientes === 0 : hechas.length === 0;
  const textoVacio =
    estado === 'pendientes'
      ? responsable
        ? 'No hay tareas pendientes con este filtro.'
        : 'No hay tareas pendientes.'
      : responsable
        ? 'No hay tareas hechas con este filtro.'
        : 'Todavía no hay tareas hechas.';

  return (
    <div>
      <EncabezadoEscritorio
        titulo="Tareas"
        bajada={bajada}
        acciones={
          <>
            <label className="relative">
              <span className="sr-only">Responsable</span>
              <UserRound className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#7C8176]" aria-hidden />
              <select
                value={responsable}
                onChange={(e) => setResponsable(e.target.value)}
                className={`h-10 max-w-[230px] appearance-none truncate rounded-full bg-white pl-9 pr-9 text-[13px] font-medium ring-1 ring-inset focus:outline-none ${responsable ? 'text-[#141613] ring-[#141613]/30' : 'text-[#3D4238] ring-black/[0.08]'}`}
              >
                {opcionesResponsable.map((o) => (
                  <option key={o.id || 'todos'} value={o.id}>
                    {o.label}
                  </option>
                ))}
              </select>
              <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#7C8176]" aria-hidden />
            </label>
            <div role="group" aria-label="Estado de las tareas" className={SEGMENTO_CONTENEDOR}>
              {(['pendientes', 'hechas'] as const).map((e) => (
                <button key={e} type="button" aria-pressed={estado === e} onClick={() => cambiarEstado(e)} className={segmento(estado === e)}>
                  {e === 'pendientes' ? 'Pendientes' : 'Hechas'}
                </button>
              ))}
            </div>
            <button type="button" onClick={nueva} className={BOTON_OSCURO}>
              <Plus className="h-4 w-4" aria-hidden />
              Nueva tarea
            </button>
          </>
        }
      />

      <EncabezadoMovil
        titulo="Tareas"
        bajada={bajadaMovil}
        accion={
          <button type="button" onClick={nueva} className={M_BOTON_ICONO} aria-label="Nueva tarea">
            <Plus className="h-5 w-5" strokeWidth={1.8} aria-hidden />
          </button>
        }
      />
      <div className="lg:hidden">
        <SegmentoMovil<Estado>
          etiqueta="Estado de las tareas"
          opciones={[
            { id: 'pendientes', label: 'Pendientes' },
            { id: 'hechas', label: 'Hechas' },
          ]}
          valor={estado}
          onCambiar={cambiarEstado}
          className="mb-3"
        />
        <div role="group" aria-label="Responsable" className="-mx-4 mb-5 flex gap-1.5 overflow-x-auto px-4 [scrollbar-width:none] min-[381px]:-mx-[18px] min-[381px]:px-[18px] [&::-webkit-scrollbar]:hidden">
          {opcionesResponsable.map((o) => (
            <button key={o.id || 'todos'} type="button" aria-pressed={responsable === o.id} onClick={() => setResponsable(o.id)} className={pildoraMovil(responsable === o.id)}>
              {o.label}
            </button>
          ))}
        </div>
      </div>

      {vacia ? (
        <>
          <div className="hidden lg:block">
            <Vacio texto={textoVacio} icono={<CircleCheck className="h-5 w-5" />}>
              {estado === 'pendientes' ? (
                <button type="button" onClick={nueva} className={BOTON_OSCURO}>
                  <Plus className="h-4 w-4" aria-hidden /> Nueva tarea
                </button>
              ) : null}
            </Vacio>
          </div>
          <div className={`lg:hidden ${M_TARJETA}`}>
            <VacioMovil
              icono={<CircleCheck className="h-[18px] w-[18px]" strokeWidth={1.7} aria-hidden />}
              titulo={estado === 'pendientes' ? 'Todo al día' : 'Todavía no hay tareas hechas'}
              texto={estado === 'pendientes' ? textoVacio : 'Las que marques como hechas aparecen acá.'}
            />
          </div>
        </>
      ) : estado === 'pendientes' ? (
        <div className="space-y-4 lg:space-y-5">
          {GRUPOS.map((g) => {
            const lista = grupos[g.id];
            if (lista.length === 0) return null;
            const rojo = g.id === 'vencidas';
            return (
              <section key={g.id} aria-label={`${g.label}: ${lista.length}`} className={CLASE_GRUPO}>
                <h2 className={`mb-2 flex items-center gap-1.5 px-1 text-[10px] font-semibold uppercase tracking-[0.14em] lg:hidden ${rojo ? 'text-[#C2410C]' : 'text-[#6F7568]'}`}>
                  {g.label}
                  <span className={`tabular-nums ${rojo ? 'text-[#C2410C]/60' : 'text-[#9DA295]'}`}>{lista.length}</span>
                </h2>
                <EncabezadoGrupo titulo={g.label} cantidad={lista.length} rojo={rojo} cuando={g.id === 'sin_fecha' ? 'Creada' : 'Vence'} />
                <ul
                  className={`divide-y rounded-[19px] border bg-white px-3.5 lg:rounded-none lg:border-0 lg:px-0 ${
                    rojo ? 'divide-[#F6D9CB] border-[#F6D9CB] lg:divide-[#F6D9CB]/70' : 'divide-[#E9ECE3] border-[#E9ECE3] lg:divide-[#E6E7E0]/70'
                  }`}
                >
                  {lista.map((t) => (
                    <FilaTarea key={t.id} {...filaProps(t, rojo)} />
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
      ) : (
        <section aria-label="Hechas" className={CLASE_GRUPO}>
          <EncabezadoGrupo titulo="Hechas" cantidad={hechas.length} cuando="Hecha" />
          <ul className="divide-y divide-[#E9ECE3] rounded-[19px] border border-[#E9ECE3] bg-white px-3.5 lg:divide-[#E6E7E0]/70 lg:rounded-none lg:border-0 lg:px-0">
            {hechas.map((t) => (
              <FilaTarea key={t.id} {...filaProps(t)} />
            ))}
          </ul>
          {hechasTotal > hechas.length && !responsable ? (
            <p className="px-4 py-3 text-[12px] text-[#A3A79C]">Se muestran las {numero.format(hechas.length)} más recientes de {numero.format(hechasTotal)}.</p>
          ) : null}
        </section>
      )}

      <HojaTarea
        key={`tarea-${hoja.n}`}
        abierta={hoja.abierta}
        tarea={hoja.tarea}
        equipo={equipo}
        responsableInicial={responsable && responsable !== 'sin' ? responsable : (yo?.id ?? '')}
        onCerrar={() => setHoja((h) => ({ ...h, abierta: false }))}
        onGuardada={guardada}
      />
      <AvisoFlotante aviso={aviso} onCerrar={() => setAviso(null)} />
    </div>
  );
}

function ChipPrioridad({ t }: { t: TareaLista }) {
  if (t.prioridad === 'normal' || t.hecha) return null;
  return t.prioridad === 'alta' ? (
    <span className="inline-flex h-5 shrink-0 items-center rounded-full bg-[#FCEAE2] px-2 text-[11px] font-semibold text-[#B03A0B]">Alta</span>
  ) : (
    <span className="inline-flex h-5 shrink-0 items-center rounded-full bg-[#F0F1EC] px-2 text-[11px] font-medium text-[#7C8176]">Baja</span>
  );
}

function FilaTarea({
  t,
  vencida,
  ahora,
  responsable,
  nombreResponsable,
  onAlternar,
  onEditar,
  onBorrar,
}: {
  t: TareaLista;
  vencida: boolean;
  ahora: Date;
  responsable?: PersonaEquipo;
  nombreResponsable?: string;
  onAlternar: () => void;
  onEditar: () => void;
  onBorrar: () => void;
}) {
  const contacto = t.contacto;
  const tarde = vencida || horaPasada(t, ahora);
  const cuando = t.hecha
    ? t.hecha_at
      ? `Hecha ${fechaRelativa(t.hecha_at, ahora)}`
      : 'Hecha'
    : t.vence_at
      ? cuandoCorto(t.vence_at, ahora)
      : `Creada ${fechaRelativa(t.created_at, ahora)}`;
  const cuandoMayus = cuando.charAt(0).toUpperCase() + cuando.slice(1);

  return (
    <li className={`flex items-start gap-1.5 py-1.5 lg:grid lg:items-center lg:gap-3 lg:px-3 lg:py-1.5 lg:transition lg:hover:bg-[#F6F7F2] ${COLUMNAS}`}>
      <button
        type="button"
        role="checkbox"
        aria-checked={t.hecha}
        aria-label={t.titulo}
        onClick={onAlternar}
        className="group -ml-2.5 grid h-11 w-11 shrink-0 place-items-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4D6E16]/50 lg:ml-0 lg:h-10 lg:w-10 lg:rounded-lg"
      >
        <span
          className={`grid h-[22px] w-[22px] place-items-center rounded-full border-[1.5px] transition lg:h-5 lg:w-5 ${
            t.hecha ? 'border-[#141613] bg-[#141613] text-[#C6F36B]' : vencida ? 'border-[#E9A98A] group-hover:border-[#C2410C]' : 'border-[#C9CCC2] group-hover:border-[#4D6E16]'
          }`}
        >
          {t.hecha ? <Check className="h-3 w-3" strokeWidth={3} /> : null}
        </span>
      </button>

      {/* Escritorio: cada dato en su columna. */}
      <div className="hidden min-w-0 py-1.5 lg:block">
        <p className="flex items-center gap-2">
          <span className={`line-clamp-2 text-[14px] leading-5 ${t.hecha ? 'text-[#A3A79C] line-through' : 'font-medium text-[#141613]'}`}>{t.titulo}</span>
          <ChipPrioridad t={t} />
        </p>
        {t.notas && t.notas !== t.titulo ? <p className="mt-0.5 truncate text-[12px] text-[#7C8176]">{t.notas}</p> : null}
      </div>
      <div className="hidden min-w-0 lg:block">
        {contacto ? (
          <Link href={`/contactos/${contacto.id}`} className="group/c inline-flex max-w-full items-center gap-2 rounded-full py-1 pr-2 text-[13px] text-[#141613]">
            <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-[#EFF0EA] text-[11px] font-semibold text-[#3D4238]">{iniciales(contacto)}</span>
            <span className="truncate group-hover/c:underline">{nombreCompleto(contacto)}</span>
          </Link>
        ) : (
          <span className="text-[13px] text-[#A3A79C]">—</span>
        )}
      </div>
      <div className="hidden min-w-0 lg:block">
        {responsable ? (
          <span className="inline-flex max-w-full items-center gap-2 text-[13px] text-[#3D4238]" title={nombreResponsable}>
            <span className="grid h-6 w-6 shrink-0 place-items-center rounded-md bg-[#EEF8D6] text-[10px] font-semibold text-[#4A6B17]">{inicialesPersona(responsable.nombre)}</span>
            <span className="truncate">{responsable.nombre.split(' ')[0]}</span>
          </span>
        ) : (
          <span className="text-[13px] text-[#A3A79C]">Sin asignar</span>
        )}
      </div>
      <div className="hidden min-w-0 lg:block">
        <span className={`inline-flex max-w-full items-center gap-1.5 text-[13px] ${tarde && !t.hecha ? 'font-medium text-[#C2410C]' : t.hecha ? 'text-[#7C8176]' : 'text-[#3D4238]'}`}>
          {!t.hecha && t.vence_at ? <CalendarClock className="h-3.5 w-3.5 shrink-0 opacity-70" aria-hidden /> : null}
          <span className={`truncate ${!t.hecha && !t.vence_at ? 'text-[#A3A79C]' : ''}`}>{cuandoMayus}</span>
        </span>
      </div>

      {/* Teléfono */}
      <div className="min-w-0 flex-1 py-[11px] lg:hidden">
        <p className={`break-words text-[13.5px] leading-5 tracking-[-0.01em] ${t.hecha ? 'text-[#9DA295] line-through' : 'font-semibold text-[#151914]'}`}>
          {t.titulo} {!t.hecha && t.prioridad === 'alta' ? <span className="ml-1 align-[1px] text-[11px] font-semibold text-[#B03A0B]">· Alta</span> : null}
        </p>
        <p className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11.5px] text-[#6F7568]">
          {contacto ? (
            <>
              <Link href={`/contactos/${contacto.id}`} className="relative font-medium text-[#4D6E16] after:absolute after:-inset-x-1 after:-inset-y-4 hover:underline">
                {nombreCompleto(contacto)}
              </Link>
              <span className="text-[#C9CCC2]" aria-hidden>
                ·
              </span>
            </>
          ) : null}
          <span className={`inline-flex items-center gap-1 ${tarde && !t.hecha ? 'font-medium text-[#C2410C]' : ''}`}>
            {!t.hecha && t.vence_at ? <CalendarClock className="h-3 w-3 shrink-0" aria-hidden /> : null}
            {cuandoMayus}
          </span>
          {responsable ? (
            <>
              <span className="text-[#C9CCC2]" aria-hidden>
                ·
              </span>
              <span>{responsable.nombre.split(' ')[0]}</span>
            </>
          ) : null}
        </p>
        {t.notas && t.notas !== t.titulo ? <p className="mt-1 line-clamp-2 text-[11.5px] leading-snug text-[#6F7568]">{t.notas}</p> : null}
      </div>

      {/* modal={false}: el menú no bloquea la página, así abrir la hoja de edición desde acá
          no deja la pantalla sin responder a los toques. */}
      <Menu.Root modal={false}>
        <Menu.Trigger
          aria-label={`Opciones de la tarea ${t.titulo}`}
          className="-mr-2.5 grid h-11 w-11 shrink-0 place-items-center rounded-full text-[#A3A79C] transition hover:bg-[#F3F4EF] hover:text-[#3D4238] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4D6E16]/50 data-[state=open]:bg-[#F3F4EF] data-[state=open]:text-[#3D4238] lg:mr-0 lg:h-10 lg:w-10 lg:rounded-lg"
        >
          <MoreHorizontal className="h-4 w-4" />
        </Menu.Trigger>
        <Menu.Portal>
          <Menu.Content align="end" sideOffset={4} className="z-50 min-w-[10rem] rounded-xl bg-white p-1 text-sm shadow-[0_24px_60px_-20px_rgba(20,28,16,0.35)] ring-1 ring-black/[0.06]">
            <Menu.Item onSelect={onEditar} className="flex h-10 cursor-pointer select-none items-center gap-2 rounded-lg px-3 text-[#3D4238] outline-none data-[highlighted]:bg-[#F3F4EF] max-lg:h-11">
              <Pencil className="h-4 w-4 text-[#A3A79C]" />
              Editar
            </Menu.Item>
            <Menu.Item onSelect={onBorrar} className="flex h-10 cursor-pointer select-none items-center gap-2 rounded-lg px-3 text-[#C2410C] outline-none data-[highlighted]:bg-[#FDF3EE] max-lg:h-11">
              <Trash2 className="h-4 w-4" />
              Borrar
            </Menu.Item>
          </Menu.Content>
        </Menu.Portal>
      </Menu.Root>
    </li>
  );
}
