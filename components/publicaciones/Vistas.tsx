'use client';

import { Bookmark, Globe, Heart, MessageCircle, MoreHorizontal, Music2, Send, Share2, ThumbsUp } from 'lucide-react';
import { CORTE_VISIBLE, limpiarColaboradores, type TipoInstagram } from '@/lib/redes/payload';
import type { CuentaRed } from '@/lib/redes/tipos';
import { urlMedio, type MedioLocal } from './comun';

// Vistas previas de cómo se va a ver la publicación en Instagram (feed, Reel, historia) y en
// Facebook. Aproximadas: los cortes de texto son los de cada red (125 caracteres antes del
// "más" en Instagram, unos 480 antes del "Ver más" en Facebook).

function Medio({ m, className, cubrir = true }: { m: MedioLocal; className: string; cubrir?: boolean }) {
  const src = urlMedio(m);
  if (m.tipo === 'video') {
    return <video src={src} muted playsInline preload="metadata" className={`${className} ${cubrir ? 'object-cover' : 'object-contain'} bg-black`} />;
  }
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt={m.alt ?? ''} className={`${className} ${cubrir ? 'object-cover' : 'object-contain'}`} />;
}

function Avatar({ cuenta, tam = 32, claro = false }: { cuenta: CuentaRed | null; tam?: number; claro?: boolean }) {
  if (cuenta?.foto) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={cuenta.foto} alt="" width={tam} height={tam} className="shrink-0 rounded-full object-cover" style={{ width: tam, height: tam }} />;
  }
  return (
    <span className={`grid shrink-0 place-items-center rounded-full text-[11px] font-semibold ${claro ? 'bg-white/20 text-white' : 'bg-[#123A2A] text-[#C6F36B]'}`} style={{ width: tam, height: tam }}>
      NL
    </span>
  );
}

