'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { Loader2, RefreshCw, X as IconoCerrar } from 'lucide-react';
import type { Contacto, TipoActividad, TipoContacto } from '@/lib/crm/tipos';
import { ORIGENES } from '@/lib/crm/tipos';

// Piezas compartidas por todas las pantallas del panel: etiquetas, colores, formatos,
// hojas de diálogo, campos y avisos. Portadas del CRM de EcoViva (crm/comun.tsx) y
// adaptadas al lodge. Una sola definición para que un "Huésped" se vea igual en la
// lista, la ficha, el pipeline y la bandeja.

const TZ = 'America/Costa_Rica';

export const TIPO_CONTACTO: Record<TipoContacto, { label: string; chip: string }> = {
  huesped: { label: 'Huésped', chip: 'bg-[#EEF8D6] text-[#4A6B17]' },
  prospecto: { label: 'Prospecto', chip: 'bg-[#E7F0F6] text-[#2F5D7C]' },
  agencia: { label: 'Agencia', chip: 'bg-[#FDF1DC] text-[#8A5300]' },
  proveedor: { label: 'Proveedor', chip: 'bg-[#F0F1EC] text-[#7C8176]' },
  otro: { label: 'Otro', chip: 'bg-[#F0F1EC] text-[#7C8176]' },
};

export function origenLabel(origen: string | null | undefined): string {
  if (!origen) return '—';
  return ORIGENES[origen] ?? origen.replace(/_/g, ' ');
}

export const TIPO_ACTIVIDAD_LABEL: Record<TipoActividad | 'bot', string> = {
  nota: 'Nota',
  llamada: 'Llamada',
  whatsapp: 'WhatsApp',
  instagram: 'Instagram',
  messenger: 'Messenger',
  sms: 'SMS',
  correo: 'Correo',
  comentario: 'Comentario',
  resena: 'Reseña',
  reserva: 'Reserva',
  cita: 'Cita',
  formulario: 'Formulario',
  cambio_etapa: 'Cambio de etapa',
  tarea: 'Tarea',
  automatizacion: 'Automatización',
  sistema: 'Sistema',
  bot: 'Asistente IA',
};

type ConNombre = Pick<Contacto, 'nombre' | 'apellidos'> & Partial<Pick<Contacto, 'telefono' | 'email' | 'empresa'>>;

export function nombreCompleto(c: ConNombre): string {
  const n = [c.nombre, c.apellidos].filter(Boolean).join(' ').trim();
  return n || c.empresa || formatoTelefono(c.telefono) || c.email || 'Sin nombre';
}

export function iniciales(c: ConNombre): string {
  const a = (c.nombre ?? '').trim().charAt(0);
  const b = (c.apellidos ?? '').trim().charAt(0);
  const r = (a + b).toUpperCase();
  if (r) return r;
  return (c.empresa ?? c.email ?? '?').trim().charAt(0).toUpperCase() || '?';
}

/** "+50685470437" → "+506 8547 0437"; "+14165551234" → "+1 416 555 1234". */
export function formatoTelefono(tel: string | null | undefined): string {
  if (!tel) return '';
  const cr = /^\+506(\d{4})(\d{4})$/.exec(tel);
  if (cr) return `+506 ${cr[1]} ${cr[2]}`;
  const na = /^\+1(\d{3})(\d{3})(\d{4})$/.exec(tel);
  if (na) return `+1 ${na[1]} ${na[2]} ${na[3]}`;
  return tel;
}

export function telUrl(tel: string): string {
  return `tel:${tel}`;
}

export function whatsappUrl(tel: string, texto?: string): string {
  const n = tel.replace(/\D/g, '');
  return `https://wa.me/${n}${texto ? `?text=${encodeURIComponent(texto)}` : ''}`;
}

