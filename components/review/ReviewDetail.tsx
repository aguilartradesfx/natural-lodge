'use client';
import { useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, ExternalLink, Loader2, RotateCw, ThumbsDown, ThumbsUp } from 'lucide-react';
import { SIGNAL_LABELS, type Signal } from '@/lib/conversation-episodes';
import type { AnchorInput, ReviewDetail } from '@/lib/reviews';
import { CLASE_INPUT, ErrorCaja, fechaHora, formatoTelefono, mensajeError } from '@/components/panel/comun';
import { ChipEstado, ETIQUETA, M_ETIQUETA, TARJETA } from '@/components/panel/disenio';

const CALIFICACIONES = [
  { valor: 'bien', etiqueta: 'Estuvo bien' },
  { valor: 'regular', etiqueta: 'Regular' },
  { valor: 'mal', etiqueta: 'Estuvo mal' },
] as const;

type Rating = (typeof CALIFICACIONES)[number]['valor'];

type ReglaGenerada = { trigger_text: string; rule_text: string; kind: string };

const AGENTE: Record<string, string> = { ventas: 'Ventas', soporte: 'Soporte', bigday: 'Evento', escalamiento: 'Escalamiento', sistema: 'Sistema' };
const DESENLACE: Record<string, string> = {
  resuelto: 'Resuelto',
  sin_resolver: 'Sin resolver',
  escalado: 'Escalado',
  derivado_ventas: 'Pasado a ventas',
  indeterminado: 'No se sabe',
};

