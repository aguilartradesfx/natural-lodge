'use client';

import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode, type SVGProps } from 'react';
import {
  BedDouble,
  CalendarCheck,
  CheckSquare,
  ClipboardList,
  Flag,
  Info,
  Mail,
  MessageCircle,
  MessageSquare,
  MessageSquareText,
  Phone,
  Smartphone,
  Star,
  StickyNote,
  Workflow,
  type LucideIcon,
} from 'lucide-react';
import type { Contacto, TipoActividad } from '@/lib/crm/tipos';
import { iniciales } from '@/components/panel/comun';
import { ETIQUETA, TARJETA, TARJETA_OSCURA } from '@/components/panel/disenio';

// Piezas de las pantallas de contactos (lista, ficha) que no están en el núcleo compartido.

/** Instagram (lucide 1.x ya no trae íconos de marcas): mismo trazo que los demás. */
export function IconoInstagram(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" {...props}>
      <rect x="2.5" y="2.5" width="19" height="19" rx="5.5" />
      <circle cx="12" cy="12" r="4.2" />
      <circle cx="17.4" cy="6.6" r="0.9" fill="currentColor" stroke="none" />
    </svg>
  );
}

type Icono = LucideIcon | ((p: SVGProps<SVGSVGElement>) => ReactNode);

export const ICONO_ACTIVIDAD: Record<TipoActividad, Icono> = {
  nota: StickyNote,
  llamada: Phone,
  whatsapp: MessageCircle,
  instagram: IconoInstagram,
  messenger: MessageSquare,
  sms: Smartphone,
  correo: Mail,
  comentario: MessageSquareText,
  resena: Star,
  reserva: BedDouble,
  cita: CalendarCheck,
  formulario: ClipboardList,
  cambio_etapa: Flag,
  tarea: CheckSquare,
  automatizacion: Workflow,
  sistema: Info,
};

/**
 * Tarjeta de la ficha. Escritorio: blanca y redondeada con el título como etiqueta
 * (`oscura` = verde bosque). Teléfono: la tarjeta blanca del diseño con título de 16 px.
 */
export function Tarjeta({
  titulo,
  accion,
  children,
  className = '',
  oscura = false,
  id,
}: {
  titulo: ReactNode;
  accion?: ReactNode;
  children: ReactNode;
  className?: string;
  oscura?: boolean;
  id?: string;
}) {
  return (
    <section
      aria-labelledby={id}
      className={`rounded-[19px] border border-[#E9ECE3] bg-white ${oscura ? `${TARJETA_OSCURA} max-lg:bg-white` : TARJETA} ${className}`}
    >
      <header className="flex min-h-[52px] items-center justify-between gap-2 pl-[17px] pr-2 pt-1 lg:min-h-[56px] lg:pl-5 lg:pr-3 lg:pt-0">
        <h2
          id={id}
          className={`text-[16px]/5 font-semibold tracking-[-0.02em] text-[#151914] ${
            oscura ? 'lg:text-[11px] lg:font-semibold lg:uppercase lg:tracking-[0.14em] lg:text-white/60' : ETIQUETA
          }`}
        >
          {titulo}
        </h2>
        {accion}
      </header>
      {children}
    </section>
  );
}

/** Acción chica del encabezado de una tarjeta ("Editar", "Nueva"). */
export function BotonTarjeta({ onClick, icono: I, children, oscura = false, disabled }: { onClick: () => void; icono?: LucideIcon; children: ReactNode; oscura?: boolean; disabled?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`inline-flex h-11 items-center gap-1.5 rounded-lg px-2.5 text-[12.5px]/4 font-medium text-[#4D6E16] transition hover:bg-[#EEF8D6] disabled:opacity-50 lg:h-8 lg:rounded-full lg:px-3 lg:text-[13px] ${
        oscura ? 'lg:text-[#C6F36B] lg:hover:bg-white/10' : 'lg:text-[#4A6B17]'
      }`}
    >
      {I ? <I className="h-3.5 w-3.5" aria-hidden /> : null}
      {children}
    </button>
  );
}

/**
 * Rótulo y dato. En escritorio el par cae en la grilla de dos columnas del <dl> (el
 * <div> es `display: contents`); en el teléfono es una fila con divisor.
 */
export function Fila({ label, children, ocultarMovil = false }: { label: string; children: ReactNode; ocultarMovil?: boolean }) {
  const vacio = children === null || children === undefined || children === '' || children === false;
  return (
    <div
      className={`${ocultarMovil ? 'max-lg:hidden' : 'max-lg:flex'} max-lg:min-h-[46px] max-lg:items-center max-lg:justify-between max-lg:gap-4 max-lg:border-b max-lg:border-[#E9ECE3] max-lg:py-3 max-lg:last:border-b-0 lg:contents`}
    >
      <dt className="text-[12.5px]/4 text-[#6F7568] max-lg:shrink-0 lg:text-[13px] lg:text-[#7C8176]">{label}</dt>
      <dd className="min-w-0 break-words text-[13px] text-[#151914] max-lg:text-right max-lg:[overflow-wrap:anywhere] lg:text-[14px] lg:text-[#141613]">
        {vacio ? <span className="text-[#A3A79C]">—</span> : children}
      </dd>
    </div>
  );
}

