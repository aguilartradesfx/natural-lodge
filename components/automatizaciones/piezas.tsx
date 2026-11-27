'use client';

import Link from 'next/link';
import {
  AlertTriangle,
  Bell,
  Bot,
  CalendarCheck,
  CheckSquare,
  ClipboardList,
  Clock,
  Columns3,
  Hand,
  Loader2,
  Mail,
  MessageCircle,
  Megaphone,
  Tag,
  Users,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import type { Bloqueo, PasoFlujo, TipoPaso } from '@/lib/automatizaciones/catalogo';
import { ChipEstado } from '@/components/panel/disenio';

// Piezas de /automatizaciones: interruptor, flujo vertical (disparador → acciones), chip de
// estado y la caja de bloqueos. Mismo lenguaje que el resto del panel (EcoViva).

export const ICONO_PASO: Record<TipoPaso, LucideIcon> = {
  correo: Mail,
  whatsapp: MessageCircle,
  notificar: Bell,
  etiqueta: Tag,
  oportunidad: Columns3,
  tarea: CheckSquare,
  esperar: Clock,
  detener: Hand,
  bot: Bot,
  registro: ClipboardList,
};

export const ICONO_CATEGORIA: Record<string, LucideIcon> = {
  reservas: CalendarCheck,
  prospeccion: Megaphone,
  redes: MessageCircle,
  bot: Bot,
  equipo: Users,
  general: Zap,
};

/** Interruptor accesible (role="switch"). */
export function Interruptor({
  encendido,
  onCambiar,
  etiqueta,
  ocupado = false,
  deshabilitado = false,
}: {
  encendido: boolean;
  onCambiar: (v: boolean) => void;
  etiqueta: string;
  ocupado?: boolean;
  deshabilitado?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={encendido}
      aria-label={etiqueta}
      disabled={ocupado || deshabilitado}
      onClick={() => onCambiar(!encendido)}
      className="relative inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-[#4D6E16] focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60 lg:min-h-0 lg:min-w-0"
    >
      <span aria-hidden className={`flex h-7 w-12 items-center rounded-full p-1 transition ${encendido ? 'justify-end bg-[#C6F36B]' : 'justify-start bg-[#E6E7E0]'}`}>
        <span className="grid h-5 w-5 place-items-center rounded-full bg-white shadow-[0_1px_3px_rgba(0,0,0,0.25)]">
          {ocupado ? <Loader2 className="h-3 w-3 animate-spin text-[#7C8176]" /> : null}
        </span>
      </span>
    </button>
  );
}

/** Flujo vertical: el disparador arriba y cada acción debajo, unidos por una línea. */
export function Flujo({ disparador, pasos, grande = false }: { disparador: string; pasos: PasoFlujo[]; grande?: boolean }) {
  const tile = grande ? 'h-9 w-9 rounded-[12px]' : 'h-7 w-7 rounded-[9px]';
  const icono = grande ? 'h-[18px] w-[18px]' : 'h-3.5 w-3.5';
  const texto = grande ? 'text-[14px]' : 'text-[13px]';
  const filas = [{ tipo: 'disparador' as const, texto: disparador, detalle: undefined as string | undefined }, ...pasos];
  return (
    <ol className="relative">
      {filas.map((p, i) => {
        const Icono = p.tipo === 'disparador' ? Zap : ICONO_PASO[p.tipo];
        const ultimo = i === filas.length - 1;
        return (
          <li key={`${p.tipo}-${i}`} className={`relative flex gap-3 ${ultimo ? '' : grande ? 'pb-4' : 'pb-2.5'}`}>
            {!ultimo ? (
              <span aria-hidden className={`absolute w-px bg-[#E2E4DC] ${grande ? 'left-[18px] top-9 bottom-0' : 'left-[14px] top-7 bottom-0'}`} />
            ) : null}
            <span
              className={`relative grid shrink-0 place-items-center ${tile} ${
                p.tipo === 'disparador' ? 'bg-[#141613] text-[#C6F36B]' : p.tipo === 'esperar' ? 'bg-[#F0F1EC] text-[#7C8176]' : 'bg-[#EEF8D6] text-[#4A6B17]'
              }`}
            >
              <Icono className={icono} aria-hidden />
            </span>
            <span className={`min-w-0 ${grande ? 'pt-1.5' : 'pt-1'}`}>
              {p.tipo === 'disparador' ? <span className="block text-[10.5px] font-semibold uppercase tracking-[0.12em] text-[#A3A79C]">Cuando</span> : null}
              <span className={`block leading-snug text-[#141613] ${texto} ${p.tipo === 'disparador' ? 'font-medium' : ''}`}>{p.texto}</span>
              {p.detalle ? <span className="block truncate text-[12px] leading-snug text-[#7C8176]">{p.detalle}</span> : null}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

export interface EstadoTarjeta {
  activa: boolean;
  activaSiempre: boolean;
  gestionadaEn: { ruta: string; etiqueta: string } | null;
}

export function ChipAutomatizacion({ t, className = '' }: { t: EstadoTarjeta; className?: string }) {
  if (t.gestionadaEn) return <ChipEstado tono="gris" punto={false} className={className}>En {t.gestionadaEn.etiqueta}</ChipEstado>;
  if (t.activaSiempre) return <ChipEstado tono="cielo" className={className}>Siempre encendida</ChipEstado>;
  return t.activa ? <ChipEstado tono="lima" className={className}>Encendida</ChipEstado> : <ChipEstado tono="gris" className={className}>Apagada</ChipEstado>;
}

/** Lo que impide que corra, en ámbar, con enlace para resolverlo. */
export function CajaBloqueos({ bloqueos, className = '' }: { bloqueos: Bloqueo[]; className?: string }) {
  if (!bloqueos.length) return null;
  return (
    <div className={`flex gap-2.5 rounded-[14px] bg-[#FDF1DC] px-3 py-2.5 text-[12.5px] text-[#8A5300] ${className}`}>
      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
      <ul className="min-w-0 space-y-0.5">
        {bloqueos.map((b) => (
          <li key={b.texto} className="leading-snug">
            {b.texto}
            {b.enlace ? (
              <>
                {' · '}
                <Link href={b.enlace} className="font-semibold underline-offset-2 hover:underline">
                  {b.enlace === '/conexiones' ? 'Conectar' : 'Resolver'}
                </Link>
              </>
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** "12 ejecuciones · última hace 3 h". */
export function textoEstadisticas(ejecuciones: number, ultima: string | null, relativa: (iso: string) => string): string {
  if (!ejecuciones) return 'Todavía no ha corrido';
  return `${new Intl.NumberFormat('es-CR').format(ejecuciones)} ${ejecuciones === 1 ? 'vez' : 'veces'}${ultima ? ` · última ${relativa(ultima)}` : ''}`;
}
