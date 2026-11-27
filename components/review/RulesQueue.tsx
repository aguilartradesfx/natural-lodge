'use client';
import { useState } from 'react';
import { AlertTriangle, Check, ListChecks, Loader2, Pencil, X } from 'lucide-react';
import type { RuleRow } from '@/lib/reviews';
import type { PromptAgente } from '@/components/bot/tipos';
import { CLASE_INPUT, ErrorCaja, fechaCorta, mensajeError, Vacio } from '@/components/panel/comun';
import { ChipEstado, ETIQUETA, M_ETIQUETA, M_TITULO, TARJETA, TITULO_TARJETA } from '@/components/panel/disenio';

export function RulesQueue({ rules, prompts, onCambio }: { rules: RuleRow[]; prompts: PromptAgente[]; onCambio: () => void }) {
  const nuevas = rules.filter((r) => r.kind === 'nueva');
  const conflictos = rules.filter((r) => r.kind === 'conflicto');
  const nombreAgente = (k: string) => prompts.find((p) => p.agent_key === k)?.display_name ?? k;

  return (
    <section className={`rounded-[19px] border border-[#E9ECE3] bg-white p-[17px] lg:p-6 ${TARJETA}`}>
      <p className={`${M_ETIQUETA} ${ETIQUETA}`}>Primera aprobación</p>
      <h2 className={`mt-1 ${M_TITULO} ${TITULO_TARJETA}`}>Reglas por revisar</h2>
      <p className="mt-1 text-[12.5px] text-[#7C8176]">Nada de esto toca al bot todavía. Aprobar una regla la deja lista para el siguiente paso: ver el texto exacto que entra al prompt.</p>

      {nuevas.length === 0 && conflictos.length === 0 ? (
        <div className="mt-4">
          <Vacio icono={<ListChecks className="h-5 w-5" />} texto="No hay reglas pendientes. Aparecen acá cuando alguien deja un comentario al revisar una conversación." />
        </div>
      ) : null}

      <ul className="mt-4 space-y-3">
        {nuevas.map((r) => (
          <TarjetaRegla key={r.id} regla={r} agente={nombreAgente(r.agent_key)} onCambio={onCambio} />
        ))}
      </ul>

      {conflictos.length > 0 ? (
        <>
          <h3 className="mt-7 flex items-center gap-2 text-[13px] font-semibold text-[#8A5300]">
            <AlertTriangle className="h-4 w-4" aria-hidden />
            El bot desobedeció una regla que ya tenía
          </h3>
          <p className="mt-1 text-[12.5px] text-[#7C8176]">Estas no se pueden aprobar: el prompt ya las contiene y agregarlas otra vez solo lo infla. Lo que hay que revisar es por qué el bot no las siguió.</p>
          <ul className="mt-3 space-y-3">
            {conflictos.map((r) => (
              <TarjetaRegla key={r.id} regla={r} agente={nombreAgente(r.agent_key)} onCambio={onCambio} />
            ))}
          </ul>
        </>
      ) : null}
    </section>
  );
}

