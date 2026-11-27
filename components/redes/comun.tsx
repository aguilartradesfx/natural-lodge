'use client';

import { useState, type ReactNode } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AlertTriangle, ArrowRight, Bookmark, Eye, Heart, Loader2, MessageCircle, Play, RefreshCw, Share2, type LucideIcon } from 'lucide-react';
import { Avatar, api, fechaHora, fechaRelativa, mensajeError } from '@/components/panel/comun';
import { Delta, ETIQUETA, M_TITULO, NUMERO_GRANDE, SEGMENTO_CONTENEDOR, TARJETA, TITULO_TARJETA, segmento } from '@/components/panel/disenio';
import type { CuentaRed, PostConMetricas } from '@/lib/redes/tipos';
import type { FilaConversacion } from '@/lib/redes/analiticas';
import { IconoFacebook, IconoGoogle, IconoInstagram, IconoWhatsApp, type IconoRed } from './iconos';

// Piezas compartidas de Redes (Resumen y cada canal), portadas de EcoViva
// (src/components/admin/redes/redesComun.tsx): cómo se llama y se pinta cada red,
// indicadores, periodo, estado de la cuenta, tarjetas de publicaciones y conversaciones.

export type RedPanel = 'instagram' | 'facebook' | 'whatsapp' | 'googlebusiness';

// Colores de EcoViva (validados: el azul en el medio separa el verde del magenta).
export const RED_INFO: Record<RedPanel, { label: string; color: string; Icono: IconoRed; ruta: string | null; bandeja: string | null }> = {
  instagram: { label: 'Instagram', color: '#db2777', Icono: IconoInstagram, ruta: 'instagram', bandeja: 'instagram' },
  facebook: { label: 'Facebook', color: '#2563eb', Icono: IconoFacebook, ruta: 'facebook', bandeja: 'messenger' },
  whatsapp: { label: 'WhatsApp', color: '#16a34a', Icono: IconoWhatsApp, ruta: 'whatsapp', bandeja: 'whatsapp' },
  googlebusiness: { label: 'Google Business', color: '#B4690E', Icono: IconoGoogle, ruta: null, bandeja: null },
};

export function infoRed(p: string) {
  return RED_INFO[(p in RED_INFO ? p : 'instagram') as RedPanel];
}

export const numero = new Intl.NumberFormat('es-CR');
const compactoFmt = new Intl.NumberFormat('es-CR', { notation: 'compact', maximumFractionDigits: 1 });

/** 12 345 → "12,3 mil"; los números chicos quedan enteros. */
export function compacto(n: number | null | undefined): string {
  if (n === null || n === undefined) return '—';
  return Math.abs(n) >= 10_000 ? compactoFmt.format(n) : numero.format(n);
}

export function cifra(n: number | null | undefined): string {
  return n === null || n === undefined ? '—' : numero.format(n);
}

export const PERIODOS_REDES: { dias: 7 | 30 | 90; label: string; largo: string }[] = [
  { dias: 7, label: '7 días', largo: 'Últimos 7 días' },
  { dias: 30, label: '30 días', largo: 'Últimos 30 días' },
  { dias: 90, label: '90 días', largo: 'Últimos 90 días' },
];

export function etiquetaPeriodo(dias: number): string {
  return PERIODOS_REDES.find((p) => p.dias === dias)?.largo ?? `Últimos ${dias} días`;
}

/** Periodo en el encabezado de escritorio (segmentado claro). */
export function PeriodosEscritorio({ dias, ruta }: { dias: number; ruta: string }) {
  return (
    <div role="group" aria-label="Periodo" className={SEGMENTO_CONTENEDOR}>
      {PERIODOS_REDES.map((p) => (
        <Link key={p.dias} href={`${ruta}?dias=${p.dias}`} scroll={false} aria-current={dias === p.dias ? 'true' : undefined} className={`inline-flex items-center ${segmento(dias === p.dias)}`}>
          {p.label}
        </Link>
      ))}
    </div>
  );
}