/** "ahora", "hace 5 min", "hace 3 h", "hoy 9:10 a. m.", "ayer", "lun 3 nov", "3 nov 2025". */
export function fechaRelativa(iso: string | null | undefined, ahora = new Date()): string {
  if (!iso) return '—';
  const t = new Date(iso);
  const seg = Math.round((ahora.getTime() - t.getTime()) / 1000);
  if (seg < 60 && seg > -60) return 'ahora';
  if (seg > 0 && seg < 3600) return `hace ${Math.round(seg / 60)} min`;
  if (seg > 0 && seg < 6 * 3600) return `hace ${Math.round(seg / 3600)} h`;
  const dia = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(d);
  const hoy = dia(ahora);
  const ayer = dia(new Date(ahora.getTime() - 86_400_000));
  const manana = dia(new Date(ahora.getTime() + 86_400_000));
  const k = dia(t);
  if (k === hoy) return `hoy ${horaCorta(iso)}`;
  if (k === ayer) return 'ayer';
  if (k === manana) return `mañana ${horaCorta(iso)}`;
  const mismoAnio = k.slice(0, 4) === hoy.slice(0, 4);
  return new Intl.DateTimeFormat('es-CR', {
    timeZone: TZ,
    day: 'numeric',
    month: 'short',
    ...(mismoAnio ? { weekday: 'short' } : { year: 'numeric' }),
  })
    .format(t)
    .replace(/\./g, '');
}

export function horaCorta(iso: string): string {
  return new Intl.DateTimeFormat('es-CR', { timeZone: TZ, hour: 'numeric', minute: '2-digit', hour12: true })
    .format(new Date(iso))
    .replace(/\s?a\.\s?m\./i, ' a. m.')
    .replace(/\s?p\.\s?m\./i, ' p. m.');
}

/** "sáb 8 nov, 10:00 a. m." */
export function fechaHora(iso: string): string {
  const f = new Intl.DateTimeFormat('es-CR', { timeZone: TZ, weekday: 'short', day: 'numeric', month: 'short' })
    .format(new Date(iso))
    .replace(/\./g, '');
  return `${f}, ${horaCorta(iso)}`;
}

/** "8 nov 2026" (fechas sin hora: check-in, check-out). */
export function fechaCorta(iso: string | null | undefined): string {
  if (!iso) return '—';
  return new Intl.DateTimeFormat('es-CR', { timeZone: TZ, day: 'numeric', month: 'short', year: 'numeric' })
    .format(new Date(iso))
    .replace(/\./g, '');
}

/** Monto con su moneda (USD por defecto, la del lodge). */
export function dinero(valor: number | null | undefined, moneda = 'USD'): string {
  if (valor === null || valor === undefined) return '';
  try {
    return new Intl.NumberFormat('es-CR', { style: 'currency', currency: moneda || 'USD', maximumFractionDigits: 0 }).format(valor);
  } catch {
    return new Intl.NumberFormat('es-CR', { maximumFractionDigits: 0 }).format(valor);
  }
}

export function ChipTipo({ tipo, className = '' }: { tipo: TipoContacto; className?: string }) {
  const t = TIPO_CONTACTO[tipo] ?? TIPO_CONTACTO.otro;
  return (
    <span className={`inline-flex h-6 shrink-0 items-center whitespace-nowrap rounded-full px-2.5 text-[12px] font-medium ${t.chip} ${className}`}>
      {t.label}
    </span>
  );
}

export function ChipSuave({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <span className={`inline-flex items-center whitespace-nowrap rounded-full bg-[#F0F1EC] px-2 py-0.5 text-[11px] font-medium text-[#3D4238] ${className}`}>
      {children}
    </span>
  );
}

