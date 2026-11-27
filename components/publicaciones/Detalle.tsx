'use client';

import { useState } from 'react';
import { Ban, Bookmark, CircleAlert, Copy, ExternalLink, Eye, Heart, Loader2, MessageCircle, Pencil, RotateCcw, Share2, Trash2 } from 'lucide-react';
import { fechaHora, Hoja } from '@/components/panel/comun';
import { BOTON_CLARO, BOTON_OSCURO } from '@/components/panel/disenio';
import { compacto, infoRed } from '@/components/redes/comun';
import { accionesPermitidas, nombrePlataforma } from '@/lib/redes/estado';
import type { ItemCalendario } from '@/lib/redes/tipos';
import { ChipPublicacion, RedesEnFila } from './comun';

// Detalle de una publicación del calendario o de la lista: estado, cuándo, el texto, el
// resultado y el enlace de cada red, los errores, y las acciones que permite su estado
// (editar, duplicar, cancelar, reintentar, borrar). Cancelar y borrar piden confirmación.

export type AccionDetalle = 'editar' | 'duplicar' | 'cancelar' | 'reintentar' | 'borrar';

const ORIGEN: Record<ItemCalendario['origen'], string> = {
  panel: 'Creada desde el panel',
  zernio: 'Creada en Zernio',
  red: 'Publicada directo en la red',
};