/** Periodo en el teléfono: segmentado ancho. */
export function PeriodosMovil({ dias, ruta, className = '' }: { dias: number; ruta: string; className?: string }) {
  return (
    <div role="group" aria-label="Periodo" className={`flex gap-[3px] rounded-[13px] border border-[#E9ECE3] bg-white p-1 lg:hidden ${className}`}>
      {PERIODOS_REDES.map((p) => {
        const activa = p.dias === dias;
        return (
          <Link
            key={p.dias}
            href={`${ruta}?dias=${p.dias}`}
            scroll={false}
            aria-current={activa ? 'true' : undefined}
            className={`grid min-h-[37px] min-w-0 flex-1 place-items-center truncate rounded-[10px] px-1.5 text-[12px] font-medium transition ${
              activa ? 'bg-[#141813] text-white' : 'text-[#6F7568] active:bg-[#F4F5EF]'
            }`}
          >
            {p.label}
          </Link>
        );
      })}
    </div>
  );
}

/**
 * Indicador: en el teléfono, tarjeta compacta (número de 26 px); desde lg, tarjeta grande con
 * etiqueta en mayúsculas, número de 30 px, ícono a la derecha y la variación contra el periodo
 * anterior.
 */
export function Indicador({
  etiqueta,
  valor,
  detalle,
  delta,
  icono: Icono,
  alerta = false,
  className = '',
}: {
  etiqueta: string;
  valor: number | null;
  detalle?: ReactNode;
  delta?: number | null;
  icono?: LucideIcon | IconoRed;
  alerta?: boolean;
  className?: string;
}) {
  return (
    <div className={`h-full min-w-0 rounded-[17px] border border-[#E9ECE3] bg-white p-[15px] ${TARJETA} lg:p-5 ${className}`}>
      <div className="flex items-start justify-between gap-3">
        <p className={`flex min-w-0 items-center gap-1.5 truncate text-[11px] text-[#6F7568] ${ETIQUETA}`}>
          {alerta ? <span aria-hidden className="inline-block h-1.5 w-1.5 shrink-0 rounded-full bg-[#C2410C]" /> : null}
          {etiqueta}
        </p>
        {Icono ? (
          <span aria-hidden className={`hidden h-9 w-9 shrink-0 place-items-center rounded-full lg:grid ${alerta ? 'bg-[#FFF1E8] text-[#C2410C]' : 'bg-[#F1F2EC] text-[#3D4238]'}`}>
            <Icono className="h-4 w-4" />
          </span>
        ) : null}
      </div>
      <div className="mt-1 flex flex-wrap items-baseline gap-x-2 lg:mt-3">
        <p
          className={`text-[26px] font-semibold leading-[1.2] tracking-[-0.03em] tabular-nums ${NUMERO_GRANDE} ${alerta ? 'text-[#C2410C] lg:text-[#C2410C]' : 'text-[#151914]'}`}
        >
          {valor === null ? '—' : compacto(valor)}
        </p>
        {delta !== undefined && delta !== null ? <Delta valor={delta} /> : null}
      </div>
      {detalle ? <p className="mt-0.5 truncate text-[11.5px] text-[#6F7568] lg:mt-2 lg:text-[12px] lg:text-[#7C8176]">{detalle}</p> : null}
    </div>
  );
}

