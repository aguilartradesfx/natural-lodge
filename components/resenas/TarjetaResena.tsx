'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { ExternalLink, Reply, Send, Sparkles, Undo2, EyeOff } from 'lucide-react';
import { api, mensajeError, fechaCorta, Avatar, Hoja, CLASE_INPUT, CLASE_BOTON_PRIMARIO, CLASE_BOTON_SECUNDARIO } from '@/components/panel/comun';

function partirNombreSimple(n: string | null): { nombre: string | null; apellidos: string | null } {
  const p = String(n ?? '').trim().split(/\s+/).filter(Boolean);
  return { nombre: p[0] ?? null, apellidos: p.length > 1 ? p.slice(1).join(' ') : null };
}
import { ChipEstado } from '@/components/panel/disenio';
import { NOMBRE_RED_RESENA, type Resena } from '@/lib/resenas/mapeo';
import { BaldosaRed } from '@/components/comentarios/piezas';
import { Calificacion } from './piezas';

// Una reseña: quién, cuántas estrellas, qué dijo y la respuesta. Sin respuesta, el editor:
// "Sugerir con IA" (borrador), editar, "Publicar respuesta" (confirma y publica por Zernio).

const ESTADO = {
  pendiente: { tono: 'ambar', texto: 'Sin responder' },
  borrador_ia: { tono: 'cielo', texto: 'Borrador de la IA' },
  respondida: { tono: 'lima', texto: 'Respondida' },
  ignorada: { tono: 'gris', texto: 'Ignorada' },
} as const;