/** Avatar redondo con foto o iniciales. Si la foto no carga (las de Instagram vencen), iniciales. */
export function Avatar({ c, foto, tam = 36, className = '' }: { c: ConNombre; foto?: string | null; tam?: number; className?: string }) {
  const [rota, setRota] = useState(false);
  if (foto && !rota) {
    return (
      // Fotos de perfil de Instagram/Facebook: URLs externas que vencen; next/image no aporta.
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={foto}
        alt=""
        width={tam}
        height={tam}
        onError={() => setRota(true)}
        referrerPolicy="no-referrer"
        className={`shrink-0 rounded-full object-cover ${className}`}
        style={{ width: tam, height: tam }}
      />
    );
  }
  return (
    <span
      aria-hidden
      className={`grid shrink-0 place-items-center rounded-full bg-[#F0F1EC] font-semibold text-[#3D4238] ${className}`}
      style={{ width: tam, height: tam, fontSize: Math.max(10, Math.round(tam * 0.32)) }}
    >
      {iniciales(c)}
    </span>
  );
}

export function Cargando({ texto = 'Cargando…' }: { texto?: string }) {
  return (
    <div className="flex items-center justify-center gap-2 py-10 text-[13px] text-[#A3A79C]">
      <Loader2 className="h-4 w-4 animate-spin" />
      {texto}
    </div>
  );
}

export function Vacio({ texto, children, icono }: { texto: string; children?: ReactNode; icono?: ReactNode }) {
  return (
    <div className="rounded-[20px] border border-dashed border-[#E6E7E0] bg-white/60 px-4 py-10 text-center text-[13px] text-[#7C8176]">
      {icono ? <span className="mx-auto mb-3 grid h-10 w-10 place-items-center rounded-xl bg-[#F0F1EC] text-[#7C8176]">{icono}</span> : null}
      {texto}
      {children ? <div className="mt-3">{children}</div> : null}
    </div>
  );
}

export function ErrorCaja({ mensaje, onReintentar }: { mensaje: string; onReintentar?: () => void }) {
  return (
    <div role="alert" className="flex items-start justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-[13px] text-red-700">
      <span className="min-w-0">{mensaje}</span>
      {onReintentar ? (
        <button type="button" onClick={onReintentar} className="inline-flex shrink-0 items-center gap-1 rounded-lg px-2 py-1 font-medium hover:bg-red-100">
          <RefreshCw className="h-3.5 w-3.5" />
          Reintentar
        </button>
      ) : null}
    </div>
  );
}

/** Inputs: 16 px en el teléfono (iOS no hace zoom), 14 px en pantallas grandes. */
export const CLASE_INPUT =
  'w-full rounded-xl border border-[#E6E7E0] bg-white px-3 py-2 text-base text-[#141613] placeholder:text-[#A3A79C] focus:border-[#141613]/40 focus:outline-none focus:ring-2 focus:ring-[#141613]/10 max-lg:min-h-11 max-lg:py-2.5 lg:text-sm';

export const CLASE_BOTON_PRIMARIO =
  'inline-flex h-10 items-center justify-center gap-2 rounded-full bg-[#141613] px-4 text-sm font-medium text-white transition hover:bg-black disabled:cursor-not-allowed disabled:opacity-50 max-lg:min-h-11';

export const CLASE_BOTON_SECUNDARIO =
  'inline-flex h-10 items-center justify-center gap-2 rounded-full bg-white px-4 text-sm font-medium text-[#141613] ring-1 ring-inset ring-black/[0.08] transition hover:bg-[#F6F7F2] disabled:cursor-not-allowed disabled:opacity-50 max-lg:min-h-11';

/**
 * Hoja de diálogo. En el teléfono sube desde abajo (hasta el 90 % del alto, con scroll
 * por dentro); desde `sm` queda centrada. `pie` va fuera del área con scroll para que
 * los botones sigan a mano con el teclado abierto.
 */