/** Estado de la cuenta en Zernio. */
export function ChipCuenta({ cuenta, corto = false }: { cuenta?: CuentaRed | null; corto?: boolean }) {
  const t = !cuenta
    ? { texto: 'Sin conectar', caja: 'bg-[#F1F2EC] text-[#7C8176]', punto: 'bg-[#A3A79C]' }
    : cuenta.activa && !cuenta.necesitaReconexion
      ? { texto: 'Conectada', caja: 'bg-[#EEF8D6] text-[#4A6B17]', punto: 'bg-[#3A8A2E]' }
      : { texto: corto ? 'Reconectar' : 'Hay que reconectarla', caja: 'bg-[#FFF1E8] text-[#C2410C]', punto: 'bg-[#C2410C]' };
  return (
    <span className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-[12px] font-medium ${t.caja}`}>
      <span aria-hidden className={`h-1.5 w-1.5 rounded-full ${t.punto}`} />
      {t.texto}
    </span>
  );
}

export function usuarioCuenta(c?: CuentaRed | null): string {
  if (!c) return 'Sin cuenta';
  if (c.plataforma === 'instagram' && c.usuario) return `@${c.usuario}`;
  if (c.plataforma === 'whatsapp') return c.telefono ?? c.nombre ?? 'Línea de WhatsApp';
  return c.nombre ?? c.usuario ?? 'Cuenta';
}

/** Baldosa con el ícono de la red en su color. */
export function BaldosaRed({ red, tam = 'md' }: { red: RedPanel; tam?: 'sm' | 'md' | 'lg' }) {
  const info = RED_INFO[red];
  const caja = tam === 'lg' ? 'h-12 w-12 rounded-2xl' : tam === 'sm' ? 'h-8 w-8 rounded-[10px]' : 'h-10 w-10 rounded-xl lg:h-11 lg:w-11 lg:rounded-2xl';
  const icono = tam === 'lg' ? 'h-6 w-6' : tam === 'sm' ? 'h-4 w-4' : 'h-[18px] w-[18px] lg:h-5 lg:w-5';
  return (
    <span className={`grid shrink-0 place-items-center text-white ${caja}`} style={{ background: info.color }}>
      <info.Icono className={icono} />
    </span>
  );
}

/**
 * Línea con la fecha de los datos de Zernio y un botón para leerlos de nuevo. Si la última
 * lectura falló, lo dice (y se sigue mostrando la copia anterior).
 */
export function EstadoDatos({ actualizadoAt, errores, dias }: { actualizadoAt: string | null; errores: string[]; dias: number }) {
  const router = useRouter();
  const [ocupado, setOcupado] = useState(false);
  const [mensaje, setMensaje] = useState<string | null>(null);
  async function actualizar() {
    setOcupado(true);
    setMensaje(null);
    try {
      const r = await api<{ ok: boolean; errores: string[] }>('/api/redes/actualizar', { method: 'POST', body: { dias } });
      if (!r.ok) setMensaje('Zernio no respondió del todo: se muestran los últimos datos que llegaron.');
      router.refresh();
    } catch (e) {
      setMensaje(mensajeError(e, 'No se pudo actualizar.'));
    } finally {
      setOcupado(false);
    }
  }
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px] text-[#6F7568] lg:text-[12px] lg:text-[#7C8176]">
      {errores.length ? (
        <span className="inline-flex items-center gap-1.5 text-[#8A5300]">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden />
          {actualizadoAt ? 'Zernio no respondió: datos de la última lectura.' : 'No se pudieron leer las analíticas de Zernio.'}
        </span>
      ) : null}
      <span>
        {actualizadoAt ? `Analíticas de Zernio: ${fechaRelativa(actualizadoAt)}` : 'Sin analíticas todavía'} · Meta las entrega con 1 a 2 días de atraso.
      </span>
      <button type="button" onClick={actualizar} disabled={ocupado} className="inline-flex min-h-8 items-center gap-1 rounded-full px-1.5 font-medium text-[#4A6B17] hover:text-[#141613] disabled:opacity-60 max-lg:min-h-10">
        {ocupado ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <RefreshCw className="h-3.5 w-3.5" aria-hidden />}
        Actualizar
      </button>
      {mensaje ? <span className="w-full text-[#8A5300]">{mensaje}</span> : null}
    </div>
  );
}

/** Tarjeta con título (y acción a la derecha) para las secciones de Redes. */
export function Seccion({ titulo, accion, children, className = '', cuerpo = 'p-[17px] lg:p-6', id }: { titulo: ReactNode; accion?: ReactNode; children: ReactNode; className?: string; cuerpo?: string; id?: string }) {
  return (
    <section aria-labelledby={id} className={`min-w-0 overflow-hidden rounded-[19px] border border-[#E9ECE3] bg-white ${TARJETA} ${className}`}>
      <div className="flex min-h-[54px] items-center justify-between gap-3 border-b border-[#E9ECE3] py-1.5 pl-[17px] pr-3.5 lg:border-[#EEEFE8] lg:px-6 lg:py-4">
        <h2 id={id} className={`text-[15px] font-semibold tracking-[-0.02em] text-[#151914] ${TITULO_TARJETA}`}>
          {titulo}
        </h2>
        {accion}
      </div>
      <div className={cuerpo}>{children}</div>
    </section>
  );
}

export function EnlaceSeccion({ href, children, externo = false }: { href: string; children: ReactNode; externo?: boolean }) {
  const clase = 'inline-flex min-h-11 shrink-0 items-center gap-1 px-1 text-[12.5px] font-medium text-[#4D6E16] hover:text-[#141613] lg:min-h-0 lg:text-[13px] lg:text-[#4A6B17]';
  if (externo) {
    return (
      <a href={href} target="_blank" rel="noreferrer" className={clase}>
        {children}
      </a>
    );
  }
  return (
    <Link href={href} className={clase}>
      {children} <ArrowRight className="h-3.5 w-3.5" aria-hidden />
    </Link>
  );
}

const ETIQUETA_FORMATO: Record<string, string> = { REELS: 'Reel', STORY: 'Historia', FEED: 'Feed', CAROUSEL_ALBUM: 'Carrusel' };

/** Publicación con su miniatura y sus números (mejores y últimas). */
export function TarjetaPost({ post, destacada = false }: { post: PostConMetricas; destacada?: boolean }) {
  const info = infoRed(post.plataforma);
  const m = post.metricas;
  const alcance = m.alcance || m.impresiones || m.vistas;
  const cuerpo = (
    <>
      <div className="relative aspect-square overflow-hidden rounded-[14px] bg-[#F1F2EC]">
        {post.miniatura ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={post.miniatura} alt="" loading="lazy" className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.03]" />
        ) : (
          <span className="grid h-full w-full place-items-center p-3 text-center text-[11.5px] leading-snug text-[#7C8176]">{post.contenido.slice(0, 90) || 'Publicación sin imagen'}</span>
        )}
        <span className="absolute left-2 top-2 grid h-7 w-7 place-items-center rounded-full text-white shadow-sm" style={{ background: info.color }}>
          <info.Icono className="h-3.5 w-3.5" />
        </span>
        {post.formato && ETIQUETA_FORMATO[post.formato] ? (
          <span className="absolute right-2 top-2 inline-flex items-center gap-1 rounded-full bg-black/55 px-2 py-0.5 text-[10.5px] font-medium text-white backdrop-blur-sm">
            {post.formato === 'REELS' ? <Play className="h-2.5 w-2.5" aria-hidden /> : null}
            {ETIQUETA_FORMATO[post.formato]}
          </span>
        ) : null}
        {destacada ? <span className="absolute bottom-2 left-2 rounded-full bg-[#C6F36B] px-2 py-0.5 text-[10.5px] font-semibold text-[#141613]">Más interacción</span> : null}
      </div>
      <p className="mt-2.5 line-clamp-2 min-h-[2.5em] text-[12.5px] leading-snug text-[#3D4238]">{post.contenido || <span className="text-[#A3A79C]">{post.formato === 'STORY' ? 'Historia (sin texto)' : 'Sin texto'}</span>}</p>
      <p className="mt-1 text-[11px] text-[#A3A79C]">{post.publicadaAt ? fechaHora(post.publicadaAt) : '—'}</p>
      <dl className="mt-2 flex flex-wrap gap-x-2.5 gap-y-1 text-[11.5px] text-[#3D4238]">
        <Dato icono={Eye} valor={alcance} nombre="Alcance" />
        <Dato icono={Heart} valor={m.meGusta} nombre="Me gusta" />
        <Dato icono={MessageCircle} valor={m.comentarios} nombre="Comentarios" />
        <Dato icono={post.plataforma === 'instagram' ? Bookmark : Share2} valor={post.plataforma === 'instagram' ? m.guardados : m.compartidos} nombre={post.plataforma === 'instagram' ? 'Guardados' : 'Compartidos'} />
      </dl>
    </>
  );
  const clase = 'group block min-w-0 rounded-[18px] p-2 transition hover:bg-[#F6F7F2] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#141613]/25';
  return post.url ? (
    <a href={post.url} target="_blank" rel="noreferrer" className={clase} aria-label={`Ver en ${info.label}: ${post.contenido.slice(0, 60)}`}>
      {cuerpo}
    </a>
  ) : (
    <div className={clase}>{cuerpo}</div>
  );
}

