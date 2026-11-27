'use client';

import { createContext, useCallback, useContext, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Bell, BedDouble, CheckCheck, ChevronLeft, ChevronRight, ClipboardCheck, Inbox, LayoutGrid, ListTodo, LogOut, Menu, Plus, Search, Star, Users, type LucideIcon } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import type { Conteos } from '@/lib/crm/conteos';
import { BOTON_OSCURO, ChipPronto, EncabezadoMovil, M_BOTON_ICONO, M_BOTON_OSCURO, M_ETIQUETA, M_LISTA, M_PANEL } from './disenio';
import { Hoja, fechaRelativa } from './comun';
import { IDS_BARRA_INFERIOR, SECCIONES_MENU, destinoBarra, itemActivo, rutaLimpia, rutaSinBarra, seccionDe, type ClaveConteo, type IdBarra } from './navegacion';

// Estructura del panel. Escritorio (≥ lg): barra lateral blanca flotante y barra superior
// con migas, avisos y "Nuevo contacto". Teléfono y tableta: encabezado compacto, barra
// inferior (Inicio, Bandeja, Contactos, Reservas, Más) y la pantalla "Más".
// Diseño portado del panel de EcoViva. Guía: docs/diseno-panel.md

export interface AvisoPanel {
  id: string;
  tipo: string;
  titulo: string;
  cuerpo: string | null;
  enlace: string | null;
  created_at: string;
}

interface EstadoPanel {
  conteos: Conteos;
  avisos: AvisoPanel[];
  email: string;
  recargar: () => void;
}

const PanelContexto = createContext<EstadoPanel | null>(null);

/** Conteos, avisos y correo de quien usa el panel. Úsalo en cualquier pantalla. */
export function usePanel(): EstadoPanel {
  const c = useContext(PanelContexto);
  if (!c) throw new Error('usePanel fuera de <Estructura>');
  return c;
}

const cifra = (n: number) => (n > 99 ? '99+' : String(n));

function avisosPendientes(conteos: Conteos) {
  return [
    { n: conteos.bandeja, texto: conteos.bandeja === 1 ? 'conversación espera respuesta' : 'conversaciones esperan respuesta', donde: 'En la bandeja', to: '/bandeja?filtro=sin_responder', icono: Inbox },
    { n: conteos.tareasVencidas, texto: conteos.tareasVencidas === 1 ? 'tarea vencida' : 'tareas vencidas', donde: 'En tareas', to: '/tareas', icono: ListTodo },
    { n: conteos.resenas, texto: conteos.resenas === 1 ? 'reseña sin responder' : 'reseñas sin responder', donde: 'En reseñas', to: '/resenas', icono: Star },
    { n: conteos.revision, texto: conteos.revision === 1 ? 'conversación del bot por revisar' : 'conversaciones del bot por revisar', donde: 'En revisión', to: '/revision', icono: ClipboardCheck, sinUrgencia: true },
  ].filter((a) => a.n > 0);
}

/** Lo que suma al número de la campana: lo urgente. La revisión del bot se lista pero no cuenta. */
function totalUrgente(conteos: Conteos, avisos: AvisoPanel[]): number {
  return avisosPendientes(conteos).reduce((s, a) => s + ('sinUrgencia' in a ? 0 : a.n), 0) + avisos.length;
}

function salir() {
  createClient()
    .auth.signOut()
    .finally(() => {
      window.location.href = '/login';
    });
}