export function Hoja({
  abierta,
  onCerrar,
  titulo,
  descripcion,
  mostrarDescripcion = false,
  pie,
  children,
  ancho = 'sm:max-w-md',
}: {
  abierta: boolean;
  onCerrar: () => void;
  titulo: ReactNode;
  descripcion: string;
  mostrarDescripcion?: boolean;
  pie?: ReactNode;
  children?: ReactNode;
  ancho?: string;
}) {
  return (
    <Dialog.Root open={abierta} onOpenChange={(o) => (!o ? onCerrar() : undefined)}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-[#141613]/40 backdrop-blur-[2px]" />
        <Dialog.Content
          className={`fixed inset-x-0 bottom-0 z-50 flex max-h-[90dvh] flex-col rounded-t-[24px] bg-white font-[family-name:var(--font-geist)] shadow-2xl focus:outline-none sm:inset-0 sm:m-auto sm:h-fit sm:max-h-[85dvh] sm:w-[calc(100%-2rem)] sm:rounded-[24px] ${ancho}`}
        >
          <div aria-hidden className="mx-auto mt-2.5 h-1 w-9 shrink-0 rounded-full bg-[#E9ECE3] sm:hidden" />
          <div className="flex items-start justify-between gap-2 pb-1 pl-[22px] pr-4 pt-2 sm:pl-6 sm:pt-4">
            <div className="min-w-0 py-2">
              <Dialog.Title className="text-[20px] font-semibold leading-snug tracking-[-0.03em] text-[#141613]">{titulo}</Dialog.Title>
              <Dialog.Description className={mostrarDescripcion ? 'mt-0.5 text-[13px] text-[#7C8176]' : 'sr-only'}>{descripcion}</Dialog.Description>
            </div>
            <Dialog.Close
              aria-label="Cerrar"
              className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-[#7C8176] ring-1 ring-inset ring-black/[0.06] transition hover:bg-[#F6F7F2] hover:text-[#141613] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#141613]/30"
            >
              <IconoCerrar className="h-[18px] w-[18px]" />
            </Dialog.Close>
          </div>
          {/* flex-auto (no flex-1): con base 0, Safari calcula el alto "fit" de la hoja sin el
              contenido y el cuerpo queda del alto de su padding (no se veían los campos). */}
          {children ? <div className="min-h-0 flex-auto overflow-y-auto overscroll-contain px-[22px] py-4 sm:px-6">{children}</div> : null}
          {pie ? (
            <div className="border-t border-[#E6E7E0] px-[22px] pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 sm:px-6 sm:pb-5">{pie}</div>
          ) : (
            <div className="pb-[env(safe-area-inset-bottom)]" />
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

/** Etiqueta chica arriba del campo y ayuda opcional abajo. El <label> envuelve al control. */
export function Campo({ label, ayuda, className = '', children }: { label: string; ayuda?: string; className?: string; children: ReactNode }) {
  return (
    <div className={`min-w-0 ${className}`}>
      <label className="block">
        <span className="mb-1.5 block text-[12px] font-medium text-[#7C8176]">{label}</span>
        {children}
      </label>
      {ayuda ? <p className="mt-1 text-[11.5px] leading-snug text-[#A3A79C]">{ayuda}</p> : null}
    </div>
  );
}

/** Mensaje para mostrar de un error. Un corte de red llega como TypeError, en inglés. */
export function mensajeError(e: unknown, porDefecto: string): string {
  if (e instanceof TypeError) return 'Sin conexión. Revisá el internet y probá de nuevo.';
  return e instanceof Error && e.message ? e.message : porDefecto;
}

/**
 * fetch a una ruta del panel: JSON de ida y vuelta, y lanza Error con el mensaje
 * del servidor ({ error }) si no es 2xx.
 */
export async function api<T = unknown>(ruta: string, init: Omit<RequestInit, 'body'> & { body?: unknown } = {}): Promise<T> {
  const { body, headers, ...resto } = init;
  const r = await fetch(ruta, {
    ...resto,
    headers: { ...(body !== undefined && !(body instanceof FormData) ? { 'Content-Type': 'application/json' } : {}), ...(headers ?? {}) },
    body: body === undefined ? undefined : body instanceof FormData ? body : JSON.stringify(body),
  });
  const texto = await r.text();
  let json: unknown = null;
  try {
    json = texto ? JSON.parse(texto) : null;
  } catch {
    /* no JSON */
  }
  if (!r.ok) {
    const msg = (json as { error?: string } | null)?.error ?? (texto.slice(0, 200) || `Error ${r.status}`);
    throw new Error(msg);
  }
  return json as T;
}

/** Pastilla de filtro: fila con `flex flex-wrap gap-1.5`. */
export function clasePastilla(activa: boolean): string {
  return `inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-[13px] font-medium transition ${
    activa ? 'bg-[#141613] text-white' : 'bg-white text-[#3D4238] ring-1 ring-inset ring-black/[0.06] hover:text-[#141613]'
  }`;
}

export function PastillasFiltro<T extends string>({
  opciones,
  valor,
  onCambiar,
  etiqueta,
  className = '',
}: {
  opciones: { id: T; label: ReactNode }[];
  valor: T;
  onCambiar: (v: T) => void;
  etiqueta: string;
  className?: string;
}) {
  return (
    <div role="group" aria-label={etiqueta} className={`-mx-4 flex items-center gap-1.5 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-0 [&::-webkit-scrollbar]:hidden ${className}`}>
      {opciones.map((o) => (
        <button key={o.id || 'todos'} type="button" aria-pressed={o.id === valor} onClick={() => onCambiar(o.id)} className={clasePastilla(o.id === valor)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export interface DatosAviso {
  /** Distinto en cada aviso: reinicia el tiempo aunque el texto se repita. */
  id: number;
  texto: string;
  tono?: 'ok' | 'error';
  accion?: { label: string; onClick: () => void };
}

/** Aviso flotante al pie ("Tarea hecha · Deshacer"). Se cierra solo. */
export function AvisoFlotante({ aviso, onCerrar }: { aviso: DatosAviso | null; onCerrar: () => void }) {
  const cerrar = useRef(onCerrar);
  useEffect(() => {
    cerrar.current = onCerrar;
  });
  useEffect(() => {
    if (!aviso) return;
    const t = window.setTimeout(() => cerrar.current(), aviso.accion ? 6000 : 4000);
    return () => window.clearTimeout(t);
  }, [aviso]);
  if (!aviso) return null;
  return (
    <div
      role={aviso.tono === 'error' ? 'alert' : 'status'}
      className={`fixed inset-x-4 bottom-[max(1rem,env(safe-area-inset-bottom))] z-50 mx-auto flex max-w-sm items-center gap-1 rounded-2xl py-1 pl-4 pr-1 text-[13px] text-white shadow-lg max-lg:bottom-[calc(84px+env(safe-area-inset-bottom))] ${
        aviso.tono === 'error' ? 'bg-red-700' : 'bg-[#141613]'
      }`}
    >
      <span className="min-w-0 flex-1 py-2">{aviso.texto}</span>
      {aviso.accion ? (
        <button type="button" onClick={aviso.accion.onClick} className="h-10 shrink-0 rounded-lg px-3 font-semibold text-[#C6F36B] transition hover:bg-white/10">
          {aviso.accion.label}
        </button>
      ) : null}
      <button type="button" onClick={onCerrar} aria-label="Cerrar aviso" className="grid h-10 w-10 shrink-0 place-items-center rounded-lg text-white/70 transition hover:bg-white/10 hover:text-white">
        <IconoCerrar className="h-4 w-4" />
      </button>
    </div>
  );
}

/** Estado de un aviso flotante: `mostrar('Guardado')`. */
export function useAviso() {
  const n = useRef(0);
  return {
    crear: (texto: string, extra: Omit<DatosAviso, 'id' | 'texto'> = {}): DatosAviso => ({ id: ++n.current, texto, ...extra }),
  };
}