export default function Detalle({
  item,
  onCerrar,
  onAccion,
  ocupado,
}: {
  item: ItemCalendario | null;
  onCerrar: () => void;
  onAccion: (accion: AccionDetalle, it: ItemCalendario) => void;
  ocupado: AccionDetalle | null;
}) {
  const [confirmar, setConfirmar] = useState<AccionDetalle | null>(null);
  if (!item) return <Hoja abierta={false} onCerrar={onCerrar} titulo="" descripcion="" />;
  const permitidas = item.origen === 'panel' ? accionesPermitidas(item.estado) : { editar: false, mover: false, cancelar: false, reintentar: false, borrar: false };
  const resultados = Object.values(item.resultados ?? {});
  const m = item.metricas;

  const pedir = (a: AccionDetalle) => {
    if ((a === 'cancelar' || a === 'borrar') && confirmar !== a) return setConfirmar(a);
    setConfirmar(null);
    onAccion(a, item);
  };

  const pie = (
    <div className="space-y-2.5">
      {confirmar ? (
        <p className="rounded-xl bg-[#FDF1DC] px-3 py-2 text-[12.5px] text-[#8A5300]">
          {confirmar === 'cancelar'
            ? 'Se saca del calendario de Zernio y no se publica. Queda como cancelada para editarla o volver a programarla.'
            : 'Se borra del panel. Las fotos subidas quedan guardadas por si las usa otra publicación.'}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center justify-end gap-2">
        {permitidas.borrar ? (
          <button type="button" onClick={() => pedir('borrar')} disabled={!!ocupado} className={`${BOTON_CLARO} !text-[#B03A0B] max-sm:flex-1`}>
            {ocupado === 'borrar' ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Trash2 className="h-4 w-4" aria-hidden />}
            {confirmar === 'borrar' ? 'Sí, borrar' : 'Borrar'}
          </button>
        ) : null}
        {permitidas.cancelar ? (
          <button type="button" onClick={() => pedir('cancelar')} disabled={!!ocupado} className={`${BOTON_CLARO} !text-[#B03A0B] max-sm:flex-1`}>
            {ocupado === 'cancelar' ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Ban className="h-4 w-4" aria-hidden />}
            {confirmar === 'cancelar' ? 'Sí, cancelar' : 'Cancelar publicación'}
          </button>
        ) : null}
        <button type="button" onClick={() => pedir('duplicar')} disabled={!!ocupado} className={`${BOTON_CLARO} max-sm:flex-1`}>
          <Copy className="h-4 w-4" aria-hidden />
          Duplicar
        </button>
        {permitidas.reintentar ? (
          <button type="button" onClick={() => pedir('reintentar')} disabled={!!ocupado} className={`${BOTON_OSCURO} max-sm:w-full`}>
            {ocupado === 'reintentar' ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <RotateCcw className="h-4 w-4" aria-hidden />}
            Reintentar
          </button>
        ) : null}
        {permitidas.editar ? (
          <button type="button" onClick={() => pedir('editar')} disabled={!!ocupado} className={`${BOTON_OSCURO} max-sm:w-full`}>
            <Pencil className="h-4 w-4" aria-hidden />
            Editar
          </button>
        ) : null}
      </div>
    </div>
  );

  return (
    <Hoja
      abierta
      onCerrar={() => {
        setConfirmar(null);
        onCerrar();
      }}
      titulo={
        <span className="flex flex-wrap items-center gap-2">
          {item.estado === 'publicada' || item.estado === 'parcial' ? 'Publicación' : item.estado === 'borrador' ? 'Borrador' : 'Publicación'}
          <ChipPublicacion estado={item.estado} />
        </span>
      }
      descripcion="Detalle de la publicación"
      ancho="sm:max-w-xl"
      pie={pie}
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-[#3D4238]">
          <RedesEnFila plataformas={item.plataformas} />
          <span className="font-medium">{item.fecha ? fechaHora(item.fecha) : 'Sin fecha'}</span>
          <span className="text-[#A3A79C]">· {ORIGEN[item.origen]}</span>
        </div>

        {item.error ? (
          <p className="flex items-start gap-2 rounded-xl bg-[#FCEAE2] px-3 py-2.5 text-[12.5px] text-[#B03A0B]">
            <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
            {item.error}
          </p>
        ) : null}

        <div className="flex gap-3">
          {item.miniatura ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={item.miniatura} alt="" className="h-24 w-24 shrink-0 rounded-2xl object-cover" />
          ) : null}
          <p className="min-w-0 whitespace-pre-line break-words text-[13.5px] leading-relaxed text-[#141613]">{item.contenido || <span className="text-[#A3A79C]">{item.formato === 'STORY' ? 'Historia (sin texto)' : 'Sin texto'}</span>}</p>
        </div>
        {item.fila && item.fila.medios.length > 1 ? (
          <div className="flex gap-1.5 overflow-x-auto">
            {item.fila.medios.map((md) =>
              md.tipo === 'image' ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img key={md.url} src={md.url} alt="" className="h-16 w-16 shrink-0 rounded-xl object-cover" />
              ) : (
                <video key={md.url} src={md.url} muted preload="metadata" className="h-16 w-16 shrink-0 rounded-xl bg-black object-cover" />
              ),
            )}
          </div>
        ) : null}

        {m ? (
          <dl className="grid grid-cols-4 gap-2">
            {[
              ['Alcance', m.alcance || m.impresiones, Eye],
              ['Me gusta', m.meGusta, Heart],
              ['Comentarios', m.comentarios, MessageCircle],
              [item.plataformas[0] === 'instagram' ? 'Guardados' : 'Compartidos', item.plataformas[0] === 'instagram' ? m.guardados : m.compartidos, item.plataformas[0] === 'instagram' ? Bookmark : Share2],
            ].map(([k, v, I]) => {
              const Icono = I as typeof Eye;
              return (
                <div key={k as string} className="rounded-xl bg-[#F6F7F2] px-2.5 py-2">
                  <dt className="flex items-center gap-1 text-[11px] text-[#7C8176]">
                    <Icono className="h-3 w-3" aria-hidden />
                    {k as string}
                  </dt>
                  <dd className="mt-0.5 text-[16px] font-semibold tabular-nums text-[#141613]">{compacto(v as number)}</dd>
                </div>
              );
            })}
          </dl>
        ) : null}

        {resultados.length ? (
          <div>
            <p className="mb-1.5 text-[12px] font-medium text-[#7C8176]">En cada red</p>
            <ul className="divide-y divide-[#EEEFE8] rounded-2xl ring-1 ring-inset ring-black/[0.06]">
              {resultados.map((r) => {
                const info = infoRed(r.plataforma);
                return (
                  <li key={r.plataforma} className="flex items-start gap-3 px-3 py-2.5">
                    <span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full text-white" style={{ background: info.color }}>
                      <info.Icono className="h-3.5 w-3.5" />
                    </span>
                    <span className="min-w-0 flex-1 text-[13px]">
                      <span className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-medium text-[#141613]">{nombrePlataforma(r.plataforma)}</span>
                        <span className={`text-[12px] ${r.estado === 'fallida' ? 'text-[#B03A0B]' : r.estado === 'publicada' ? 'text-[#3A8A2E]' : 'text-[#7C8176]'}`}>
                          {r.estado === 'publicada' ? 'Publicada' : r.estado === 'fallida' ? 'Falló' : r.estado === 'eliminada' ? 'La borraron en la red' : r.estado === 'cancelada' ? 'Cancelada' : 'Pendiente'}
                        </span>
                      </span>
                      {r.error ? <span className="mt-0.5 block text-[12px] text-[#B03A0B]">{r.error}</span> : null}
                      {r.url ? (
                        <a href={r.url} target="_blank" rel="noreferrer" className="mt-0.5 inline-flex min-h-9 items-center gap-1 text-[12.5px] font-medium text-[#4A6B17] hover:underline">
                          Ver en {info.label} <ExternalLink className="h-3 w-3" aria-hidden />
                        </a>
                      ) : null}
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        ) : null}

        {item.origen === 'zernio' ? <p className="text-[12px] text-[#7C8176]">Esta publicación se armó en el panel de Zernio. Desde acá se puede mover de día en el calendario o duplicar.</p> : null}
      </div>
    </Hoja>
  );
}
