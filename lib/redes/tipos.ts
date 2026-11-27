// Tipos de Redes y Publicaciones que comparten el servidor y el panel.

import type { EstadoPublicacion, Resultados } from './estado';
import type { CuentaDestino, DatosPublicacion, Medio, OpcionesPublicacion, RedPublicable } from './payload';

/** Fila de redes_publicaciones (supabase/migrations/20261111010000_redes_y_resenas.sql). */
export interface FilaPublicacion {
  id: string;
  titulo: string | null;
  contenido: string;
  plataformas: string[];
  /** [{ platform, accountId }] como lo guarda la tabla. */
  cuentas: { platform: string; accountId: string }[];
  medios: Medio[];
  opciones: OpcionesPublicacion;
  estado: EstadoPublicacion;
  programada_para: string | null;
  publicada_at: string | null;
  zernio_post_id: string | null;
  resultados: Resultados;
  error: string | null;
  creada_por: string | null;
  created_at: string;
  updated_at: string;
}

export function datosDeFila(f: Pick<FilaPublicacion, 'contenido' | 'cuentas' | 'medios' | 'opciones'>): DatosPublicacion {
  return {
    contenido: f.contenido ?? '',
    cuentas: (f.cuentas ?? []).map((c) => ({ plataforma: c.platform as RedPublicable, cuentaId: c.accountId })),
    medios: f.medios ?? [],
    opciones: f.opciones ?? {},
  };
}

export function cuentasParaFila(cuentas: CuentaDestino[]): { platform: string; accountId: string }[] {
  return cuentas.map((c) => ({ platform: c.plataforma, accountId: c.cuentaId }));
}

/** Cuenta conectada tal como la necesita el panel (sin el objeto crudo de Zernio). */
export interface CuentaRed {
  id: string;
  plataforma: string;
  usuario: string | null;
  nombre: string | null;
  foto: string | null;
  url: string | null;
  activa: boolean;
  seguidores: number | null;
  necesitaReconexion: boolean;
  telefono: string | null;
}

/** Algo que se pinta en el calendario y en la lista de Publicaciones. */
export interface ItemCalendario {
  /** id de la fila, "z:<postId>" (post de Zernio creado en otro lado) o "r:<id>" (publicado directo en la red). */
  id: string;
  origen: 'panel' | 'zernio' | 'red';
  estado: EstadoPublicacion;
  /** Hora programada o de publicación (ISO). */
  fecha: string | null;
  contenido: string;
  plataformas: string[];
  miniatura: string | null;
  /** Instagram: FEED / REELS / STORY, para el ícono. */
  formato: string | null;
  resultados: Resultados;
  error: string | null;
  zernioPostId: string | null;
  /** Solo origen "panel": la fila completa para editar o duplicar. */
  fila: FilaPublicacion | null;
  /** Solo origen "red": métricas de la publicación. */
  metricas: MetricasPost | null;
}

export interface MetricasPost {
  impresiones: number;
  alcance: number;
  vistas: number;
  meGusta: number;
  comentarios: number;
  compartidos: number;
  guardados: number;
  clics: number;
  interaccion: number;
}

/** Publicación con sus métricas (GET /v1/analytics), para "mejores" y "últimas". */
export interface PostConMetricas {
  id: string;
  /** Id del post en Zernio cuando se publicó por Zernio (latePostId); null si se publicó directo en la red. */
  postZernioId: string | null;
  plataforma: string;
  contenido: string;
  publicadaAt: string | null;
  url: string | null;
  miniatura: string | null;
  tipoMedio: string | null;
  formato: string | null;
  metricas: MetricasPost;
}
