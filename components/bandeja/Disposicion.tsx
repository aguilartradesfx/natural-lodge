'use client';

import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { useParams, usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Archive, Loader2, MessagesSquare, Search, UserRound, X } from 'lucide-react';
import { api, Cargando, ErrorCaja, fechaRelativa, formatoTelefono, iniciales, mensajeError, nombreCompleto, Vacio } from '@/components/panel/comun';
import { EncabezadoMovil, M_BUSCADOR, M_BUSCADOR_INPUT, M_LISTA, M_TARJETA, pildoraMovil, SEGMENTO_CONTENEDOR, segmento, VacioMovil } from '@/components/panel/disenio';
import { usePanel } from '@/components/panel/Estructura';
import { CANALES_FILTRO, FILTROS, leerCanal, leerFiltro, vistaPrevia } from '@/lib/bandeja/logica';
import type { CanalBandeja, ConteosBandeja, FilaBandeja, FiltroBandeja, ListaBandeja } from '@/lib/bandeja/tipos';
import { CANAL, IconoCanal } from './iconos';

// Bandeja: el último mensaje de cada contacto, el más reciente arriba, como la lista de chats
// de una app de mensajería. Portada de la Bandeja de EcoViva.
//
// Escritorio (≥ lg): dos paneles a todo el ancho, la lista a la izquierda y la conversación
// (/bandeja/[id]) a la derecha. Teléfono: la lista; tocar un chat abre la conversación a
// pantalla completa (la barra inferior se esconde sola en /bandeja/[id]).
//
// Los filtros viven en la URL (?filtro=…&canal=…&q=…) y se arrastran al abrir un chat.

const REFRESCO_LISTA_MS = 20_000;
const numero = new Intl.NumberFormat('es-CR');

interface ContextoBandeja {
  /** La fila que ya se ve en la lista (el encabezado del chat aparece sin esperar). */
  filaDe: (id: string) => FilaBandeja | null;
  /** Cambios locales a una fila (p. ej. después de responder o archivar). */
  actualizarFila: (id: string, cambios: Partial<FilaBandeja>) => void;
  recargarLista: () => void;
  /** "?filtro=…" actual, para volver a la lista con los mismos filtros. */
  busqueda: string;
}

const Contexto = createContext<ContextoBandeja | null>(null);

export function useBandeja(): ContextoBandeja | null {
  return useContext(Contexto);
}

const PARECE_TELEFONO = /^\+?\d[\d\s()-]{6,}$/;

/** El nombre para mostrar: si el "nombre" es un número (WhatsApp de GHL), con formato de teléfono. */
export function nombreVisible(c: { nombre: string | null; apellidos: string | null; telefono?: string | null; email?: string | null; empresa?: string | null }): string {
  const n = nombreCompleto(c);
  return PARECE_TELEFONO.test(n.trim()) ? formatoTelefono(n.trim().startsWith('+') ? n.trim() : `+${n.replace(/\D/g, '')}`) : n;
}

function textoEsperan(n: number | null): string {
  if (n === null) return ' ';
  if (n === 0) return 'Nadie espera respuesta';
  return n === 1 ? '1 conversación espera respuesta' : `${numero.format(n)} conversaciones esperan respuesta`;
}

function textoVacio(filtro: FiltroBandeja, canal: CanalBandeja | null, q: string): string {
  if (q) return `Nada coincide con “${q}”.`;
  const por = canal ? ` por ${CANAL[canal].label}` : '';
  if (filtro === 'sin_responder') return `No hay conversaciones sin responder${por}.`;
  if (filtro === 'no_leidas') return `No hay conversaciones sin leer${por}.`;
  if (filtro === 'archivadas') return `No hay conversaciones archivadas${por}.`;
  return canal ? `No hay conversaciones${por}.` : 'Todavía no hay conversaciones.';
}

/** Alto del área de dos paneles en escritorio: hasta el borde inferior de la ventana. */
function useAltoEscritorio() {
  const ref = useRef<HTMLDivElement>(null);
  const [alto, setAlto] = useState<number | null>(null);
  useLayoutEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)');
    let cuadro = 0;
    function medir() {
      const el = ref.current;
      if (!el || !mq.matches) {
        setAlto(null);
        return;
      }
      const arriba = el.getBoundingClientRect().top + window.scrollY;
      setAlto(Math.max(520, Math.floor(window.innerHeight - arriba - 20)));
    }
    const programar = () => {
      cancelAnimationFrame(cuadro);
      cuadro = requestAnimationFrame(medir);
    };
    medir();
    const t = window.setTimeout(medir, 300);
    window.addEventListener('resize', programar);
    mq.addEventListener('change', programar);
    return () => {
      cancelAnimationFrame(cuadro);
      window.clearTimeout(t);
      window.removeEventListener('resize', programar);
      mq.removeEventListener('change', programar);
    };
  }, []);
  return { ref, alto };
}