export function ReviewDetailPanel({
  detalle,
  nombre,
  onCerrar,
  onGuardado,
}: {
  detalle: ReviewDetail;
  nombre?: { nombre: string; id: string };
  onCerrar: () => void;
  onGuardado: () => void;
}) {
  const { review, logs } = detalle;

  const [rating, setRating] = useState<Rating | null>((review.human_rating as Rating) || null);
  const [comentario, setComentario] = useState(review.human_comment || '');
  const [anclajes, setAnclajes] = useState<Record<number, AnchorInput>>(() => Object.fromEntries(detalle.anchors.map((a) => [a.chatbot_log_id, a])));
  const [guardando, setGuardando] = useState(false);
  const [reintentando, setReintentando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reglaGenerada, setReglaGenerada] = useState<ReglaGenerada | null>(null);
  const [errorRegla, setErrorRegla] = useState<string | null>(null);

  const titulo = nombre?.nombre || (review.phone && !review.phone.startsWith('contacto:') ? formatoTelefono(review.phone) || review.phone : 'Contacto sin teléfono');

  function marcar(logId: number, verdict: 'bien' | 'mal') {
    setAnclajes((prev) => {
      const actual = prev[logId];
      const copia = { ...prev };
      // Volver a apretar el mismo pulgar quita la marca.
      if (actual?.verdict === verdict) delete copia[logId];
      else copia[logId] = { chatbot_log_id: logId, verdict, comment: actual?.comment ?? null };
      return copia;
    });
  }

  function comentarAnclaje(logId: number, texto: string) {
    setAnclajes((prev) => {
      const actual = prev[logId];
      if (!actual) return prev;
      return { ...prev, [logId]: { ...actual, comment: texto } };
    });
  }

  async function guardar() {
    if (!rating) {
      setError('Elegí una calificación antes de guardar.');
      return;
    }
    setGuardando(true);
    setError(null);
    setErrorRegla(null);
    setReglaGenerada(null);
    try {
      const res = await fetch(`/api/reviews/${review.id}/feedback`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rating, comment: comentario, anchors: Object.values(anclajes) }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || 'No se pudo guardar');
      if (body.rule) setReglaGenerada(body.rule as ReglaGenerada);
      if (body.ruleError) setErrorRegla(body.ruleError as string);
      // Si no hubo nada que generar ni error, la revisión está cerrada.
      if (!body.rule && !body.ruleError) onGuardado();
    } catch (err) {
      setError(mensajeError(err, 'Error desconocido'));
    } finally {
      setGuardando(false);
    }
  }

  async function reintentarRegla() {
    setReintentando(true);
    setErrorRegla(null);
    try {
      const res = await fetch(`/api/reviews/${review.id}/retry-rule`, { method: 'POST' });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || 'No se pudo generar la regla');
      if (body.rule) setReglaGenerada(body.rule as ReglaGenerada);
      else setErrorRegla('No había comentario para convertir en regla.');
    } catch (err) {
      setErrorRegla(mensajeError(err, 'Error desconocido'));
    } finally {
      setReintentando(false);
    }
  }

  return (
    <section className="space-y-3 lg:space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={onCerrar} className="inline-flex h-10 items-center gap-2 rounded-full bg-white px-3.5 text-[13px] font-medium text-[#141613] ring-1 ring-inset ring-black/[0.08] hover:bg-[#F6F7F2] max-lg:min-h-11">
          <ArrowLeft className="h-4 w-4" aria-hidden />
          Volver
        </button>
        <h2 className="text-[18px] font-semibold tracking-[-0.02em] text-[#141613]">{titulo}</h2>
        <ChipEstado tono="gris" punto={false}>
          {AGENTE[review.agente] ?? review.agente}
        </ChipEstado>
        {nombre ? (
          <Link href={`/contactos/${nombre.id}`} className="inline-flex min-h-10 items-center gap-1 text-[12.5px] font-medium text-[#4D6E16] hover:underline">
            Ver ficha
            <ExternalLink className="h-3.5 w-3.5" aria-hidden />
          </Link>
        ) : null}
      </div>

      <div className="grid gap-3 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)] lg:gap-5">
        {/* Lo que entendió la IA */}
        <div className={`rounded-[19px] border border-[#E9ECE3] bg-white p-[17px] lg:p-6 ${TARJETA}`}>
          <p className={`${M_ETIQUETA} ${ETIQUETA}`}>Lo que entendió la IA</p>
          <p className="mt-2 text-[14px] leading-relaxed text-[#141613]">{review.summary || 'Sin resumen'}</p>
          <dl className="mt-4 divide-y divide-[#E6E7E0] text-[13px]">
            <div className="flex gap-3 py-2">
              <dt className="w-24 shrink-0 text-[#7C8176]">Desenlace</dt>
              <dd className="text-[#141613]">{review.outcome ? (DESENLACE[review.outcome] ?? review.outcome) : '—'}</dd>
            </div>
            <div className="flex gap-3 py-2">
              <dt className="w-24 shrink-0 text-[#7C8176]">Temas</dt>
              <dd className="text-[#141613]">{review.topics.join(', ') || '—'}</dd>
            </div>
            <div className="flex gap-3 py-2">
              <dt className="w-24 shrink-0 text-[#7C8176]">Riesgo</dt>
              <dd className="tabular-nums text-[#141613]">{review.risk_score} / 100</dd>
            </div>
            <div className="flex gap-3 py-2">
              <dt className="w-24 shrink-0 text-[#7C8176]">Señales</dt>
              <dd className="flex flex-wrap gap-1.5">
                {review.signals.length ? review.signals.map((s: Signal) => <ChipEstado key={s} tono={s === 'escalamiento' || s === 'error_bot' ? 'rojo' : 'ambar'}>{SIGNAL_LABELS[s] ?? s}</ChipEstado>) : <span className="text-[#141613]">Ninguna</span>}
              </dd>
            </div>
            <div className="flex gap-3 py-2">
              <dt className="w-24 shrink-0 text-[#7C8176]">Cuándo</dt>
              <dd className="text-[#141613]">{fechaHora(review.window_start)}</dd>
            </div>
          </dl>
        </div>

        {/* La conversación real */}
        <div className={`rounded-[19px] border border-[#E9ECE3] bg-white p-[17px] lg:p-6 ${TARJETA}`}>
          <p className={`${M_ETIQUETA} ${ETIQUETA}`}>La conversación</p>
          <p className="mt-1 text-[12px] text-[#A3A79C]">Marcá con 👍 o 👎 las respuestas del bot y contá qué pasó.</p>
          <div className="mt-3 max-h-[560px] space-y-3 overflow-y-auto rounded-2xl bg-[#F4F5EF] p-3">
            {logs.length === 0 ? <p className="py-6 text-center text-[13px] text-[#7C8176]">No se encontraron los mensajes de esta conversación.</p> : null}
            {logs.map((l) => {
              const marca = anclajes[l.id];
              return (
                <div key={l.id} className="space-y-1.5">
                  {l.message_in ? (
                    <div className="flex justify-end">
                      <p className="max-w-[88%] whitespace-pre-wrap break-words rounded-2xl rounded-br-md bg-[#141613] px-3 py-2 text-[13px] leading-snug text-white">{l.message_in}</p>
                    </div>
                  ) : null}
                  {l.message_out ? (
                    <div className="flex justify-start">
                      <div
                        className={`max-w-[88%] rounded-2xl rounded-bl-md bg-white px-3 py-2 shadow-[0_1px_1px_rgba(0,0,0,0.04)] ${
                          marca ? (marca.verdict === 'mal' ? 'ring-2 ring-[#C2410C]/40' : 'ring-2 ring-[#6FA82B]/50') : ''
                        }`}
                      >
                        <p className="whitespace-pre-wrap break-words text-[13px] leading-snug text-[#141613]">{l.message_out}</p>
                        <div className="mt-1.5 flex items-center gap-1">
                          <BotonMarca activo={marca?.verdict === 'bien'} tono="bien" etiqueta="Esta respuesta estuvo bien" onClick={() => marcar(l.id, 'bien')}>
                            <ThumbsUp className="h-3.5 w-3.5" />
                          </BotonMarca>
                          <BotonMarca activo={marca?.verdict === 'mal'} tono="mal" etiqueta="Esta respuesta estuvo mal" onClick={() => marcar(l.id, 'mal')}>
                            <ThumbsDown className="h-3.5 w-3.5" />
                          </BotonMarca>
                        </div>
                        {marca ? (
                          <input
                            value={marca.comment ?? ''}
                            onChange={(e) => comentarAnclaje(l.id, e.target.value)}
                            placeholder="¿Qué pasó con esta respuesta?"
                            aria-label="Comentario sobre esta respuesta"
                            className={`${CLASE_INPUT} mt-1.5 py-1.5 text-[13px]`}
                          />
                        ) : null}
                      </div>
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Calificación y comentario */}
      <div className={`rounded-[19px] border border-[#E9ECE3] bg-white p-[17px] lg:p-6 ${TARJETA}`}>
        <p className="mb-2 text-[13px] font-semibold text-[#141613]">¿Cómo estuvo?</p>
        <div role="group" aria-label="Calificación" className="flex flex-wrap gap-1.5">
          {CALIFICACIONES.map((c) => (
            <button
              key={c.valor}
              type="button"
              aria-pressed={rating === c.valor}
              onClick={() => setRating(c.valor)}
              className={`inline-flex min-h-10 items-center rounded-full px-4 text-[13px] font-medium transition ${rating === c.valor ? 'bg-[#141613] text-white' : 'bg-white text-[#3D4238] ring-1 ring-inset ring-black/[0.08] hover:bg-[#F6F7F2]'}`}
            >
              {c.etiqueta}
            </button>
          ))}
        </div>

        <label htmlFor="comentario-revision" className="mb-1.5 mt-4 block text-[12px] font-medium text-[#7C8176]">
          ¿Qué debería haber hecho el bot?
        </label>
        <textarea
          id="comentario-revision"
          value={comentario}
          onChange={(e) => setComentario(e.target.value)}
          rows={3}
          placeholder="Ej.: cuando pregunten cómo llegar desde Liberia, ofrecé primero el traslado del lodge con el precio."
          className={`${CLASE_INPUT} resize-y leading-relaxed`}
        />
        <p className="mt-1.5 text-[11.5px] text-[#A3A79C]">Si escribís un comentario, la IA propone una regla. Nada cambia en el bot hasta que la apruebes y la apliques al prompt.</p>

        {error ? (
          <div className="mt-3">
            <ErrorCaja mensaje={error} />
          </div>
        ) : null}

        <button type="button" onClick={guardar} disabled={guardando} className="mt-4 inline-flex h-10 items-center gap-2 rounded-full bg-[#141613] px-5 text-sm font-medium text-white transition hover:bg-black disabled:opacity-60 max-lg:min-h-11 max-lg:w-full max-lg:justify-center">
          {guardando ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
          Guardar revisión
        </button>
      </div>

      {reglaGenerada ? (
        <div className="rounded-[19px] bg-[#EEF8D6] p-[17px] lg:p-6">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#4A6B17]">{reglaGenerada.kind === 'conflicto' ? 'Esta regla ya existe' : 'Regla propuesta'}</p>
          {reglaGenerada.kind === 'conflicto' ? (
            <p className="mt-2 text-[13px] leading-relaxed text-[#2F4A0C]">
              El prompt ya cubre esto: el bot no siguió una regla que ya tenía. Revisala en <b>Reglas por revisar</b> para decidir qué hacer.
            </p>
          ) : (
            <>
              <p className="mt-2 text-[13px] leading-relaxed text-[#2F4A0C]">
                <b>Cuándo:</b> {reglaGenerada.trigger_text}
              </p>
              <p className="mt-1 text-[13px] leading-relaxed text-[#2F4A0C]">
                <b>Qué debe hacer:</b> {reglaGenerada.rule_text}
              </p>
              <p className="mt-2 text-[12px] text-[#4A6B17]">Queda pendiente de tu aprobación en «Reglas por revisar». El bot todavía no cambió.</p>
            </>
          )}
          <button type="button" onClick={onGuardado} className="mt-3 inline-flex h-10 items-center rounded-full bg-white px-4 text-[13px] font-medium text-[#141613] ring-1 ring-inset ring-black/[0.08] max-lg:min-h-11">
            Volver a las conversaciones
          </button>
        </div>
      ) : null}

      {errorRegla ? (
        <div className="rounded-[19px] border border-[#E9ECE3] bg-white p-[17px] lg:p-6">
          <p className="text-[13px] leading-relaxed text-[#3D4238]">{errorRegla}</p>
          <button type="button" onClick={reintentarRegla} disabled={reintentando} className="mt-3 inline-flex h-10 items-center gap-2 rounded-full bg-white px-4 text-[13px] font-medium text-[#141613] ring-1 ring-inset ring-black/[0.08] disabled:opacity-60 max-lg:min-h-11">
            {reintentando ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <RotateCw className="h-4 w-4" aria-hidden />}
            Reintentar generar regla
          </button>
        </div>
      ) : null}
    </section>
  );
}

function BotonMarca({ activo, tono, etiqueta, onClick, children }: { activo: boolean; tono: 'bien' | 'mal'; etiqueta: string; onClick: () => void; children: React.ReactNode }) {
  const color = activo ? (tono === 'bien' ? 'bg-[#EEF8D6] text-[#4A6B17]' : 'bg-[#FCEAE2] text-[#B03A0B]') : 'text-[#A3A79C] hover:bg-[#F4F5EF] hover:text-[#3D4238]';
  return (
    <button type="button" aria-pressed={activo} aria-label={etiqueta} onClick={onClick} className={`grid h-8 w-8 place-items-center rounded-full transition max-lg:h-10 max-lg:w-10 ${color}`}>
      {children}
    </button>
  );
}