function TarjetaRegla({ regla, agente, onCambio }: { regla: RuleRow; agente: string; onCambio: () => void }) {
  const [editando, setEditando] = useState(false);
  const [trigger, setTrigger] = useState(regla.trigger_text);
  const [texto, setTexto] = useState(regla.rule_text);
  const [motivo, setMotivo] = useState('');
  const [rechazando, setRechazando] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const esConflicto = regla.kind === 'conflicto';

  async function accionar(action: 'aprobar' | 'rechazar') {
    setOcupado(true);
    setError(null);
    try {
      const res = await fetch(`/api/rules/${regla.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(action === 'aprobar' ? { action, rule_text: texto, trigger_text: trigger } : { action, rejection_reason: motivo }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || 'No se pudo actualizar la regla');
      onCambio();
    } catch (err) {
      setError(mensajeError(err, 'Error desconocido'));
    } finally {
      setOcupado(false);
    }
  }

  return (
    <li className={`rounded-2xl border p-4 ${esConflicto ? 'border-[#F3D9B5] bg-[#FFFBF4]' : 'border-[#E6E7E0]'}`}>
      <div className="mb-2.5 flex flex-wrap items-center gap-2">
        <ChipEstado tono="cielo">{agente}</ChipEstado>
        {regla.source_review_id ? <span className="text-[12px] text-[#A3A79C]">de la conversación #{regla.source_review_id}</span> : null}
        <span className="ml-auto text-[12px] text-[#A3A79C]">{fechaCorta(regla.created_at)}</span>
      </div>

      {editando ? (
        <div className="space-y-2">
          <label className="block">
            <span className="mb-1 block text-[12px] font-medium text-[#7C8176]">Cuándo aplica</span>
            <input value={trigger} onChange={(e) => setTrigger(e.target.value)} className={CLASE_INPUT} />
          </label>
          <label className="block">
            <span className="mb-1 block text-[12px] font-medium text-[#7C8176]">Qué debe hacer</span>
            <textarea value={texto} onChange={(e) => setTexto(e.target.value)} rows={4} className={`${CLASE_INPUT} resize-y leading-relaxed`} />
          </label>
        </div>
      ) : (
        <>
          <p className="text-[13.5px] leading-relaxed text-[#3D4238]">
            <b className="font-semibold text-[#141613]">Cuándo:</b> {trigger}
          </p>
          <p className="mt-1 text-[13.5px] leading-relaxed text-[#3D4238]">
            <b className="font-semibold text-[#141613]">Qué debe hacer:</b> {texto}
          </p>
        </>
      )}

      {regla.rationale ? <p className="mt-2 text-[12.5px] italic text-[#7C8176]">«{regla.rationale}»</p> : null}

      {esConflicto && regla.conflict_excerpt ? (
        <div className="mt-3 rounded-xl bg-white p-3 shadow-[inset_3px_0_0_#E0A030]">
          <p className="mb-1 text-[11.5px] font-medium text-[#8A5300]">Ya está en el prompt:</p>
          <p className="whitespace-pre-wrap text-[12.5px] leading-relaxed text-[#3D4238]">{regla.conflict_excerpt}</p>
        </div>
      ) : null}

      {rechazando ? (
        <input value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="¿Por qué la rechazás? (opcional)" aria-label="Motivo del rechazo" className={`${CLASE_INPUT} mt-3`} />
      ) : null}

      {error ? (
        <div className="mt-3">
          <ErrorCaja mensaje={error} />
        </div>
      ) : null}

      <div className="mt-3 flex flex-wrap items-center gap-2">
        {!esConflicto ? (
          <>
            <button type="button" onClick={() => accionar('aprobar')} disabled={ocupado} className="inline-flex h-10 items-center gap-2 rounded-full bg-[#141613] px-4 text-[13px] font-medium text-white hover:bg-black disabled:opacity-60 max-lg:min-h-11">
              {ocupado ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Check className="h-4 w-4" aria-hidden />}
              {editando ? 'Guardar y aprobar' : 'Aprobar'}
            </button>
            <button type="button" onClick={() => setEditando((v) => !v)} className="inline-flex h-10 items-center gap-2 rounded-full bg-white px-4 text-[13px] font-medium text-[#141613] ring-1 ring-inset ring-black/[0.08] hover:bg-[#F6F7F2] max-lg:min-h-11">
              <Pencil className="h-4 w-4" aria-hidden />
              {editando ? 'Cancelar edición' : 'Editar'}
            </button>
          </>
        ) : null}
        <button
          type="button"
          onClick={() => (rechazando ? accionar('rechazar') : setRechazando(true))}
          disabled={ocupado}
          className="inline-flex h-10 items-center gap-2 rounded-full bg-white px-4 text-[13px] font-medium text-[#C2410C] ring-1 ring-inset ring-[#C2410C]/25 hover:bg-[#FDF3EE] disabled:opacity-60 max-lg:min-h-11"
        >
          <X className="h-4 w-4" aria-hidden />
          {rechazando ? 'Confirmar rechazo' : 'Rechazar'}
        </button>
      </div>
    </li>
  );
}