export function Disposicion({ inicial, children }: { inicial: ListaBandeja | null; children: ReactNode }) {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const ruta = useParams();
  const seleccionado = typeof ruta?.id === 'string' ? ruta.id : null;
  const { recargar: recargarConteos } = usePanel();

  const filtro = leerFiltro(params.get('filtro'));
  const canal = leerCanal(params.get('canal'));
  const q = (params.get('q') ?? '').trim();
  const clave = `${filtro}|${canal ?? ''}|${q}`;
  const esInicial = filtro === 'todas' && !canal && !q;

  const [filas, setFilas] = useState<FilaBandeja[] | null>(esInicial && inicial ? inicial.filas : null);
  const [conteos, setConteos] = useState<ConteosBandeja | null>(esInicial && inicial ? inicial.conteos : null);
  const [hayMas, setHayMas] = useState(esInicial && inicial ? inicial.hayMas : false);
  const [pagina, setPagina] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const [cargandoMas, setCargandoMas] = useState(false);
  const [texto, setTexto] = useState(q);
  const pedido = useRef(0);
  const paginaRef = useRef(1);
  const filasRef = useRef(filas);
  const { ref: contenedor, alto } = useAltoEscritorio();

  useEffect(() => {
    filasRef.current = filas;
  }, [filas]);
  useEffect(() => {
    paginaRef.current = pagina;
  }, [pagina]);

  const cargar = useCallback(
    async (silencioso: boolean) => {
      const n = ++pedido.current;
      if (!silencioso) setError(null);
      try {
        const sp = new URLSearchParams({ filtro, ...(canal ? { canal } : {}), ...(q ? { q } : {}), pagina: '1' });
        const r = await api<ListaBandeja>(`/api/bandeja?${sp}`, { cache: 'no-store' });
        if (n !== pedido.current) return;
        setConteos(r.conteos);
        if (silencioso && paginaRef.current > 1) {
          // Refresco callado con varias páginas cargadas: lo nuevo arriba, lo demás se queda.
          setFilas((prev) => {
            const ids = new Set(r.filas.map((f) => f.contacto_id));
            const borde = Math.min(...r.filas.map((f) => Date.parse(f.ocurrio_at)));
            return [...r.filas, ...(prev ?? []).filter((f) => !ids.has(f.contacto_id) && Date.parse(f.ocurrio_at) <= borde)];
          });
        } else {
          setFilas(r.filas);
          setPagina(1);
          setHayMas(r.hayMas);
        }
        setError(null);
      } catch (e) {
        if (n === pedido.current && (!silencioso || !filasRef.current)) setError(mensajeError(e, 'No se pudo cargar la bandeja.'));
      }
    },
    [filtro, canal, q],
  );

  // Primera carga y al cambiar un filtro. La primera vista sin filtros ya vino del servidor.
  const primera = useRef(true);
  useEffect(() => {
    const yaTenia = primera.current && esInicial && !!inicial;
    primera.current = false;
    if (!yaTenia) setFilas(null);
    void cargar(yaTenia);
  }, [clave]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const t = window.setInterval(() => {
      if (!document.hidden) void cargar(true);
    }, REFRESCO_LISTA_MS);
    const alVolver = () => {
      if (!document.hidden) void cargar(true);
    };
    document.addEventListener('visibilitychange', alVolver);
    return () => {
      window.clearInterval(t);
      document.removeEventListener('visibilitychange', alVolver);
    };
  }, [cargar]);

  // El buscador escribe en la URL un momento después de dejar de teclear; si la URL cambia por
  // otro lado (atrás, un enlace), el campo la sigue.
  const [qPrevio, setQPrevio] = useState(q);
  if (q !== qPrevio) {
    setQPrevio(q);
    setTexto(q);
  }
  useEffect(() => {
    const t = texto.trim();
    if (t === q) return;
    const h = window.setTimeout(() => cambiarFiltro('q', t), 350);
    return () => window.clearTimeout(h);
  }, [texto]); // eslint-disable-line react-hooks/exhaustive-deps

  function cambiarFiltro(k: 'filtro' | 'canal' | 'q', valor: string) {
    const n = new URLSearchParams(params.toString());
    if (valor && !(k === 'filtro' && valor === 'todas')) n.set(k, valor);
    else n.delete(k);
    const s = n.toString();
    router.replace(`${pathname}${s ? `?${s}` : ''}`, { scroll: false });
  }

  async function cargarMas() {
    const n = pedido.current;
    setCargandoMas(true);
    try {
      const sp = new URLSearchParams({ filtro, ...(canal ? { canal } : {}), ...(q ? { q } : {}), pagina: String(pagina + 1) });
      const r = await api<ListaBandeja>(`/api/bandeja?${sp}`, { cache: 'no-store' });
      if (n !== pedido.current) return;
      setFilas((xs) => {
        const vistos = new Set((xs ?? []).map((x) => x.contacto_id));
        return [...(xs ?? []), ...r.filas.filter((x) => !vistos.has(x.contacto_id))];
      });
      setPagina((p) => p + 1);
      setHayMas(r.hayMas);
    } catch (e) {
      setError(mensajeError(e, 'No se pudieron cargar más conversaciones.'));
    } finally {
      setCargandoMas(false);
    }
  }

  const busqueda = params.toString() ? `?${params.toString()}` : '';

  const contexto = useMemo<ContextoBandeja>(
    () => ({
      filaDe: (id) => filasRef.current?.find((f) => f.contacto_id === id) ?? null,
      actualizarFila: (id, cambios) => {
        setFilas((xs) => {
          if (!xs) return xs;
          const i = xs.findIndex((x) => x.contacto_id === id);
          if (i < 0) return xs;
          const nueva = { ...xs[i], ...cambios };
          // Si cambió el último mensaje, sube al principio.
          if (cambios.ocurrio_at && cambios.ocurrio_at !== xs[i].ocurrio_at) return [nueva, ...xs.slice(0, i), ...xs.slice(i + 1)];
          return xs.map((x, j) => (j === i ? nueva : x));
        });
        recargarConteos();
      },
      recargarLista: () => {
        void cargar(true);
        recargarConteos();
      },
      busqueda,
    }),
    [cargar, busqueda, recargarConteos],
  );

  const esperan = conteos?.sin_responder ?? null;

  return (
    <Contexto.Provider value={contexto}>
      <div
        ref={contenedor}
        style={alto ? { height: alto } : undefined}
        className="lg:grid lg:grid-cols-[340px_minmax(0,1fr)] lg:grid-rows-[minmax(0,1fr)] lg:gap-5 2xl:grid-cols-[380px_minmax(0,1fr)]"
      >
        <section
          aria-label="Conversaciones"
          className={`${seleccionado ? 'max-lg:hidden ' : ''}space-y-3 lg:flex lg:min-h-0 lg:flex-col lg:space-y-0 lg:overflow-hidden lg:rounded-[20px] lg:border lg:border-black/[0.04] lg:bg-white lg:shadow-[0_1px_2px_rgba(20,28,16,0.04),0_12px_32px_-18px_rgba(20,28,16,0.18)]`}
        >
          {/* Teléfono */}
          <div className="lg:hidden">
            <EncabezadoMovil titulo="Bandeja" bajada={textoEsperan(esperan)} />
            <label className={M_BUSCADOR}>
              <Search className="h-4 w-4 shrink-0" aria-hidden />
              <input value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Buscar por nombre o teléfono" aria-label="Buscar conversaciones" className={M_BUSCADOR_INPUT} />
              {texto ? (
                <button type="button" onClick={() => setTexto('')} aria-label="Borrar búsqueda" className="grid h-8 w-8 place-items-center">
                  <X className="h-4 w-4" />
                </button>
              ) : null}
            </label>
            <div role="group" aria-label="Estado" className="-mx-4 mt-3 flex gap-1.5 overflow-x-auto px-4 [scrollbar-width:none] min-[381px]:-mx-[18px] min-[381px]:px-[18px] sm:-mx-6 sm:px-6 [&::-webkit-scrollbar]:hidden">
              {FILTROS.map((f) => (
                <button key={f.id} type="button" aria-pressed={f.id === filtro} onClick={() => cambiarFiltro('filtro', f.id)} className={pildoraMovil(f.id === filtro)}>
                  {f.label}
                  {conteos && f.id !== 'todas' && conteos[f.id] ? <span className="tabular-nums opacity-70">{numero.format(conteos[f.id])}</span> : null}
                </button>
              ))}
            </div>
            <div role="group" aria-label="Canal" className="-mx-4 mt-2 flex gap-1.5 overflow-x-auto px-4 [scrollbar-width:none] min-[381px]:-mx-[18px] min-[381px]:px-[18px] sm:-mx-6 sm:px-6 [&::-webkit-scrollbar]:hidden">
              {([null, ...CANALES_FILTRO] as (CanalBandeja | null)[]).map((id) => (
                <button key={id ?? 'todos'} type="button" aria-pressed={id === canal} onClick={() => cambiarFiltro('canal', id ?? '')} className={pildoraMovil(id === canal)}>
                  {id ? <IconoCanal canal={id} className="h-3.5 w-3.5" /> : null}
                  {id ? CANAL[id].label : 'Todos los canales'}
                </button>
              ))}
            </div>
          </div>

          {/* Escritorio */}
          <div className="hidden shrink-0 border-b border-[#EEEFE9] px-5 pb-3.5 pt-5 lg:block">
            <div className="flex items-start gap-2">
              <div className="min-w-0 flex-1">
                <h1 className="text-[22px] font-semibold leading-none tracking-[-0.03em] text-[#141613]">{filtro === 'archivadas' ? 'Archivadas' : 'Bandeja'}</h1>
                <p className="mt-1.5 text-[12.5px] text-[#7C8176]">
                  {filtro === 'archivadas' ? `${numero.format(conteos?.archivadas ?? 0)} conversaciones archivadas` : textoEsperan(esperan)}
                </p>
              </div>
              <button
                type="button"
                aria-pressed={filtro === 'archivadas'}
                onClick={() => cambiarFiltro('filtro', filtro === 'archivadas' ? 'todas' : 'archivadas')}
                title={filtro === 'archivadas' ? 'Volver a la bandeja' : `Ver archivadas${conteos?.archivadas ? ` (${numero.format(conteos.archivadas)})` : ''}`}
                aria-label={filtro === 'archivadas' ? 'Volver a la bandeja' : 'Ver archivadas'}
                className={`inline-flex h-9 min-w-9 shrink-0 items-center justify-center gap-1.5 rounded-full px-2.5 text-[12.5px] font-medium transition ${
                  filtro === 'archivadas' ? 'bg-[#141613] text-white' : 'bg-[#F3F4EF] text-[#3D4238] hover:text-[#141613]'
                }`}
              >
                <Archive className="h-4 w-4" aria-hidden />
                <span className="hidden 2xl:inline">Archivadas</span>
              </button>
            </div>
            <label className="mt-3.5 flex h-10 items-center gap-2 rounded-xl bg-[#F3F4EF] px-3 text-[#7C8176] ring-1 ring-inset ring-transparent focus-within:bg-white focus-within:ring-[#141613]/15">
              <Search className="h-4 w-4 shrink-0" aria-hidden />
              <input
                value={texto}
                onChange={(e) => setTexto(e.target.value)}
                placeholder="Buscar por nombre, correo o teléfono"
                aria-label="Buscar conversaciones"
                className="min-w-0 flex-1 bg-transparent text-[13px] text-[#141613] placeholder:text-[#A3A79C] focus:outline-none"
              />
              {texto ? (
                <button type="button" onClick={() => setTexto('')} aria-label="Borrar búsqueda" className="grid h-6 w-6 place-items-center rounded-md hover:bg-black/5">
                  <X className="h-3.5 w-3.5" />
                </button>
              ) : null}
            </label>
            <div className="mt-2.5">
              <div role="group" aria-label="Estado" className={`${SEGMENTO_CONTENEDOR} flex w-full bg-[#F3F4EF]`}>
                {FILTROS.filter((f) => f.id !== 'archivadas').map((f) => {
                  const activo = f.id === filtro;
                  const n = conteos && f.id !== 'todas' ? conteos[f.id] : 0;
                  return (
                    <button
                      key={f.id}
                      type="button"
                      aria-pressed={activo}
                      onClick={() => cambiarFiltro('filtro', f.id)}
                      className={`${segmento(activo)} inline-flex min-w-0 flex-auto items-center justify-center gap-1 !px-2 !text-[12.5px]`}
                    >
                      <span className="truncate">{f.label}</span>
                      {n ? <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${activo ? 'bg-[#C6F36B]' : 'bg-[#3A8A2E]'}`} aria-label={`${n}`} /> : null}
                    </button>
                  );
                })}
              </div>
            </div>
            <div role="group" aria-label="Canal" className="-mx-5 mt-2.5 flex gap-1.5 overflow-x-auto px-5 pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {([null, ...CANALES_FILTRO] as (CanalBandeja | null)[]).map((id) => {
                const activo = id === canal;
                return (
                  <button
                    key={id ?? 'todos'}
                    type="button"
                    aria-pressed={activo}
                    onClick={() => cambiarFiltro('canal', id ?? '')}
                    className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3 text-[12.5px] font-medium transition ${
                      activo ? 'bg-[#141613] text-white' : 'bg-white text-[#3D4238] ring-1 ring-inset ring-black/[0.08] hover:text-[#141613]'
                    }`}
                  >
                    {id ? <IconoCanal canal={id} className="h-3.5 w-3.5" /> : null}
                    {id ? CANAL[id].label : 'Todos'}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="lg:relative lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:overscroll-contain">
            {error && !filas ? (
              <div className="lg:p-4">
                <ErrorCaja mensaje={error} onReintentar={() => cargar(false)} />
              </div>
            ) : !filas ? (
              <Cargando />
            ) : filas.length === 0 ? (
              <>
                <div className={`${M_TARJETA} lg:hidden`}>
                  <VacioMovil icono={<MessagesSquare className="h-[18px] w-[18px]" aria-hidden />} titulo={filtro === 'sin_responder' ? 'Todo respondido' : 'Sin conversaciones'} texto={textoVacio(filtro, canal, q)} />
                </div>
                <div className="hidden lg:block lg:p-4">
                  <Vacio texto={textoVacio(filtro, canal, q)} />
                </div>
              </>
            ) : (
              <div className="space-y-3 lg:space-y-0">
                <ul className={`${M_LISTA} overflow-hidden lg:divide-[#F0F1EB] lg:rounded-none lg:border-0 lg:px-2 lg:py-1.5`}>
                  {filas.map((f) => (
                    <FilaConversacion key={f.contacto_id} f={f} activa={f.contacto_id === seleccionado} busqueda={busqueda} reemplazar={!!seleccionado} />
                  ))}
                </ul>
                {error ? (
                  <div className="lg:px-4 lg:pb-3">
                    <ErrorCaja mensaje={error} onReintentar={() => cargar(false)} />
                  </div>
                ) : null}
                {hayMas ? (
                  <div className="lg:px-4 lg:pb-4 lg:pt-1">
                    <button
                      type="button"
                      onClick={cargarMas}
                      disabled={cargandoMas}
                      className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-[13px] border border-[#E9ECE3] bg-white text-[13px] font-medium text-[#151914] transition disabled:opacity-60 lg:h-10 lg:rounded-full lg:border-0 lg:bg-[#F3F4EF] lg:hover:bg-[#ECEDE6]"
                    >
                      {cargandoMas ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                      {cargandoMas ? 'Cargando…' : 'Cargar más'}
                    </button>
                  </div>
                ) : null}
              </div>
            )}
          </div>
        </section>

        <div className="lg:min-h-0">{children}</div>
      </div>
    </Contexto.Provider>
  );
}

/** Avatar con la foto del perfil (si carga) o las iniciales. Las fotos de Instagram vencen. */
export function AvatarBandeja({
  nombre,
  foto,
  canal,
  activa = false,
  className = '',
}: {
  nombre: { nombre: string | null; apellidos: string | null; empresa?: string | null; email?: string | null };
  foto: string | null;
  canal?: string | null;
  activa?: boolean;
  className?: string;
}) {
  const [fallo, setFallo] = useState(false);
  const letras = iniciales(nombre);
  return (
    <span className={`relative inline-grid shrink-0 place-items-center ${className}`}>
      {foto && !fallo ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={foto}
          alt=""
          onError={() => setFallo(true)}
          // Si la foto falló antes de que React se enganchara (venía en el HTML del servidor),
          // onError ya no llega: se revisa al montar. Las fotos de Instagram vencen.
          ref={(el) => {
            if (el && el.complete && el.naturalWidth === 0) setFallo(true);
          }}
          className="h-full w-full rounded-full object-cover"
          referrerPolicy="no-referrer"
        />
      ) : (
        <span
          aria-hidden
          className={`grid h-full w-full place-items-center rounded-full text-[11px] font-semibold lg:text-[13px] ${activa ? 'bg-[#141613] text-[#C6F36B]' : 'bg-[#F3F4EF] text-[#3D4238]'}`}
        >
          {/\p{L}/u.test(letras) ? letras : <UserRound className="h-[45%] w-[45%]" />}
        </span>
      )}
      {canal ? (
        <span className="absolute -bottom-0.5 -right-0.5 grid h-[18px] w-[18px] place-items-center rounded-full bg-white ring-1 ring-black/[0.06]">
          <IconoCanal canal={canal} className="h-[11px] w-[11px]" color />
        </span>
      ) : null}
    </span>
  );
}

function FilaConversacion({ f, activa, busqueda, reemplazar }: { f: FilaBandeja; activa: boolean; busqueda: string; reemplazar: boolean }) {
  const saliente = f.direccion === 'saliente';
  const autor = saliente ? (f.autor === 'bot' ? 'Asistente: ' : f.autor === 'automatizacion' ? 'Automático: ' : 'Tú: ') : '';
  const nombre = nombreVisible(f);
  return (
    <li>
      <Link
        href={`/bandeja/${f.contacto_id}${busqueda}`}
        replace={reemplazar}
        scroll={false}
        aria-current={activa ? 'page' : undefined}
        className={`flex min-h-[74px] items-center gap-2.5 px-0 py-3.5 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#4D6E16]/50 max-lg:active:bg-[#F4F5EF] lg:my-0.5 lg:min-h-0 lg:gap-3 lg:rounded-2xl lg:px-3 lg:py-3 lg:focus-visible:ring-[#141613]/20 ${
          activa ? 'lg:bg-[#EEF8D6] lg:hover:bg-[#EEF8D6]' : 'lg:hover:bg-[#F6F7F2]'
        }`}
      >
        <AvatarBandeja nombre={f} foto={f.foto_url ?? f.foto_canal} canal={f.tipo} activa={activa} className="h-[40px] w-[40px] lg:h-11 lg:w-11" />
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline justify-between gap-2">
            <span className={`truncate text-[13.5px] tracking-[-0.01em] text-[#151914] lg:text-[14px] lg:leading-5 lg:text-[#141613] ${f.sin_leer ? 'font-semibold' : 'font-medium'}`}>
              {nombre}
            </span>
            <span className={`shrink-0 text-[11px] lg:text-[11.5px] ${f.sin_leer ? 'font-semibold text-[#4D6E16] lg:text-[#3A8A2E]' : 'text-[#6F7568] lg:text-[#A3A79C]'}`}>
              {fechaRelativa(f.ocurrio_at)}
            </span>
          </span>
          <span className="mt-1 flex min-w-0 items-center gap-1.5 text-[11.5px] lg:text-[12.5px] lg:leading-4">
            <span className="sr-only">{CANAL[f.tipo]?.label ?? f.tipo}</span>
            <span className={`min-w-0 flex-1 truncate ${saliente ? 'text-[#7C8176]' : f.sin_leer ? 'text-[#141613]' : 'text-[#3D4238]'}`}>
              {autor}
              {vistaPrevia(f)}
            </span>
            {f.sin_leer ? (
              <span className="inline-flex shrink-0 items-center">
                <span className="h-2.5 w-2.5 rounded-full bg-[#C2F567] ring-1 ring-[#A9D94F] lg:bg-[#C6F36B]" aria-hidden />
                <span className="sr-only">Sin leer</span>
              </span>
            ) : f.bandeja_archivada ? (
              <Archive className="h-3.5 w-3.5 shrink-0 text-[#A3A79C]" aria-label="Archivada" />
            ) : null}
          </span>
        </span>
      </Link>
    </li>
  );
}

/** Escritorio sin chat elegido. En el teléfono no se ve: ahí manda la lista. */
export function SinSeleccion() {
  return (
    <div className="hidden h-full flex-col items-center justify-center rounded-[20px] border border-black/[0.04] bg-white px-8 text-center shadow-[0_1px_2px_rgba(20,28,16,0.04),0_12px_32px_-18px_rgba(20,28,16,0.18)] lg:flex">
      <span className="grid h-14 w-14 place-items-center rounded-2xl bg-[#EEF8D6] text-[#4A6B17]">
        <MessagesSquare className="h-6 w-6" aria-hidden />
      </span>
      <p className="mt-4 text-[17px] font-semibold tracking-[-0.01em] text-[#141613]">Elegí una conversación</p>
      <p className="mt-1.5 max-w-sm text-[13.5px] leading-relaxed text-[#7C8176]">
        Tocá un chat de la lista para leer el historial y responder por WhatsApp, Instagram o Messenger. El nombre arriba del chat abre la ficha del contacto.
      </p>
    </div>
  );
}
