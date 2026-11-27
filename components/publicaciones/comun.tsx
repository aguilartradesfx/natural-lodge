'use client';

import { ChipEstado, type Tono } from '@/components/panel/disenio';
import { ETIQUETA_ESTADO, type EstadoPublicacion } from '@/lib/redes/estado';
import { infoRed } from '@/components/redes/comun';
import type { Medio, OpcionesPublicacion, RedPublicable } from '@/lib/redes/payload';

// Piezas compartidas de Publicaciones: colores de estado, íconos de red en fila y el tipo de
// lo que se edita en el compositor.

export const TONO_ESTADO: Record<EstadoPublicacion, Tono> = {
  borrador: 'gris',
  programada: 'lima',
  publicando: 'ambar',
  publicada: 'cielo',
  parcial: 'ambar',
  fallida: 'rojo',
  cancelada: 'gris',
};

export function ChipPublicacion({ estado, className = '' }: { estado: EstadoPublicacion; className?: string }) {
  return (
    <ChipEstado tono={TONO_ESTADO[estado]} className={className}>
      {estado === 'publicando' ? 'Publicando…' : ETIQUETA_ESTADO[estado]}
    </ChipEstado>
  );
}

/** Íconos de las redes de una publicación, en fila. */
export function RedesEnFila({ plataformas, tam = 'sm' }: { plataformas: string[]; tam?: 'xs' | 'sm' }) {
  const caja = tam === 'xs' ? 'h-4 w-4' : 'h-6 w-6';
  const icono = tam === 'xs' ? 'h-2.5 w-2.5' : 'h-3 w-3';
  return (
    <span className="inline-flex shrink-0 items-center -space-x-1">
      {plataformas.map((p) => {
        const info = infoRed(p);
        return (
          <span key={p} title={info.label} className={`grid place-items-center rounded-full text-white ring-2 ring-white ${caja}`} style={{ background: info.color }}>
            <info.Icono className={icono} />
          </span>
        );
      })}
    </span>
  );
}

/** Un archivo en el compositor: ya subido (url) o subiendo (progreso). */
export interface MedioLocal extends Medio {
  clave: string;
  /** Vista local (object URL) mientras se sube, para no esperar a la red. */
  vista?: string;
  /** 0–100 mientras se sube; undefined cuando terminó. */
  progreso?: number;
  error?: string;
  /** Subido en esta sesión del compositor (si se descarta, se borra del bucket). */
  nuevo?: boolean;
}

export interface EstadoCompositor {
  id: string | null;
  estadoOriginal: EstadoPublicacion | null;
  contenido: string;
  /** Ids de cuentas de Zernio elegidas. */
  cuentas: { plataforma: RedPublicable; cuentaId: string }[];
  medios: MedioLocal[];
  tipoInstagram: NonNullable<NonNullable<OpcionesPublicacion['instagram']>['tipo']>;
  colaboradores: string;
  compartirEnFeed: boolean;
  primerComentario: string;
  fecha: string;
  hora: string;
}

export function urlMedio(m: MedioLocal | Medio): string {
  return (m as MedioLocal).vista ?? m.url;
}