function Dato({ icono: Icono, valor, nombre }: { icono: LucideIcon; valor: number; nombre: string }) {
  return (
    <div className="flex items-center gap-1" title={nombre}>
      <dt>
        <Icono className="h-3.5 w-3.5 shrink-0 text-[#A3A79C]" aria-hidden />
        <span className="sr-only">{nombre}</span>
      </dt>
      <dd className="tabular-nums">{compacto(valor)}</dd>
    </div>
  );
}

/** Conversaciones del CRM (últimas o las que esperan respuesta). */
export function ListaConversaciones({ filas, vacio, pendientes = false }: { filas: FilaConversacion[]; vacio: string; pendientes?: boolean }) {
  if (!filas.length) return <p className="px-[17px] py-7 text-center text-[12px] text-[#6F7568] lg:py-12 lg:text-[13px] lg:text-[#7C8176]">{vacio}</p>;
  return (
    <ul className="divide-y divide-[#E9ECE3] lg:divide-[#EEEFE8]">
      {filas.map((f) => (
        <li key={f.contactoId}>
          <Link
            href={`/contactos/${f.contactoId}`}
            className="flex min-h-[64px] items-center gap-2.5 px-[17px] py-3 transition active:bg-[#F4F5EF] lg:min-h-12 lg:gap-3 lg:px-6 lg:hover:bg-[#F6F7F2]"
          >
            <Avatar c={{ nombre: f.nombre, apellidos: null }} foto={f.foto} tam={36} />
            <span className="min-w-0 flex-1">
              <span className="flex items-center justify-between gap-2">
                <span className="truncate text-[13.5px] font-semibold tracking-[-0.01em] text-[#151914] lg:text-[14px] lg:font-medium lg:text-[#141613]">{f.nombre}</span>
                <span className={`shrink-0 text-[11px] lg:text-[12px] ${pendientes ? 'font-medium text-[#C2410C]' : 'text-[#6F7568] lg:text-[#A3A79C]'}`}>{fechaRelativa(f.ocurrioAt)}</span>
              </span>
              <span className="mt-1 block truncate text-[11.5px] text-[#6F7568] lg:mt-0.5 lg:text-[13px] lg:text-[#7C8176]">
                {f.direccion === 'saliente' ? (f.autor === 'bot' ? 'Asistente: ' : 'Lodge: ') : ''}
                {f.contenido || '(adjunto)'}
              </span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** Título de bloque del teléfono con un enlace a la derecha. */
export function TituloMovil({ children, accion }: { children: ReactNode; accion?: ReactNode }) {
  return (
    <div className="mb-1 flex items-center justify-between gap-3 lg:hidden">
      <h2 className={M_TITULO}>{children}</h2>
      {accion}
    </div>
  );
}
