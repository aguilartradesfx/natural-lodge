'use client';

import { useState } from 'react';
import { ArrowRight, Check, Loader2, Sparkles, X } from 'lucide-react';
import { api, CLASE_INPUT, mensajeError, ErrorCaja } from '@/components/panel/comun';
import { ChipEstado } from '@/components/panel/disenio';
import { DiffView } from '@/components/DiffView';
import type { PromptAgente } from './tipos';

type Integracion = { agentKey: string; antes: string; despues: string; aplicando: boolean; aplicado: boolean };

function Paso({ n, titulo }: { n: number; titulo: string }) {
  return (
    <div className="mb-2.5 flex items-center gap-2.5">
      <span className="grid h-6 w-6 place-items-center rounded-full bg-[#C6F36B] text-[11px] font-semibold text-[#141613]">{n}</span>
      <h3 className="text-[13.5px] font-semibold text-[#141613]">{titulo}</h3>
    </div>
  );
}

/**
 * Asistente de prompts: una idea en palabras simples → Claude la redacta como instrucción
 * → se integra en los agentes elegidos → se aprueba viendo el comparativo. Cada cambio
 * aplicado queda como versión del prompt (se puede deshacer desde el historial).
 */
export function AsistentePrompts({
  prompts,
  inicial,
  onAplicado,
}: {
  prompts: PromptAgente[];
  inicial: string[];
  onAplicado: (agentKey: string, version: number | null) => void;
}) {
  const [idea, setIdea] = useState('');
  const [fragmento, setFragmento] = useState('');
  const [elegidos, setElegidos] = useState<Record<string, boolean>>(() => Object.fromEntries(inicial.map((k) => [k, true])));
  const [generando, setGenerando] = useState(false);
  const [integrando, setIntegrando] = useState(false);
  const [integraciones, setIntegraciones] = useState<Integracion[]>([]);
  const [error, setError] = useState<string | null>(null);

  const claves = Object.keys(elegidos).filter((k) => elegidos[k]);

  async function generar() {
    setError(null);
    setGenerando(true);
    setIntegraciones([]);
    try {
      const r = await api<{ fragment: string }>('/api/prompt-assistant/generate', { method: 'POST', body: { instruction: idea, targetAgents: claves } });
      setFragmento(r.fragment);
    } catch (e) {
      setError(mensajeError(e, 'No se pudo redactar la instrucción.'));
    } finally {
      setGenerando(false);
    }
  }

  async function integrar() {
    if (!claves.length || !fragmento.trim()) return;
    setError(null);
    setIntegrando(true);
    setIntegraciones([]);
    try {
      const res = await Promise.all(
        claves.map(async (agentKey) => {
          const antes = prompts.find((p) => p.agent_key === agentKey)?.system_prompt ?? '';
          const r = await api<{ mergedPrompt: string }>('/api/prompt-assistant/merge', { method: 'POST', body: { agentKey, fragment: fragmento, currentPrompt: antes } });
          return { agentKey, antes, despues: r.mergedPrompt, aplicando: false, aplicado: false };
        }),
      );
      setIntegraciones(res);
    } catch (e) {
      setError(mensajeError(e, 'No se pudo preparar el cambio.'));
    } finally {
      setIntegrando(false);
    }
  }

  async function aplicar(i: number) {
    const m = integraciones[i];
    setIntegraciones((a) => a.map((x, j) => (j === i ? { ...x, aplicando: true } : x)));
    try {
      const r = await api<{ versionNumber: number | null }>(`/api/bot/prompts/${m.agentKey}`, {
        method: 'PATCH',
        body: { system_prompt: m.despues, resumen: `Asistente de prompts: ${idea.trim().slice(0, 140)}` },
      });
      setIntegraciones((a) => a.map((x, j) => (j === i ? { ...x, aplicando: false, aplicado: true } : x)));
      onAplicado(m.agentKey, r.versionNumber);
    } catch (e) {
      setError(mensajeError(e, 'No se pudo guardar el cambio.'));
      setIntegraciones((a) => a.map((x, j) => (j === i ? { ...x, aplicando: false } : x)));
    }
  }

  return (
    <div className="space-y-6">
      <section>
        <Paso n={1} titulo="¿Qué querés agregar o cambiar?" />
        <textarea
          value={idea}
          onChange={(e) => setIdea(e.target.value)}
          rows={3}
          placeholder="Ej.: cuando pregunten por mascotas, decí que solo aceptamos perros pequeños con aviso previo."
          className={`${CLASE_INPUT} resize-y leading-relaxed`}
        />
        <div className="mt-2.5 flex justify-end">
          <button type="button" onClick={generar} disabled={!idea.trim() || generando} className="inline-flex h-10 items-center gap-2 rounded-full bg-[#C6F36B] px-4 text-sm font-semibold text-[#141613] transition hover:brightness-95 disabled:opacity-50 max-lg:min-h-11">
            {generando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
            Redactar instrucción
          </button>
        </div>
      </section>

      {fragmento ? (
        <section>
          <Paso n={2} titulo="Instrucción redactada (podés editarla)" />
          <textarea value={fragmento} onChange={(e) => setFragmento(e.target.value)} rows={7} spellCheck={false} className={`${CLASE_INPUT} resize-y font-mono text-[13px] leading-relaxed`} />
        </section>
      ) : null}

      {fragmento ? (
        <section>
          <Paso n={3} titulo="¿En qué agentes va?" />
          <div className="flex flex-wrap gap-2">
            {prompts.map((p) => {
              const on = !!elegidos[p.agent_key];
              return (
                <button
                  key={p.agent_key}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setElegidos((s) => ({ ...s, [p.agent_key]: !s[p.agent_key] }))}
                  className={`inline-flex min-h-10 items-center gap-2 rounded-full px-3.5 text-[13px] font-medium transition ${on ? 'bg-[#141613] text-white' : 'bg-white text-[#3D4238] ring-1 ring-inset ring-black/[0.08] hover:bg-[#F6F7F2]'}`}
                >
                  {on ? <Check className="h-3.5 w-3.5" /> : null}
                  {p.display_name}
                </button>
              );
            })}
          </div>
          <div className="mt-3 flex justify-end">
            <button type="button" onClick={integrar} disabled={!claves.length || integrando} className="inline-flex h-10 items-center gap-2 rounded-full bg-[#141613] px-4 text-sm font-medium text-white transition hover:bg-black disabled:opacity-50 max-lg:min-h-11">
              {integrando ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowRight className="h-4 w-4" />}
              Ver cómo queda
            </button>
          </div>
        </section>
      ) : null}

      {integraciones.length ? (
        <section className="space-y-3">
          <Paso n={4} titulo="Aprobá cada cambio" />
          {integraciones.map((m, i) => {
            const nombre = prompts.find((p) => p.agent_key === m.agentKey)?.display_name ?? m.agentKey;
            return (
              <div key={m.agentKey} className="rounded-2xl border border-[#E6E7E0] p-3.5">
                <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-[13.5px] font-semibold text-[#141613]">{nombre}</span>
                    {m.aplicado ? <ChipEstado tono="lima">Aplicado</ChipEstado> : null}
                  </div>
                  {!m.aplicado ? (
                    <div className="flex items-center gap-1.5">
                      <button type="button" onClick={() => setIntegraciones((a) => a.filter((_, j) => j !== i))} aria-label={`Descartar el cambio de ${nombre}`} className="grid h-9 w-9 place-items-center rounded-full text-[#7C8176] ring-1 ring-inset ring-black/[0.08] hover:bg-[#F6F7F2] max-lg:h-11 max-lg:w-11">
                        <X className="h-4 w-4" />
                      </button>
                      <button type="button" onClick={() => aplicar(i)} disabled={m.aplicando} className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#141613] px-3.5 text-[13px] font-medium text-white hover:bg-black disabled:opacity-50 max-lg:min-h-11">
                        {m.aplicando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
                        Aplicar
                      </button>
                    </div>
                  ) : null}
                </div>
                <DiffView before={m.antes} after={m.despues} />
                {!m.aplicado ? (
                  <details className="mt-2.5">
                    <summary className="cursor-pointer select-none text-[12px] font-medium text-[#7C8176] hover:text-[#141613]">Editar antes de aplicar</summary>
                    <textarea
                      value={m.despues}
                      onChange={(e) => setIntegraciones((a) => a.map((x, j) => (j === i ? { ...x, despues: e.target.value } : x)))}
                      rows={10}
                      spellCheck={false}
                      className={`${CLASE_INPUT} mt-2 resize-y font-mono text-[12.5px] leading-relaxed`}
                    />
                  </details>
                ) : null}
              </div>
            );
          })}
        </section>
      ) : null}

      {error ? <ErrorCaja mensaje={error} /> : null}
    </div>
  );
}