/** Respeta los saltos de línea y recorta lo muy largo con "Ver todo". */
export function TextoLargo({ texto, lineas = 6, className = '' }: { texto: string; lineas?: number; className?: string }) {
  const largo = texto.length > 420 || texto.split('\n').length > lineas + 1;
  const [abierto, setAbierto] = useState(false);
  return (
    <div className={className}>
      <p className={`whitespace-pre-wrap break-words text-[13.5px] leading-[1.45] text-[#141613] ${largo && !abierto ? (lineas <= 4 ? 'line-clamp-4' : 'line-clamp-6') : ''}`}>{texto}</p>
      {largo ? (
        <button
          type="button"
          onClick={() => setAbierto((v) => !v)}
          aria-expanded={abierto}
          className="mt-0.5 inline-flex h-8 items-center text-[12px] font-medium text-[#4A6B17] hover:underline"
        >
          {abierto ? 'Ver menos' : 'Ver todo'}
        </button>
      ) : null}
    </div>
  );
}

/** Etiqueta del contacto como chip claro. */
export function ChipEtiqueta({ children, onQuitar, className = '' }: { children: string; onQuitar?: () => void; className?: string }) {
  return (
    <span className={`inline-flex h-6 max-w-full items-center gap-1 rounded-full bg-[#F0F1EC] pl-2.5 text-[12px] font-medium text-[#3D4238] ${onQuitar ? 'pr-1' : 'pr-2.5'} ${className}`}>
      <span className="truncate">{children}</span>
      {onQuitar ? (
        <button
          type="button"
          onClick={onQuitar}
          aria-label={`Quitar la etiqueta ${children}`}
          className="grid h-5 w-5 shrink-0 place-items-center rounded-full text-[#7C8176] transition hover:bg-white hover:text-[#C2410C]"
        >
          <svg viewBox="0 0 12 12" className="h-2.5 w-2.5" aria-hidden>
            <path d="M3 3l6 6M9 3l-6 6" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
          </svg>
        </button>
      ) : null}
    </span>
  );
}

/**
 * Avatar del contacto: la foto si carga, si no las iniciales. Las fotos de Instagram que
 * guardó GHL vencen (enlaces firmados del CDN): sin esto se vería una imagen rota.
 */
export function AvatarContacto({
  c,
  tam = 36,
  className = '',
  redondo = 'rounded-full',
}: {
  c: Pick<Contacto, 'nombre' | 'apellidos' | 'foto_url'> & Partial<Pick<Contacto, 'empresa' | 'email' | 'telefono'>>;
  tam?: number;
  className?: string;
  redondo?: string;
}) {
  const [fallo, setFallo] = useState(false);
  const img = useRef<HTMLImageElement>(null);
  // Si la imagen ya falló antes de que React se conectara (viene del servidor), onError
  // no llega: se revisa al montar.
  useEffect(() => {
    const el = img.current;
    if (el && el.complete && el.naturalWidth === 0) setFallo(true);
  }, [c.foto_url]);
  if (c.foto_url && !fallo) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        ref={img}
        src={c.foto_url}
        alt=""
        width={tam}
        height={tam}
        loading="lazy"
        referrerPolicy="no-referrer"
        onError={() => setFallo(true)}
        className={`shrink-0 object-cover ${redondo} ${className}`}
        style={{ width: tam, height: tam }}
      />
    );
  }
  return (
    <span
      aria-hidden
      className={`grid shrink-0 place-items-center bg-[#F0F1EC] font-semibold text-[#3D4238] ${redondo} ${className}`}
      style={{ width: tam, height: tam, fontSize: Math.max(10, Math.round(tam * 0.32)) }}
    >
      {iniciales(c)}
    </span>
  );
}

/** Iniciales de una persona del equipo para el avatar chico. */
export function inicialesPersona(nombre: string): string {
  const p = nombre.trim().split(/\s+/).filter(Boolean);
  return ((p[0]?.[0] ?? '') + (p[1]?.[0] ?? '')).toUpperCase() || '?';
}

export function AvatarPersona({ nombre, color, tam = 24 }: { nombre: string; color?: string | null; tam?: number }) {
  return (
    <span
      aria-hidden
      className="grid shrink-0 place-items-center rounded-full font-semibold text-[#141613]"
      style={{ width: tam, height: tam, fontSize: Math.max(9, Math.round(tam * 0.4)), background: color || '#EEF8D6' }}
    >
      {inicialesPersona(nombre)}
    </span>
  );
}

/** "septiembre 2026" (cliente desde…). */
export function mesAnio(iso: string): string {
  return new Intl.DateTimeFormat('es-CR', { timeZone: 'America/Costa_Rica', month: 'long', year: 'numeric' }).format(new Date(iso)).replace(' de ', ' ');
}

const cadaMinuto = (aviso: () => void) => {
  const t = window.setInterval(aviso, 60_000);
  return () => window.clearInterval(t);
};

/**
 * La hora actual redondeada al minuto, para decidir "vencida" o "en pausa" sin llamar
 * Date.now() en el render. `delServidor` (ms) es la hora con que se armó la página: se usa
 * al hidratar, así el servidor y el navegador muestran lo mismo.
 */
export function useAhora(delServidor: number): number {
  return useSyncExternalStore(cadaMinuto, () => Math.floor(Date.now() / 60_000) * 60_000, () => delServidor);
}

/** Clave de día en Costa Rica (AAAA-MM-DD). */
export function diaCR(d: Date | string = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Costa_Rica' }).format(typeof d === 'string' ? new Date(d) : d);
}

/** Descarga un archivo que devuelve una ruta del panel (con el error del servidor si falla). */
export async function descargar(ruta: string, nombre: string): Promise<void> {
  const r = await fetch(ruta, { cache: 'no-store' });
  if (!r.ok) {
    let msg = `Error ${r.status}`;
    try {
      msg = ((await r.json()) as { error?: string }).error ?? msg;
    } catch {
      /* no JSON */
    }
    throw new Error(msg);
  }
  const blob = await r.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = /filename="([^"]+)"/.exec(r.headers.get('Content-Disposition') ?? '')?.[1] ?? nombre;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
