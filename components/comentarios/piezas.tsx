'use client';

import { useState, type KeyboardEvent, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { ChipEstado, type Tono } from '@/components/panel/disenio';
import type { EstadoZernio } from '@/lib/redes/comentarios-reglas';

// Piezas de "Comenta y recibe": íconos de las redes, interruptor, editor de chips y el chip
// del estado en Instagram/Facebook. Las usan también las reseñas (íconos e interruptor).

/** Glifo de Instagram (lucide ya no trae marcas). */
export function IconoInstagram({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
      <rect x="3" y="3" width="18" height="18" rx="5" />
      <circle cx="12" cy="12" r="4" />
      <circle cx="17.5" cy="6.5" r="0.6" fill="currentColor" />
    </svg>
  );
}

/** Glifo de Facebook. */
export function IconoFacebook({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden>
      <path d="M13.5 21v-7.5h2.6l.4-3h-3V8.6c0-.9.3-1.5 1.5-1.5h1.6V4.4c-.3 0-1.2-.1-2.3-.1-2.3 0-3.8 1.4-3.8 3.9v2.3H8v3h2.5V21h3z" />
    </svg>
  );
}

/** Glifo de Google (la "G" en un solo color). */
export function IconoGoogle({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden>
      <path d="M21.35 11.1H12v2.98h5.35c-.23 1.4-1.66 4.1-5.35 4.1-3.22 0-5.85-2.67-5.85-5.96S8.78 6.26 12 6.26c1.83 0 3.06.78 3.76 1.45l2.57-2.47C16.68 3.7 14.55 2.75 12 2.75 6.9 2.75 2.75 6.9 2.75 12s4.15 9.25 9.25 9.25c5.34 0 8.88-3.75 8.88-9.04 0-.6-.07-1.06-.15-1.51z" />
    </svg>
  );
}

export function IconoRed({ red, className }: { red: string; className?: string }) {
  if (red === 'instagram') return <IconoInstagram className={className} />;
  if (red === 'facebook') return <IconoFacebook className={className} />;
  if (red === 'googlebusiness' || red === 'google') return <IconoGoogle className={className} />;
  return null;
}

/** Baldosa redonda con el ícono de la red y su color. */
export function BaldosaRed({ red, tam = 28 }: { red: string; tam?: number }) {
  const estilo =
    red === 'instagram'
      ? 'bg-[linear-gradient(135deg,#F9CE34_0%,#EE2A7B_50%,#6228D7_100%)] text-white'
      : red === 'facebook'
        ? 'bg-[#1877F2] text-white'
        : 'bg-white text-[#3D4238] ring-1 ring-inset ring-black/[0.08]';
  return (
    <span className={`inline-grid shrink-0 place-items-center rounded-full ${estilo}`} style={{ width: tam, height: tam }} aria-hidden>
      <IconoRed red={red} className={tam >= 28 ? 'h-[15px] w-[15px]' : 'h-3 w-3'} />
    </span>
  );
}

/** Interruptor accesible (role="switch"). */
export function Interruptor({
  activo,
  onCambiar,
  etiqueta,
  deshabilitado,
  oscuro = false,
}: {
  activo: boolean;
  onCambiar: (v: boolean) => void;
  etiqueta: string;
  deshabilitado?: boolean;
  oscuro?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={activo}
      aria-label={etiqueta}
      disabled={deshabilitado}
      onClick={() => onCambiar(!activo)}
      className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition disabled:opacity-50 max-lg:h-8 max-lg:w-[52px] ${
        activo ? (oscuro ? 'bg-[#C6F36B]' : 'bg-[#141613]') : oscuro ? 'bg-white/20' : 'bg-[#DADCD3]'
      }`}
    >
      <span
        className={`inline-block h-5 w-5 rounded-full shadow-sm transition max-lg:h-6 max-lg:w-6 ${activo ? 'translate-x-6 max-lg:translate-x-[24px]' : 'translate-x-1'} ${
          activo && oscuro ? 'bg-[#123A2A]' : 'bg-white'
        }`}
      />
    </button>
  );
}

/** Campo de chips: Enter o coma agrega, la X quita. */
export function EditorChips({
  valores,
  onCambiar,
  placeholder,
  etiqueta,
  max = 20,
}: {
  valores: string[];
  onCambiar: (v: string[]) => void;
  placeholder: string;
  etiqueta: string;
  max?: number;
}) {
  const [texto, setTexto] = useState('');
  const agregar = (t: string) => {
    const partes = t
      .split(',')
      .map((x) => x.replace(/\s+/g, ' ').trim())
      .filter(Boolean);
    if (!partes.length) return;
    const ya = new Set(valores.map((v) => v.toLowerCase()));
    const nuevos = partes.filter((p) => !ya.has(p.toLowerCase()));
    onCambiar([...valores, ...nuevos].slice(0, max));
    setTexto('');
  };
  const tecla = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      agregar(texto);
    } else if (e.key === 'Backspace' && !texto && valores.length) {
      onCambiar(valores.slice(0, -1));
    }
  };
  return (
    <div className="flex min-h-11 flex-wrap items-center gap-1.5 rounded-xl border border-[#E6E7E0] bg-white px-2 py-1.5 focus-within:border-[#141613]/40 focus-within:ring-2 focus-within:ring-[#141613]/10">
      {valores.map((v) => (
        <span key={v} className="inline-flex h-8 items-center gap-1 rounded-full bg-[#EEF8D6] pl-3 pr-1 text-[13px] font-medium text-[#4A6B17]">
          {v}
          <button type="button" onClick={() => onCambiar(valores.filter((x) => x !== v))} aria-label={`Quitar ${v}`} className="grid h-6 w-6 place-items-center rounded-full hover:bg-[#4A6B17]/10">
            <X className="h-3.5 w-3.5" />
          </button>
        </span>
      ))}
      <input
        value={texto}
        onChange={(e) => setTexto(e.target.value)}
        onKeyDown={tecla}
        onBlur={() => agregar(texto)}
        placeholder={valores.length ? '' : placeholder}
        aria-label={etiqueta}
        className="min-w-[8rem] flex-1 bg-transparent px-1.5 py-1 text-base text-[#141613] placeholder:text-[#A3A79C] focus:outline-none lg:text-sm"
      />
    </div>
  );
}

const ESTADO_ZERNIO: Record<EstadoZernio, { tono: Tono; texto: string }> = {
  sin_activar: { tono: 'gris', texto: 'Sin activar en IG/FB' },
  activa: { tono: 'lima', texto: 'Activa en IG/FB' },
  cambios: { tono: 'ambar', texto: 'Cambios sin mandar' },
  pausada: { tono: 'gris', texto: 'Pausada en IG/FB' },
  error: { tono: 'rojo', texto: 'Error en Zernio' },
};

export function ChipZernio({ estado }: { estado: EstadoZernio }) {
  const e = ESTADO_ZERNIO[estado];
  return <ChipEstado tono={e.tono}>{e.texto}</ChipEstado>;
}

/** Bloque con título de sección dentro del editor. */
export function Seccion({ titulo, bajada, children, accion }: { titulo: string; bajada?: string; children: ReactNode; accion?: ReactNode }) {
  return (
    <section className="rounded-[19px] border border-[#E9ECE3] bg-white p-[17px] lg:rounded-[20px] lg:border-black/[0.04] lg:p-6 lg:shadow-[0_1px_2px_rgba(20,28,16,0.04),0_12px_32px_-18px_rgba(20,28,16,0.18)]">
      <div className="mb-4 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-[16px] font-semibold tracking-[-0.02em] text-[#141613] lg:text-[15px] lg:tracking-[-0.01em]">{titulo}</h2>
          {bajada ? <p className="mt-0.5 text-[12.5px] leading-snug text-[#7C8176]">{bajada}</p> : null}
        </div>
        {accion ? <div className="shrink-0">{accion}</div> : null}
      </div>
      <div className="space-y-4">{children}</div>
    </section>
  );
}