/** Texto con #hashtags y @menciones resaltados. */
function TextoRed({ texto, color }: { texto: string; color: string }) {
  const partes = texto.split(/((?:^|\s)[#@][\p{L}\p{N}_.]+)/gu);
  return (
    <>
      {partes.map((p, i) =>
        /^\s?[#@]/.test(p) ? (
          <span key={i} style={{ color }}>
            {p}
          </span>
        ) : (
          <span key={i}>{p}</span>
        ),
      )}
    </>
  );
}

function recortar(texto: string, corte: number): { visible: string; cortado: boolean } {
  const chars = Array.from(texto);
  if (chars.length <= corte) return { visible: texto, cortado: false };
  return { visible: chars.slice(0, corte).join('').trimEnd(), cortado: true };
}

export function VistaInstagram({
  cuenta,
  contenido,
  medios,
  tipo,
  colaboradores,
}: {
  cuenta: CuentaRed | null;
  contenido: string;
  medios: MedioLocal[];
  tipo: TipoInstagram;
  colaboradores: string;
}) {
  const usuario = cuenta?.usuario ?? 'naturallodgecanonegro';
  const colab = limpiarColaboradores(colaboradores.split(','));
  const primero = medios[0];
  const reel = tipo === 'reel' || (tipo === 'feed' && medios.length === 1 && primero?.tipo === 'video');

  if (tipo === 'story' || reel) {
    return (
      <div className="relative mx-auto aspect-[9/16] w-full max-w-[260px] overflow-hidden rounded-[22px] bg-[#141613] text-white shadow-[0_12px_30px_-12px_rgba(0,0,0,0.45)]">
        {primero ? <Medio m={primero} className="absolute inset-0 h-full w-full" /> : <span className="absolute inset-0 grid place-items-center px-6 text-center text-[12px] text-white/60">Agregá un video vertical (9:16)</span>}
        <span aria-hidden className="absolute inset-0 bg-gradient-to-b from-black/45 via-transparent to-black/60" />
        {tipo === 'story' ? (
          <>
            <span className="absolute inset-x-3 top-2.5 flex gap-1">
              <span className="h-[2.5px] flex-1 rounded-full bg-white/90" />
            </span>
            <span className="absolute left-3 top-6 flex items-center gap-2 text-[12px] font-semibold">
              <Avatar cuenta={cuenta} tam={26} claro />
              {usuario}
              <span className="font-normal text-white/70">1 min</span>
            </span>
            <span className="absolute inset-x-3 bottom-3 flex items-center gap-2">
              <span className="flex-1 rounded-full border border-white/60 px-3 py-1.5 text-[11px] text-white/80">Enviar mensaje</span>
              <Heart className="h-5 w-5" aria-hidden />
              <Send className="h-5 w-5" aria-hidden />
            </span>
          </>
        ) : (
          <>
            <span className="absolute left-3 top-3 text-[14px] font-semibold">Reels</span>
            <span className="absolute bottom-16 right-2.5 flex flex-col items-center gap-3.5 text-[10px]">
              <Heart className="h-5 w-5" aria-hidden />
              <MessageCircle className="h-5 w-5" aria-hidden />
              <Send className="h-5 w-5" aria-hidden />
              <MoreHorizontal className="h-5 w-5" aria-hidden />
            </span>
            <span className="absolute inset-x-3 bottom-3 pr-9">
              <span className="flex items-center gap-2 text-[12px] font-semibold">
                <Avatar cuenta={cuenta} tam={24} claro />
                {usuario}
                {colab.length ? <span className="font-normal text-white/80">y {colab[0]}</span> : null}
              </span>
              <span className="mt-1.5 line-clamp-2 text-[11.5px] leading-snug text-white/90">{contenido || 'Texto del Reel'}</span>
              <span className="mt-1.5 flex items-center gap-1 text-[10.5px] text-white/80">
                <Music2 className="h-3 w-3" aria-hidden /> Audio original
              </span>
            </span>
          </>
        )}
      </div>
    );
  }

  const { visible, cortado } = recortar(contenido, CORTE_VISIBLE.instagram!);
  return (
    <div className="mx-auto w-full max-w-[340px] overflow-hidden rounded-[18px] border border-[#E6E7E0] bg-white text-[#141613] shadow-[0_12px_30px_-18px_rgba(20,28,16,0.35)]">
      <div className="flex items-center gap-2.5 px-3 py-2.5">
        <span className="rounded-full bg-gradient-to-tr from-[#f9ce34] via-[#ee2a7b] to-[#6228d7] p-[2px]">
          <span className="block rounded-full bg-white p-[1.5px]">
            <Avatar cuenta={cuenta} tam={28} />
          </span>
        </span>
        <span className="min-w-0 flex-1 truncate text-[13px] font-semibold">
          {usuario}
          {colab.length ? <span className="font-normal"> y {colab.length === 1 ? colab[0] : `${colab.length} más`}</span> : null}
        </span>
        <MoreHorizontal className="h-4 w-4 text-[#3D4238]" aria-hidden />
      </div>
      <div className="relative aspect-[4/5] bg-[#F1F2EC]">
        {primero ? <Medio m={primero} className="absolute inset-0 h-full w-full" /> : <span className="absolute inset-0 grid place-items-center px-8 text-center text-[12px] text-[#7C8176]">Instagram necesita una foto o un video</span>}
        {medios.length > 1 ? <span className="absolute right-2.5 top-2.5 rounded-full bg-black/60 px-2 py-0.5 text-[11px] font-medium text-white">1/{medios.length}</span> : null}
      </div>
      <div className="flex items-center gap-3.5 px-3 pt-2.5 text-[#141613]">
        <Heart className="h-[22px] w-[22px]" aria-hidden />
        <MessageCircle className="h-[22px] w-[22px]" aria-hidden />
        <Send className="h-[22px] w-[22px]" aria-hidden />
        {medios.length > 1 ? (
          <span className="mx-auto flex gap-1" aria-hidden>
            {medios.slice(0, 8).map((m, i) => (
              <span key={m.clave} className={`h-1.5 w-1.5 rounded-full ${i === 0 ? 'bg-[#0095F6]' : 'bg-[#C7C9C2]'}`} />
            ))}
          </span>
        ) : (
          <span className="mx-auto" />
        )}
        <Bookmark className="h-[22px] w-[22px]" aria-hidden />
      </div>
      <p className="whitespace-pre-line break-words px-3 pb-3 pt-2 text-[13px] leading-[1.4]">
        <span className="font-semibold">{usuario}</span> {visible ? <TextoRed texto={visible} color="#00376B" /> : <span className="text-[#A3A79C]">Escribí el texto de la publicación…</span>}
        {cortado ? <span className="text-[#7C8176]">… más</span> : null}
      </p>
    </div>
  );
}

export function VistaFacebook({ cuenta, contenido, medios, primerComentario }: { cuenta: CuentaRed | null; contenido: string; medios: MedioLocal[]; primerComentario: string }) {
  const nombre = cuenta?.nombre ?? 'Hotel Natural Lodge Caño Negro';
  const { visible, cortado } = recortar(contenido, CORTE_VISIBLE.facebook!);
  const fotos = medios.slice(0, 5);
  return (
    <div className="mx-auto w-full max-w-[380px] overflow-hidden rounded-[18px] border border-[#E6E7E0] bg-white text-[#050505] shadow-[0_12px_30px_-18px_rgba(20,28,16,0.35)]">
      <div className="flex items-center gap-2.5 px-3.5 pt-3">
        <Avatar cuenta={cuenta} tam={38} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[14px] font-semibold">{nombre}</span>
          <span className="flex items-center gap-1 text-[12px] text-[#65676B]">
            Ahora · <Globe className="h-3 w-3" aria-hidden />
          </span>
        </span>
        <MoreHorizontal className="h-5 w-5 text-[#65676B]" aria-hidden />
      </div>
      {contenido ? (
        <p className="whitespace-pre-line break-words px-3.5 pb-2.5 pt-2.5 text-[14px] leading-[1.35]">
          <TextoRed texto={visible} color="#385898" />
          {cortado ? <span className="font-semibold text-[#65676B]">… Ver más</span> : null}
        </p>
      ) : (
        <p className="px-3.5 pb-2.5 pt-2.5 text-[14px] text-[#A3A79C]">Escribí el texto de la publicación…</p>
      )}
      {fotos.length === 1 ? (
        <div className="bg-[#F0F2F5]">
          <Medio m={fotos[0]} className="max-h-[360px] w-full" />
        </div>
      ) : fotos.length === 2 ? (
        <div className="grid grid-cols-2 gap-0.5">
          {fotos.map((m) => (
            <Medio key={m.clave} m={m} className="aspect-[4/5] w-full" />
          ))}
        </div>
      ) : fotos.length > 2 ? (
        <div className="grid grid-cols-2 gap-0.5">
          <Medio m={fotos[0]} className="col-span-2 aspect-[16/10] w-full" />
          {fotos.slice(1, 3).map((m, i) => (
            <span key={m.clave} className="relative block">
              <Medio m={m} className="aspect-square w-full" />
              {i === 1 && medios.length > 3 ? <span className="absolute inset-0 grid place-items-center bg-black/45 text-[22px] font-semibold text-white">+{medios.length - 3}</span> : null}
            </span>
          ))}
        </div>
      ) : null}
      <div className="mx-3.5 flex items-center justify-between border-b border-[#CED0D4] py-2 text-[12.5px] text-[#65676B]">
        <span className="inline-flex items-center gap-1">
          <span className="grid h-[18px] w-[18px] place-items-center rounded-full bg-[#1877F2] text-white">
            <ThumbsUp className="h-2.5 w-2.5" aria-hidden />
          </span>
          Sé el primero
        </span>
        <span>{primerComentario.trim() ? '1 comentario' : ''}</span>
      </div>
      <div className="mx-3.5 grid grid-cols-3 py-1 text-[13px] font-semibold text-[#65676B]">
        <span className="flex items-center justify-center gap-1.5 py-1.5">
          <ThumbsUp className="h-4 w-4" aria-hidden /> Me gusta
        </span>
        <span className="flex items-center justify-center gap-1.5 py-1.5">
          <MessageCircle className="h-4 w-4" aria-hidden /> Comentar
        </span>
        <span className="flex items-center justify-center gap-1.5 py-1.5">
          <Share2 className="h-4 w-4" aria-hidden /> Compartir
        </span>
      </div>
      {primerComentario.trim() ? (
        <div className="flex items-start gap-2 px-3.5 pb-3.5">
          <Avatar cuenta={cuenta} tam={30} />
          <span className="min-w-0 rounded-2xl bg-[#F0F2F5] px-3 py-2 text-[13px] leading-snug">
            <span className="block text-[12.5px] font-semibold">{nombre}</span>
            <span className="whitespace-pre-line break-words">{primerComentario}</span>
          </span>
        </div>
      ) : null}
    </div>
  );
}