export function TarjetaResena({ r, onAviso }: { r: Resena; onAviso: (t: string, tono?: 'ok' | 'error') => void }) {
  const router = useRouter();
  const [texto, setTexto] = useState(r.borrador_ia ?? '');
  const [ocupado, setOcupado] = useState<null | 'ia' | 'guardar' | 'publicar' | 'estado'>(null);
  const [confirmar, setConfirmar] = useState(false);
  const [completa, setCompleta] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const red = NOMBRE_RED_RESENA[r.plataforma] ?? r.plataforma;
  const enlace = typeof r.datos?.enlace === 'string' ? r.datos.enlace : null;
  const fotos = Array.isArray(r.datos?.fotos) ? (r.datos.fotos as string[]) : [];
  const largo = (r.texto ?? '').length > 320;
  const { nombre, apellidos } = partirNombreSimple(r.autor);

  const llamar = async (que: 'ia' | 'guardar' | 'estado', fn: () => Promise<void>) => {
    setOcupado(que);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(mensajeError(e, 'No se pudo completar.'));
    } finally {
      setOcupado(null);
    }
  };

  const sugerir = () =>
    llamar('ia', async () => {
      const x = await api<{ respuesta: string }>(`/api/resenas/${r.id}/sugerir`, { method: 'POST' });
      setTexto(x.respuesta);
      router.refresh();
    });

  const guardarBorrador = () =>
    llamar('guardar', async () => {
      await api(`/api/resenas/${r.id}`, { method: 'PATCH', body: { borrador: texto } });
      onAviso('Borrador guardado');
      router.refresh();
    });

  const cambiarEstado = (estado: 'ignorada' | 'pendiente') =>
    llamar('estado', async () => {
      await api(`/api/resenas/${r.id}`, { method: 'PATCH', body: { estado } });
      onAviso(estado === 'ignorada' ? 'Reseña ignorada' : 'Volvió a pendientes');
      router.refresh();
    });

  const publicar = async () => {
    setOcupado('publicar');
    setError(null);
    try {
      await api(`/api/resenas/${r.id}/responder`, { method: 'POST', body: { texto } });
      onAviso(`Respuesta publicada en ${red}`);
      setConfirmar(false);
      router.refresh();
    } catch (e) {
      setError(mensajeError(e, 'No se pudo publicar la respuesta.'));
      setConfirmar(false);
    } finally {
      setOcupado(null);
    }
  };

  const e = ESTADO[r.estado];

  return (
    <li className="rounded-[19px] border border-[#E9ECE3] bg-white p-[15px] lg:rounded-[20px] lg:border-black/[0.04] lg:p-6 lg:shadow-[0_1px_2px_rgba(20,28,16,0.04),0_12px_32px_-18px_rgba(20,28,16,0.18)]">
      <div className="flex items-start gap-3">
        <div className="relative shrink-0">
          <Avatar c={{ nombre, apellidos }} foto={r.autor_foto} tam={42} />
          <span className="absolute -bottom-1 -right-1">
            <BaldosaRed red={r.plataforma} tam={18} />
          </span>
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
            <p className="truncate text-[14.5px] font-semibold text-[#141613]">{r.autor ?? 'Anónimo'}</p>
            <ChipEstado tono={e.tono}>{e.texto}</ChipEstado>
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-[#7C8176]">
            <Calificacion calificacion={r.calificacion} recomendacion={r.datos?.recomendacion} />
            <span>
              {red} · {fechaCorta(r.publicada_at)}
            </span>
            {enlace ? (
              <a href={enlace} target="_blank" rel="noreferrer" className="inline-flex items-center gap-0.5 font-medium text-[#4A6B17] hover:underline">
                Ver <ExternalLink className="h-3 w-3" aria-hidden />
              </a>
            ) : null}
          </div>
        </div>
      </div>

      {r.texto ? (
        <div className="mt-3">
          <p className={`whitespace-pre-wrap break-words text-[14px] leading-relaxed text-[#3D4238] ${largo && !completa ? 'line-clamp-5' : ''}`}>{r.texto}</p>
          {largo ? (
            <button type="button" onClick={() => setCompleta((x) => !x)} className="mt-1 text-[12.5px] font-medium text-[#4A6B17]">
              {completa ? 'Ver menos' : 'Ver todo'}
            </button>
          ) : null}
        </div>
      ) : (
        <p className="mt-3 text-[13px] italic text-[#A3A79C]">Solo dejó la calificación, sin texto.</p>
      )}
      {fotos.length ? (
        <div className="mt-3 flex gap-1.5 overflow-x-auto">
          {fotos.slice(0, 5).map((f) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={f} src={f} alt="" loading="lazy" referrerPolicy="no-referrer" className="h-16 w-16 shrink-0 rounded-xl object-cover" />
          ))}
        </div>
      ) : null}
      {r.eliminada_at ? <p className="mt-2 text-[12px] text-[#C2410C]">Google ya no muestra esta reseña (la quitó su filtro o la borró la persona).</p> : null}

      {r.estado === 'respondida' ? (
        <div className="mt-4 rounded-2xl bg-[#F6F7F2] p-3.5">
          <p className="mb-1 flex items-center gap-1.5 text-[11.5px] font-medium text-[#7C8176]">
            <Reply className="h-3.5 w-3.5" aria-hidden />
            Respuesta del lodge
            {r.respondida_por ? ` · ${r.respondida_por === 'ia' ? 'la IA' : r.respondida_por === 'externo' ? `desde ${red}` : r.respondida_por}` : ''}
            {r.respondida_at ? ` · ${fechaCorta(r.respondida_at)}` : ''}
          </p>
          <p className="whitespace-pre-wrap text-[13.5px] leading-relaxed text-[#141613]">{r.respuesta}</p>
        </div>
      ) : r.estado === 'ignorada' ? (
        <div className="mt-3">
          <button type="button" onClick={() => cambiarEstado('pendiente')} disabled={!!ocupado || !!r.eliminada_at} className={CLASE_BOTON_SECUNDARIO}>
            <Undo2 className="h-4 w-4" aria-hidden />
            Volver a pendientes
          </button>
        </div>
      ) : (
        <div className="mt-4">
          {r.estado === 'borrador_ia' ? <p className="mb-1.5 text-[11.5px] font-medium text-[#2F5D7C]">La IA propuso esta respuesta. Revisala antes de publicar.</p> : null}
          <textarea
            value={texto}
            onChange={(ev) => setTexto(ev.target.value)}
            rows={texto ? 5 : 3}
            maxLength={4000}
            placeholder="Escribí la respuesta o pedile una a la IA…"
            aria-label={`Respuesta a ${r.autor ?? 'la reseña'}`}
            className={`${CLASE_INPUT} resize-y`}
          />
          {error ? <p className="mt-1.5 text-[12px] text-red-700">{error}</p> : null}
          <div className="mt-2.5 flex flex-wrap items-center gap-2">
            <button type="button" onClick={sugerir} disabled={!!ocupado} className="inline-flex h-10 items-center gap-1.5 rounded-full bg-[#EEF8D6] px-4 text-[13px] font-semibold text-[#4A6B17] transition hover:brightness-95 disabled:opacity-50 max-lg:min-h-11">
              <Sparkles className={`h-4 w-4 ${ocupado === 'ia' ? 'animate-pulse' : ''}`} aria-hidden />
              {ocupado === 'ia' ? 'Escribiendo…' : texto ? 'Otra sugerencia' : 'Sugerir con IA'}
            </button>
            {texto.trim() && texto !== (r.borrador_ia ?? '') ? (
              <button type="button" onClick={guardarBorrador} disabled={!!ocupado} className={CLASE_BOTON_SECUNDARIO}>
                {ocupado === 'guardar' ? 'Guardando…' : 'Guardar borrador'}
              </button>
            ) : null}
            <button type="button" onClick={() => cambiarEstado('ignorada')} disabled={!!ocupado} className="inline-flex h-10 items-center gap-1.5 rounded-full px-3 text-[13px] font-medium text-[#7C8176] hover:bg-[#F6F7F2] max-lg:min-h-11">
              <EyeOff className="h-4 w-4" aria-hidden />
              Ignorar
            </button>
            <button type="button" onClick={() => setConfirmar(true)} disabled={!!ocupado || !texto.trim() || !!r.eliminada_at} className={`${CLASE_BOTON_PRIMARIO} sm:ml-auto max-sm:w-full`}>
              <Send className="h-4 w-4" aria-hidden />
              Publicar respuesta
            </button>
          </div>
        </div>
      )}

      <Hoja
        abierta={confirmar}
        onCerrar={() => setConfirmar(false)}
        titulo={`¿Publicar en ${red}?`}
        descripcion="Confirmar la publicación de la respuesta"
        pie={
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setConfirmar(false)} className={CLASE_BOTON_SECUNDARIO}>
              Cancelar
            </button>
            <button type="button" onClick={publicar} disabled={ocupado === 'publicar'} className={CLASE_BOTON_PRIMARIO}>
              {ocupado === 'publicar' ? 'Publicando…' : 'Sí, publicar'}
            </button>
          </div>
        }
      >
        <p className="mb-2 text-[13px] text-[#7C8176]">Queda pública debajo de la reseña de {r.autor ?? 'la persona'}:</p>
        <p className="whitespace-pre-wrap rounded-xl bg-[#F6F7F2] px-3 py-2.5 text-[13.5px] leading-relaxed text-[#141613]">{texto}</p>
      </Hoja>
    </li>
  );
}
