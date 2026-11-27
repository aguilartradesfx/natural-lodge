'use client';

import { Loader2 } from 'lucide-react';

/**
 * Interruptor accesible (role="switch"). `tono` cambia los colores para ir sobre la
 * tarjeta verde bosque ("oscuro") o sobre blanco ("claro").
 */
export function Interruptor({
  encendido,
  onCambiar,
  etiqueta,
  ocupado = false,
  tono = 'claro',
  tam = 'normal',
}: {
  encendido: boolean;
  onCambiar: (v: boolean) => void;
  etiqueta: string;
  ocupado?: boolean;
  tono?: 'claro' | 'oscuro';
  tam?: 'normal' | 'grande';
}) {
  const fondo = encendido ? 'bg-[#C6F36B]' : tono === 'oscuro' ? 'bg-white/20' : 'bg-[#E6E7E0]';
  const ancho = tam === 'grande' ? 'h-8 w-[52px]' : 'h-7 w-12';
  const perilla = tam === 'grande' ? 'h-6 w-6' : 'h-5 w-5';
  return (
    <button
      type="button"
      role="switch"
      aria-checked={encendido}
      aria-label={etiqueta}
      disabled={ocupado}
      onClick={() => onCambiar(!encendido)}
      className={`relative inline-flex shrink-0 items-center rounded-full p-1 transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[#4D6E16] focus-visible:ring-offset-2 disabled:opacity-60 max-lg:min-h-11 max-lg:min-w-11 max-lg:justify-center ${tono === 'oscuro' ? 'focus-visible:ring-offset-[#123A2A]' : ''}`}
    >
      <span aria-hidden className={`flex items-center rounded-full p-1 transition ${ancho} ${fondo} ${encendido ? 'justify-end' : 'justify-start'}`}>
        <span className={`grid place-items-center rounded-full bg-white shadow-[0_1px_3px_rgba(0,0,0,0.25)] ${perilla}`}>
          {ocupado ? <Loader2 className="h-3 w-3 animate-spin text-[#7C8176]" /> : null}
        </span>
      </span>
    </button>
  );
}