export function Estructura({
  email,
  conteosIniciales,
  avisosIniciales,
  children,
}: {
  email: string;
  conteosIniciales: Conteos;
  avisosIniciales: AvisoPanel[];
  children: ReactNode;
}) {
  const pathname = usePathname();
  const ruta = rutaLimpia(pathname);
  const [conteos, setConteos] = useState(conteosIniciales);
  const [avisos, setAvisos] = useState(avisosIniciales);
  const vivo = useRef(true);

  const recargar = useCallback(() => {
    fetch('/api/panel/conteos', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!d || !vivo.current) return;
        setConteos(d.conteos);
        setAvisos(d.avisos ?? []);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    vivo.current = true;
    const t = window.setInterval(recargar, 60_000);
    return () => {
      vivo.current = false;
      window.clearInterval(t);
    };
  }, [recargar]);

  // Cambiar de pantalla refresca los conteos (p. ej. después de responder en la bandeja).
  useEffect(() => {
    recargar();
  }, [pathname, recargar]);

  const anchoCompleto = /^bandeja(\/|$)/.test(ruta);
  const sinBarra = rutaSinBarra(ruta);

  return (
    <PanelContexto.Provider value={{ conteos, avisos, email, recargar }}>
      <div className="min-h-screen bg-[#EFF0E9] text-[#141613] lg:flex lg:bg-[#EFF0EA]">
        <div
          aria-hidden
          className="pointer-events-none fixed inset-0 hidden lg:block"
          style={{ background: 'radial-gradient(900px 420px at 18% -8%, rgba(198,243,107,0.28), transparent 62%), radial-gradient(700px 380px at 100% 0%, rgba(18,58,42,0.06), transparent 60%)' }}
        />
        <BarraLateral email={email} conteos={conteos} ruta={ruta} />
        <EncabezadoTelefono email={email} conteos={conteos} />

        <main
          className={`relative mx-auto max-w-3xl px-4 pt-[22px] min-[381px]:px-[18px] sm:px-6 lg:mx-0 lg:min-w-0 lg:max-w-none lg:flex-1 lg:px-8 lg:py-0 ${
            sinBarra ? 'pb-4' : 'pb-[calc(68px+env(safe-area-inset-bottom)+1.75rem)]'
          } lg:pb-0`}
        >
          <BarraSuperior conteos={conteos} avisos={avisos} ruta={ruta} recargar={recargar} />
          {destinoBarra(ruta) === 'mas' && ruta !== 'mas' && !sinBarra ? <VolverAMas /> : null}
          <div className={`lg:pb-12 lg:pt-5 ${anchoCompleto ? '' : 'lg:mx-auto lg:max-w-[1440px]'}`}>{children}</div>
        </main>
        {sinBarra ? null : <BarraInferior conteos={conteos} ruta={ruta} />}
      </div>
    </PanelContexto.Provider>
  );
}

// ── Marca ────────────────────────────────────────────────────────

export function MarcaLodge({ className = 'h-9 w-9' }: { className?: string }) {
  return (
    <span className={`inline-grid shrink-0 place-items-center overflow-hidden rounded-xl bg-white ring-1 ring-black/[0.06] ${className}`} aria-hidden>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/marca/ave.png" alt="" className="h-[86%] w-[86%] object-contain" />
    </span>
  );
}

// ── Escritorio ───────────────────────────────────────────────────

