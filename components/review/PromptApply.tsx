'use client';
import { useState } from 'react';
import { Check, FileText, History, Loader2, RotateCcw, Wand2 } from 'lucide-react';
import { DiffView } from '@/components/DiffView';
import type { RuleRow } from '@/lib/reviews';
import type { PromptVersion } from '@/lib/prompt-versions';
import type { PromptAgente } from '@/components/bot/tipos';
import { ErrorCaja, fechaHora, mensajeError, PastillasFiltro, Vacio } from '@/components/panel/comun';
import { ChipEstado, ETIQUETA, M_ETIQUETA, M_TITULO, TARJETA, TITULO_TARJETA } from '@/components/panel/disenio';

type Preparado = { before: string; after: string; ruleIds: number[] };

export function PromptApply({
  prompts,
  rules,
  versiones,
  onCambio,
}: {
  prompts: PromptAgente[];
  rules: RuleRow[];
  versiones: Record<string, PromptVersion[]>;
  onCambio: () => void;
}) {
  const [agente, setAgente] = useState(prompts[0]?.agent_key || 'ventas');
  const [preparado, setPreparado] = useState<Preparado | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [verHistorial, setVerHistorial] = useState(false);

  const pendientes = rules.filter((r) => r.agent_key === agente);
  const historial = versiones[agente] || [];
  const nombre = prompts.find((p) => p.agent_key === agente)?.display_name ?? agente;

  async function preparar() {
    setOcupado(true);
    setError(null);
    setAviso(null);
    try {
      const res = await fetch(`/api/prompts/${agente}/prepare`, { method: 'POST' });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || 'No se pudo preparar el cambio');
      setPreparado({ before: body.before, after: body.after, ruleIds: body.ruleIds });
    } catch (err) {
      setError(mensajeError(err, 'Error desconocido'));
    } finally {
      setOcupado(false);
    }
  }

  async function aplicar() {
    if (!preparado) return;
    setOcupado(true);
    setError(null);
    try {
      const res = await fetch(`/api/prompts/${agente}/apply`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ systemPrompt: preparado.after, ruleIds: preparado.ruleIds }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || 'No se pudo aplicar el cambio');
      setPreparado(null);
      setAviso(`Listo. El prompt de ${nombre} quedó en la versión ${body.versionNumber}.`);
      onCambio();
    } catch (err) {
      setError(mensajeError(err, 'Error desconocido'));
    } finally {
      setOcupado(false);
    }
  }

  async function restaurar(versionId: number, versionNumber: number) {
    if (!window.confirm(`¿Restaurar el prompt de ${nombre} a la versión ${versionNumber}?`)) return;
    setOcupado(true);
    setError(null);
    try {
      const res = await fetch(`/api/prompts/${agente}/restore`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ versionId }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || 'No se pudo restaurar');
      setAviso(`Restaurado. El prompt quedó en la versión ${body.versionNumber}.`);
      onCambio();
    } catch (err) {
      setError(mensajeError(err, 'Error desconocido'));
    } finally {
      setOcupado(false);
    }
  }

  return (
    <section className={`rounded-[19px] border border-[#E9ECE3] bg-white p-[17px] lg:p-6 ${TARJETA}`}>
      <p className={`${M_ETIQUETA} ${ETIQUETA}`}>Segunda aprobación</p>
      <h2 className={`mt-1 ${M_TITULO} ${TITULO_TARJETA}`}>Aplicar al prompt</h2>
      <p className="mt-1 text-[12.5px] text-[#7C8176]">Acá se ve el texto exacto que va a entrar al prompt del agente. Nada cambia hasta que lo apliques.</p>

      <PastillasFiltro
        etiqueta="Agente"
        className="mt-4"
        opciones={prompts.map((p) => {
          const n = rules.filter((r) => r.agent_key === p.agent_key).length;
          return { id: p.agent_key, label: `${p.display_name}${n ? ` (${n})` : ''}` };
        })}
        valor={agente}
        onCambiar={(k) => {
          setAgente(k);
          setPreparado(null);
          setAviso(null);
          setError(null);
        }}
      />

      {aviso ? <p className="mt-4 rounded-xl bg-[#EEF8D6] px-4 py-2.5 text-[13px] text-[#2F4A0C]">{aviso}</p> : null}
      {error ? (
        <div className="mt-4">
          <ErrorCaja mensaje={error} />
        </div>
      ) : null}

      {pendientes.length === 0 ? (
        <div className="mt-4">
          <Vacio icono={<FileText className="h-5 w-5" />} texto={`No hay reglas aprobadas esperando para ${nombre}.`} />
        </div>
      ) : (
        <div className="mt-4 rounded-2xl bg-[#F4F5EF] p-4">
          <p className="text-[12px] font-semibold uppercase tracking-[0.12em] text-[#7C8176]">
            {pendientes.length} regla{pendientes.length === 1 ? '' : 's'} lista{pendientes.length === 1 ? '' : 's'} para integrar
          </p>
          <ul className="mt-2 space-y-2">
            {pendientes.map((r) => (
              <li key={r.id} className="text-[13px] leading-relaxed text-[#3D4238]">
                <b className="font-semibold text-[#141613]">{r.trigger_text}</b> → {r.rule_text}
              </li>
            ))}
          </ul>
          {!preparado ? (
            <button type="button" onClick={preparar} disabled={ocupado} className="mt-4 inline-flex h-10 items-center gap-2 rounded-full bg-[#141613] px-5 text-sm font-medium text-white hover:bg-black disabled:opacity-60 max-lg:min-h-11">
              {ocupado ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Wand2 className="h-4 w-4" aria-hidden />}
              Preparar cambio
            </button>
          ) : null}
        </div>
      )}

      {preparado ? (
        <div className="mt-4">
          <p className="mb-2 text-[13px] font-semibold text-[#141613]">Esto es lo que va a cambiar</p>
          <DiffView before={preparado.before} after={preparado.after} />
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" onClick={aplicar} disabled={ocupado} className="inline-flex h-10 items-center gap-2 rounded-full bg-[#C6F36B] px-5 text-sm font-semibold text-[#141613] hover:brightness-95 disabled:opacity-60 max-lg:min-h-11">
              {ocupado ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Check className="h-4 w-4" aria-hidden />}
              Aplicar al prompt
            </button>
            <button type="button" onClick={() => setPreparado(null)} className="inline-flex h-10 items-center rounded-full bg-white px-4 text-[13px] font-medium text-[#141613] ring-1 ring-inset ring-black/[0.08] hover:bg-[#F6F7F2] max-lg:min-h-11">
              Descartar
            </button>
          </div>
        </div>
      ) : null}

      <div className="mt-6 border-t border-[#E6E7E0] pt-4">
        <button type="button" onClick={() => setVerHistorial((v) => !v)} aria-expanded={verHistorial} className="inline-flex h-10 items-center gap-2 rounded-full bg-white px-4 text-[13px] font-medium text-[#141613] ring-1 ring-inset ring-black/[0.08] hover:bg-[#F6F7F2] max-lg:min-h-11">
          <History className="h-4 w-4" aria-hidden />
          {verHistorial ? 'Ocultar historial' : `Historial de ${nombre} (${historial.length})`}
        </button>

        {verHistorial ? (
          <ul className="mt-3 divide-y divide-[#E6E7E0]">
            {historial.map((v, i) => (
              <li key={v.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-3">
                <span className="rounded-full bg-[#F0F1EC] px-2 py-0.5 text-[12px] font-semibold tabular-nums text-[#141613]">v{v.version_number}</span>
                <span className="min-w-0 flex-1 text-[13px] text-[#3D4238]">{v.change_summary || '—'}</span>
                <span className="text-[11.5px] text-[#A3A79C]">
                  {fechaHora(v.created_at)}
                  {v.created_by ? ` · ${v.created_by}` : ''}
                </span>
                {i === 0 ? (
                  <ChipEstado tono="lima">Actual</ChipEstado>
                ) : (
                  <button type="button" onClick={() => restaurar(v.id, v.version_number)} disabled={ocupado} className="inline-flex h-8 items-center gap-1.5 rounded-full bg-white px-3 text-[12.5px] font-medium text-[#141613] ring-1 ring-inset ring-black/[0.08] hover:bg-[#F6F7F2] disabled:opacity-60 max-lg:min-h-10">
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden />
                    Restaurar
                  </button>
                )}
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </section>
  );
}