function BarraLateral({ email, conteos, ruta }: { email: string; conteos: Conteos; ruta: string }) {
  const router = useRouter();
  const activo = itemActivo(ruta);
  const [q, setQ] = useState('');
  const buscador = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        buscador.current?.focus();
      }
    };
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, []);

  function buscar(e: FormEvent) {
    e.preventDefault();
    const t = q.trim();
    router.push(`/contactos${t ? `?q=${encodeURIComponent(t)}` : ''}`);
    buscador.current?.blur();
  }

  const conteo = (k?: ClaveConteo) => (k ? conteos[k] : 0);
  const inicial = email.charAt(0).toUpperCase() || '?';

  return (
    <aside className="sticky top-0 hidden h-screen w-[264px] shrink-0 p-4 pr-0 lg:block">
      <div className="flex h-full flex-col rounded-[24px] bg-white shadow-[0_1px_2px_rgba(20,28,16,0.04),0_16px_40px_-24px_rgba(20,28,16,0.22)] ring-1 ring-black/[0.04]">
        <Link href="/" className="flex items-center gap-2.5 px-5 pb-4 pt-5">
          <MarcaLodge className="h-9 w-9" />
          <span className="leading-tight">
            <span className="block text-[16px] font-semibold tracking-[-0.02em] text-[#141613]">Natural Lodge</span>
            <span className="block text-[11px] text-[#A3A79C]">Caño Negro · CRM</span>
          </span>
        </Link>

        <form onSubmit={buscar} className="px-4">
          <label className="flex h-10 items-center gap-2 rounded-xl bg-[#F3F4EF] px-3 text-[13px] text-[#7C8176] ring-1 ring-inset ring-transparent focus-within:bg-white focus-within:ring-[#141613]/15">
            <Search className="h-4 w-4 shrink-0" aria-hidden />
            <input
              ref={buscador}
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Buscar contactos…"
              aria-label="Buscar contactos"
              className="min-w-0 flex-1 bg-transparent text-[13px] text-[#141613] placeholder:text-[#A3A79C] focus:outline-none"
            />
            <kbd className="rounded-md bg-white px-1.5 py-0.5 text-[10px] font-medium text-[#A3A79C] ring-1 ring-inset ring-black/[0.06]">⌘K</kbd>
          </label>
        </form>

        <nav aria-label="Secciones del panel" className="mt-3 flex-1 overflow-y-auto px-3 pb-3 [scrollbar-width:thin]">
          {SECCIONES_MENU.map((s, i) => (
            <div key={s.titulo ?? i} className={s.titulo ? 'mt-4' : ''}>
              {s.titulo ? <p className="mb-1 px-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-[#A3A79C]">{s.titulo}</p> : null}
              <ul className="space-y-0.5">
                {s.items.map((it) => {
                  const esActivo = activo?.id === it.id;
                  const Icono = it.icono;
                  const n = conteo(it.conteo);
                  return (
                    <li key={it.id}>
                      <Link
                        href={`/${it.ruta}`}
                        aria-current={esActivo ? 'page' : undefined}
                        className={`group flex h-9 items-center gap-2.5 rounded-xl px-2.5 text-[13.5px] font-medium transition ${
                          esActivo
                            ? 'bg-[#141613] text-white'
                            : it.pronto
                              ? 'text-[#A3A79C] hover:bg-[#F3F4EF] hover:text-[#3D4238]'
                              : 'text-[#3D4238] hover:bg-[#F3F4EF] hover:text-[#141613]'
                        }`}
                      >
                        <Icono className={`h-[17px] w-[17px] shrink-0 ${esActivo ? 'text-[#C6F36B]' : ''}`} aria-hidden />
                        <span className="min-w-0 flex-1 truncate">{it.label}</span>
                        {it.pronto ? (
                          <ChipPronto />
                        ) : n > 0 ? (
                          <span
                            className={`rounded-full px-1.5 py-px text-[11px] font-semibold tabular-nums ${
                              esActivo ? 'bg-white/15 text-white' : it.conteo === 'bandeja' ? 'bg-[#C6F36B] text-[#141613]' : 'bg-[#F3F4EF] text-[#3D4238]'
                            }`}
                          >
                            {cifra(n)}
                          </span>
                        ) : null}
                      </Link>
                      {esActivo && it.hijos ? (
                        <ul className="mb-1 ml-[22px] mt-1 space-y-0.5 border-l border-[#E6E7E0] pl-2.5">
                          {it.hijos.map((h) => {
                            const hijoActivo = h.exacto ? ruta === h.ruta : ruta === h.ruta || ruta.startsWith(`${h.ruta}/`);
                            return (
                              <li key={h.ruta}>
                                <Link
                                  href={`/${h.ruta}`}
                                  aria-current={hijoActivo ? 'page' : undefined}
                                  className={`flex h-8 items-center rounded-lg px-2.5 text-[13px] transition ${
                                    hijoActivo ? 'bg-[#EEF8D6] font-semibold text-[#141613]' : 'text-[#7C8176] hover:bg-[#F3F4EF] hover:text-[#141613]'
                                  }`}
                                >
                                  {h.label}
                                </Link>
                              </li>
                            );
                          })}
                        </ul>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>

        <div className="m-3 mt-0 flex items-center gap-2.5 rounded-2xl bg-[#F6F7F2] p-2.5">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[#C6F36B] text-xs font-semibold text-[#141613]">{inicial}</span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[13px] font-medium text-[#141613]">{email}</span>
            <span className="block text-[11px] text-[#A3A79C]">Equipo Natural Lodge</span>
          </span>
          <button
            type="button"
            onClick={salir}
            aria-label="Salir"
            title="Salir"
            className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-[#7C8176] transition hover:bg-white hover:text-[#141613]"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </aside>
  );
}

function ListaAvisos({ conteos, avisos, onIr, onLeerTodo }: { conteos: Conteos; avisos: AvisoPanel[]; onIr: () => void; onLeerTodo: () => void }) {
  const lista = avisosPendientes(conteos);
  if (!lista.length && !avisos.length) {
    return <p className="px-3 py-6 text-center text-[13px] text-[#A3A79C]">Todo al día. No hay nada pendiente.</p>;
  }
  return (
    <div>
      {lista.map((a) => {
        const I = a.icono;
        return (
          <Link key={a.texto} role="menuitem" href={a.to} onClick={onIr} className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-[13px] text-[#3D4238] hover:bg-[#F6F7F2]">
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-[#EEF8D6] text-[#4A6B17]">
              <I className="h-4 w-4" />
            </span>
            <span className="flex-1">
              <span className="font-semibold tabular-nums text-[#141613]">{a.n}</span> {a.texto}
            </span>
            <ChevronRight className="h-4 w-4 text-[#D2D4CC]" />
          </Link>
        );
      })}
      {avisos.length ? (
        <>
          <div className="mt-1 flex items-center justify-between border-t border-[#E6E7E0] px-3 pb-1 pt-3">
            <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#A3A79C]">Avisos</p>
            <button type="button" onClick={onLeerTodo} className="inline-flex items-center gap-1 text-[12px] font-medium text-[#4A6B17] hover:underline">
              <CheckCheck className="h-3.5 w-3.5" /> Marcar leídos
            </button>
          </div>
          {avisos.map((a) => (
            <Link key={a.id} role="menuitem" href={a.enlace ?? '/'} onClick={onIr} className="block rounded-xl px-3 py-2.5 hover:bg-[#F6F7F2]">
              <span className="flex items-center justify-between gap-2">
                <span className="truncate text-[13px] font-semibold text-[#141613]">{a.titulo}</span>
                <span className="shrink-0 text-[11px] text-[#A3A79C]">{fechaRelativa(a.created_at)}</span>
              </span>
              {a.cuerpo ? <span className="mt-0.5 line-clamp-2 block text-[12px] text-[#7C8176]">{a.cuerpo}</span> : null}
            </Link>
          ))}
        </>
      ) : null}
    </div>
  );
}

async function leerTodos(recargar: () => void) {
  await fetch('/api/panel/conteos', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ todos: true }) }).catch(() => {});
  recargar();
}

function BarraSuperior({ conteos, avisos, ruta, recargar }: { conteos: Conteos; avisos: AvisoPanel[]; ruta: string; recargar: () => void }) {
  const activo = itemActivo(ruta);
  const seccion = activo ? seccionDe(activo) : null;
  const [abierto, setAbierto] = useState(false);
  const caja = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!abierto) return;
    const fuera = (e: MouseEvent) => {
      if (caja.current && !caja.current.contains(e.target as Node)) setAbierto(false);
    };
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setAbierto(false);
    document.addEventListener('mousedown', fuera);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', fuera);
      document.removeEventListener('keydown', esc);
    };
  }, [abierto]);

  const total = totalUrgente(conteos, avisos);
  const subpagina = !!activo && !activo.exacto && ruta.split('/').length > activo.ruta.split('/').length && !activo.hijos;

  return (
    <div className="sticky top-0 z-20 hidden pb-2 pt-4 lg:block">
      <div className="flex h-14 items-center gap-3 rounded-[20px] bg-white/80 px-5 shadow-[0_1px_2px_rgba(20,28,16,0.04)] ring-1 ring-black/[0.04] backdrop-blur">
        <nav aria-label="Ubicación" className="flex min-w-0 flex-1 items-center gap-1.5 text-[13px]">
          <Link href="/" className="text-[#A3A79C] hover:text-[#141613]">
            Panel
          </Link>
          {seccion ? (
            <>
              <ChevronRight className="h-3.5 w-3.5 text-[#D2D4CC]" aria-hidden />
              <span className="text-[#A3A79C]">{seccion}</span>
            </>
          ) : null}
          {activo && activo.id !== 'inicio' ? (
            <>
              <ChevronRight className="h-3.5 w-3.5 text-[#D2D4CC]" aria-hidden />
              {subpagina ? (
                <Link href={`/${activo.ruta}`} className="text-[#A3A79C] hover:text-[#141613]">
                  {activo.label}
                </Link>
              ) : (
                <span className="font-medium text-[#141613]">{activo.label}</span>
              )}
            </>
          ) : null}
          {subpagina ? (
            <>
              <ChevronRight className="h-3.5 w-3.5 text-[#D2D4CC]" aria-hidden />
              <span className="font-medium text-[#141613]">Detalle</span>
            </>
          ) : null}
        </nav>

        <div ref={caja} className="relative">
          <button
            type="button"
            onClick={() => setAbierto((v) => !v)}
            aria-expanded={abierto}
            aria-haspopup="true"
            className="inline-flex h-10 items-center gap-2 rounded-full bg-white px-3.5 text-[13px] font-medium text-[#141613] ring-1 ring-inset ring-black/[0.08] transition hover:bg-[#F6F7F2]"
          >
            <Bell className="h-4 w-4" aria-hidden />
            Avisos
            {total > 0 ? <span className="rounded-full bg-[#C6F36B] px-1.5 text-[11px] font-semibold tabular-nums">{cifra(total)}</span> : null}
          </button>
          {abierto ? (
            <div role="menu" className="absolute right-0 top-12 max-h-[70vh] w-[340px] overflow-y-auto rounded-2xl bg-white p-2 shadow-[0_24px_60px_-20px_rgba(20,28,16,0.35)] ring-1 ring-black/[0.06]">
              <ListaAvisos conteos={conteos} avisos={avisos} onIr={() => setAbierto(false)} onLeerTodo={() => leerTodos(recargar)} />
            </div>
          ) : null}
        </div>

        <Link href="/contactos?nuevo=1" className={BOTON_OSCURO}>
          <Plus className="h-4 w-4" aria-hidden />
          Nuevo contacto
        </Link>
      </div>
    </div>
  );
}

// ── Teléfono ─────────────────────────────────────────────────────

const BARRA: { id: IdBarra; label: string; ruta: string; icono: LucideIcon }[] = [
  { id: 'inicio', label: 'Inicio', ruta: '', icono: LayoutGrid },
  { id: 'bandeja', label: 'Bandeja', ruta: 'bandeja', icono: Inbox },
  { id: 'contactos', label: 'Contactos', ruta: 'contactos', icono: Users },
  { id: 'reservas', label: 'Reservas', ruta: 'reservas', icono: BedDouble },
  { id: 'mas', label: 'Más', ruta: 'mas', icono: Menu },
];

function EncabezadoTelefono({ email, conteos }: { email: string; conteos: Conteos }) {
  const { avisos, recargar } = usePanel();
  const [abierto, setAbierto] = useState(false);
  const total = totalUrgente(conteos, avisos);
  const inicial = email.charAt(0).toUpperCase() || '?';

  return (
    <header className="sticky top-0 z-20 border-b border-[#E9ECE3] bg-white/95 pt-[env(safe-area-inset-top)] backdrop-blur lg:hidden">
      <div className="mx-auto flex h-[68px] max-w-3xl items-center justify-between gap-3 px-4 min-[381px]:px-5 sm:px-6">
        <Link href="/" className="flex min-h-11 min-w-0 items-center gap-[9px]" aria-label="Natural Lodge: ir al inicio">
          <MarcaLodge className="h-[34px] w-[34px] !rounded-[11px]" />
          <span className="min-w-0 leading-tight">
            <span className="block text-[16px] font-semibold tracking-[-0.03em] text-[#151914]">Natural Lodge</span>
            <span className="block text-[11px] text-[#6F7568]">Caño Negro · CRM</span>
          </span>
        </Link>
        <div className="flex shrink-0 items-center gap-2">
          <button type="button" onClick={() => setAbierto(true)} aria-label={total ? `Avisos: ${total} pendientes` : 'Avisos: nada pendiente'} className={M_BOTON_ICONO}>
            <Bell className="h-[19px] w-[19px]" strokeWidth={1.7} aria-hidden />
            {total > 0 ? <span aria-hidden className="absolute right-[10px] top-[9px] h-[7px] w-[7px] rounded-full border border-white bg-[#C2F567]" /> : null}
          </button>
          <Link href="/mas" aria-label="Menú y perfil" className="grid h-11 w-11 place-items-center">
            <span aria-hidden className="grid h-9 w-9 place-items-center rounded-full bg-[#C2F567] text-[12px] font-semibold text-[#18361C]">
              {inicial}
            </span>
          </Link>
        </div>
      </div>

      <Hoja abierta={abierto} onCerrar={() => setAbierto(false)} titulo="Requieren atención" descripcion="Pendientes del CRM, las redes y el bot">
        <ListaAvisos conteos={conteos} avisos={avisos} onIr={() => setAbierto(false)} onLeerTodo={() => leerTodos(recargar)} />
        <Link href="/bandeja" onClick={() => setAbierto(false)} className={`mt-4 w-full ${M_BOTON_OSCURO}`}>
          Abrir la bandeja
        </Link>
      </Hoja>
    </header>
  );
}

function BarraInferior({ conteos, ruta }: { conteos: Conteos; ruta: string }) {
  const activo = destinoBarra(ruta);
  return (
    <nav aria-label="Navegación principal" className="fixed inset-x-0 bottom-0 z-20 border-t border-[#E9ECE3] bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden">
      <ul className="mx-auto grid h-[68px] max-w-3xl grid-cols-5 px-1.5">
        {BARRA.map((b) => {
          const esActivo = activo === b.id || (b.id === 'mas' && ruta === 'mas');
          const I = b.icono;
          const n = b.id === 'bandeja' ? conteos.bandeja : 0;
          return (
            <li key={b.id} className="min-w-0">
              <Link
                href={`/${b.ruta}`}
                aria-current={esActivo ? 'page' : undefined}
                aria-label={n ? `${b.label}, ${n} sin responder` : undefined}
                className={`relative flex h-full flex-col items-center justify-center gap-1 text-[10px] min-[381px]:text-[10.5px] ${esActivo ? 'font-semibold text-[#151914]' : 'text-[#6F7568]'}`}
              >
                <span className={`grid h-7 w-[42px] place-items-center rounded-[10px] ${esActivo ? 'bg-[#141813] text-[#C2F567]' : ''}`}>
                  <I className="h-[19px] w-[19px]" strokeWidth={1.7} aria-hidden />
                </span>
                <span className="max-w-full truncate px-0.5">{b.label}</span>
                {n > 0 ? (
                  <span
                    aria-hidden
                    className="absolute left-[calc(50%+6px)] top-[7px] grid h-[17px] min-w-[17px] place-items-center rounded-full border-2 border-white bg-[#C2F567] px-1 text-[9px] font-semibold leading-none tabular-nums text-[#24391B]"
                  >
                    {cifra(n)}
                  </span>
                ) : null}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

function VolverAMas() {
  return (
    <Link href="/mas" className="-mt-1 mb-2 inline-flex min-h-[38px] items-center gap-1 text-[12.5px] text-[#6F7568] lg:hidden">
      <ChevronLeft className="h-4 w-4" aria-hidden />
      Más
    </Link>
  );
}

/** Pantalla "Más" del teléfono: todo lo que no está en la barra inferior, y la cuenta. */
export function MenuMas() {
  const { conteos, email } = usePanel();
  const inicial = email.charAt(0).toUpperCase() || '?';
  const secciones = SECCIONES_MENU.map((s) => ({
    ...s,
    items: s.items.filter((it) => !(IDS_BARRA_INFERIOR as readonly string[]).includes(it.id)),
  })).filter((s) => s.items.length);

  return (
    <div className="lg:mx-auto lg:max-w-2xl">
      <EncabezadoMovil titulo="Más" bajada="Todas tus herramientas" />
      <h1 className="mb-6 hidden text-[40px] font-semibold tracking-[-0.04em] text-[#141613] lg:block">Más</h1>
      <div className="space-y-5">
        {secciones.map((s) => (
          <section key={s.titulo ?? 'inicio'} aria-label={s.titulo ?? undefined}>
            {s.titulo ? <h2 className={`mb-2 px-1 ${M_ETIQUETA}`}>{s.titulo}</h2> : null}
            <ul className={M_LISTA}>
              {s.items.map((it) => {
                const I = it.icono;
                const n = it.conteo ? conteos[it.conteo] : 0;
                return (
                  <li key={it.id}>
                    <Link href={`/${it.ruta}`} className="flex min-h-[59px] items-center gap-3 py-2.5">
                      <span className={`grid h-[35px] w-[35px] shrink-0 place-items-center rounded-xl bg-[#F4F5EF] ${it.pronto ? 'text-[#9DA295]' : 'text-[#6F7568]'}`}>
                        <I className="h-[18px] w-[18px]" strokeWidth={1.7} aria-hidden />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className={`block text-[13.5px] font-semibold ${it.pronto ? 'text-[#6F7568]' : 'text-[#151914]'}`}>{it.label}</span>
                        <span className="mt-px block truncate text-[12px] text-[#6F7568]">{it.descripcion}</span>
                      </span>
                      {it.pronto ? (
                        <ChipPronto />
                      ) : n > 0 ? (
                        <span className="rounded-full bg-[#C2F567] px-2 py-0.5 text-[11px] font-semibold tabular-nums text-[#24391B]">{cifra(n)}</span>
                      ) : null}
                      <ChevronRight className="h-[15px] w-[15px] shrink-0 text-[#9DA295]" aria-hidden />
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}

        <section aria-label="Tu cuenta" className={`${M_PANEL} flex items-center gap-3`}>
          <span aria-hidden className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[#C2F567] text-[12px] font-semibold text-[#18361C]">
            {inicial}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[14px] font-semibold text-[#151914]">{email}</span>
            <span className="block text-[11.5px] text-[#6F7568]">Equipo · Natural Lodge Caño Negro</span>
          </span>
          <button type="button" onClick={salir} className={`${M_BOTON_ICONO} !rounded-[13px]`} aria-label="Salir">
            <LogOut className="h-[18px] w-[18px]" strokeWidth={1.7} aria-hidden />
          </button>
        </section>
      </div>
    </div>
  );
}
