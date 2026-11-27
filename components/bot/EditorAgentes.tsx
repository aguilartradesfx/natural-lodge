'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { CalendarDays, Check, History, Info, Loader2, RotateCcw } from 'lucide-react';
import { api, CLASE_INPUT, Campo, Hoja, fechaHora, mensajeError } from '@/components/panel/comun';
import { ETIQUETA, SEGMENTO_CONTENEDOR, segmento, SegmentoMovil, TARJETA, TITULO_TARJETA, M_TITULO, ChipEstado } from '@/components/panel/disenio';
import { DiffView } from '@/components/DiffView';
import type { PromptVersion } from '@/lib/prompt-versions';
import { Interruptor } from './Interruptor';
import { ROL_AGENTE, type PromptAgente } from './tipos';

/** "a, b , c" → ["a","b","c"], sin vacíos ni duplicados. */
function partirPalabras(texto: string): string[] {
  return [...new Set(texto.split(',').map((p) => p.trim().toLowerCase()).filter(Boolean))];
}

/**
 * Editor de los prompts de los agentes (Soporte, Ventas y el agente de evento), con el
 * historial de versiones. Guardar crea una versión: se puede volver atrás desde acá.
 */
export function EditorAgentes(props: {
  prompts: PromptAgente[];
  versiones: Record<string, PromptVersion[]>;
  seleccion: string;
  onSeleccion: (k: string) => void;
  onAviso: (texto: string, tono?: 'ok' | 'error') => void;
}) {
  const actual = props.prompts.find((p) => p.agent_key === props.seleccion) ?? props.prompts[0];
  if (!actual) return null;
  // La clave reinicia el formulario al cambiar de agente o cuando el servidor trae otra versión.
  return <Formulario key={`${actual.agent_key}:${actual.updated_at}`} {...props} actual={actual} />;
}

function Formulario({
  prompts,
  versiones,
  onSeleccion,
  onAviso,
  actual,
}: {
  prompts: PromptAgente[];
  versiones: Record<string, PromptVersion[]>;
  onSeleccion: (k: string) => void;
  onAviso: (texto: string, tono?: 'ok' | 'error') => void;
  actual: PromptAgente;
}) {
  const router = useRouter();
  const esEvento = actual.is_event === true;

  const [texto, setTexto] = useState(actual.system_prompt);
  const [nombre, setNombre] = useState(actual.display_name);
  const [palabras, setPalabras] = useState((actual.keywords ?? []).join(', '));
  const [activo, setActivo] = useState(actual.is_enabled !== false);
  const [guardando, setGuardando] = useState(false);
  const [verHistorial, setVerHistorial] = useState(false);

  const cambioTexto = texto !== actual.system_prompt;
  const cambioEvento =
    esEvento && (nombre.trim() !== actual.display_name || palabras !== (actual.keywords ?? []).join(', ') || activo !== (actual.is_enabled !== false));
  const sucio = cambioTexto || cambioEvento;
  const historial = versiones[actual.agent_key] ?? [];

  async function guardar() {
    setGuardando(true);
    try {
      const cuerpo: Record<string, unknown> = {};
      if (cambioTexto) cuerpo.system_prompt = texto;
      if (cambioEvento) {
        cuerpo.display_name = nombre.trim() || actual.display_name;
        cuerpo.keywords = partirPalabras(palabras);
        cuerpo.is_enabled = activo;
      }
      const r = await api<{ versionNumber: number | null }>(`/api/bot/prompts/${actual.agent_key}`, { method: 'PATCH', body: cuerpo });
      onAviso(r.versionNumber ? `Guardado. Quedó la versión ${r.versionNumber} en el historial.` : 'Guardado.');
      router.refresh();
    } catch (e) {
      onAviso(mensajeError(e, 'No se pudo guardar el prompt.'), 'error');
    } finally {
      setGuardando(false);
    }
  }

  function descartar() {
    setTexto(actual.system_prompt);
    setNombre(actual.display_name);
    setPalabras((actual.keywords ?? []).join(', '));
    setActivo(actual.is_enabled !== false);
  }

  const opciones = prompts.map((p) => ({ id: p.agent_key, label: p.display_name }));

  return (
    <section aria-labelledby="editor-agentes" className={`rounded-[19px] border border-[#E9ECE3] bg-white p-[17px] lg:p-6 ${TARJETA}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className={`text-[10px] font-semibold uppercase tracking-[0.14em] text-[#6F7568] ${ETIQUETA}`}>Agentes</p>
          <h2 id="editor-agentes" className={`mt-1 ${M_TITULO} ${TITULO_TARJETA}`}>
            Qué sabe y cómo habla cada agente
          </h2>
        </div>
        <div className="hidden lg:block">
        <div role="tablist" aria-label="Agente" className={SEGMENTO_CONTENEDOR}>
          {prompts.map((p) => (
            <button key={p.agent_key} role="tab" aria-selected={p.agent_key === actual.agent_key} type="button" onClick={() => onSeleccion(p.agent_key)} className={segmento(p.agent_key === actual.agent_key)}>
              {p.display_name}
              {p.is_event ? <span className={`ml-1.5 inline-block h-1.5 w-1.5 rounded-full align-middle ${p.is_enabled === false ? 'bg-[#A3A79C]' : 'bg-[#6FA82B]'}`} aria-hidden /> : null}
            </button>
          ))}
        </div>
        </div>
      </div>

      <SegmentoMovil etiqueta="Agente" opciones={opciones} valor={actual.agent_key} onCambiar={onSeleccion} className="mt-3.5 lg:hidden" />

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <ChipEstado tono={esEvento ? (activo ? 'lima' : 'gris') : 'cielo'}>{esEvento ? (activo ? 'Evento encendido' : 'Evento apagado') : (ROL_AGENTE[actual.agent_key] ?? actual.agent_key)}</ChipEstado>
        {actual.description ? <p className="min-w-0 text-[12.5px] leading-relaxed text-[#7C8176] lg:text-[13px]">{actual.description}</p> : null}
      </div>

      {esEvento ? (
        <div className="mt-4 rounded-2xl bg-[#F4F5EF] p-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-start gap-2.5">
              <CalendarDays className="mt-0.5 h-4 w-4 shrink-0 text-[#4D6E16]" aria-hidden />
              <div className="min-w-0">
                <p className="text-[13.5px] font-semibold text-[#141613]">Configuración del evento</p>
                <p className="text-[12px] text-[#7C8176]">
                  {activo ? 'Contesta cuando el mensaje trae una de sus palabras.' : 'Apagado: el bot ignora el evento y atiende Ventas (o Soporte si hay reserva).'}
                </p>
              </div>
            </div>
            <Interruptor encendido={activo} onCambiar={setActivo} etiqueta={activo ? 'Apagar el evento' : 'Encender el evento'} />
          </div>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <Campo label="Nombre del evento" ayuda="Es el nombre de la pestaña.">
              <input value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder="Big Day Caño Negro" className={CLASE_INPUT} />
            </Campo>
            <Campo label="Palabras que lo activan" ayuda="Separadas por coma. Si el mensaje trae alguna, contesta este agente.">
              <input value={palabras} onChange={(e) => setPalabras(e.target.value)} placeholder="big day, avistamiento, ebird" className={CLASE_INPUT} />
            </Campo>
          </div>
          {partirPalabras(palabras).length === 0 ? (
            <p className="mt-2 text-[12px] font-medium text-[#8A5300]">Sin palabras este agente nunca se activa, aunque esté encendido.</p>
          ) : null}
        </div>
      ) : null}

      <div className="mb-2 mt-5 flex items-center justify-between">
        <label htmlFor="prompt-agente" className="text-[12px] font-medium text-[#7C8176]">
          Instrucciones (prompt)
        </label>
        <span className="text-[11.5px] tabular-nums text-[#A3A79C]">{texto.length.toLocaleString('es-CR')} caracteres</span>
      </div>
      <textarea
        id="prompt-agente"
        value={texto}
        onChange={(e) => setTexto(e.target.value)}
        spellCheck={false}
        className={`${CLASE_INPUT} resize-y font-mono text-[13px] leading-[1.7] max-lg:h-[380px] lg:min-h-[480px] lg:text-[12.5px]`}
      />

      <p className="mt-3 flex items-start gap-2 rounded-xl bg-[#EEF8D6] px-3 py-2.5 text-[12px] leading-relaxed text-[#3D4238]">
        <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#4D6E16]" aria-hidden />
        <span>
          El panel le suma solo el contexto de cada persona (nombre, tipo, idioma, reserva, consulta abierta, hora de Costa Rica) y las reglas del canal (pasar al equipo,
          registrar consultas). No hace falta escribirlos acá. Los cambios valen desde el siguiente mensaje.
        </span>
      </p>

      <div className="mt-4 flex flex-col gap-3 border-t border-[#E6E7E0] pt-4 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-[11.5px] text-[#A3A79C]">
          Última edición {fechaHora(actual.updated_at)}
          {actual.updated_by ? ` · ${actual.updated_by}` : ''}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => setVerHistorial(true)} className="inline-flex h-10 items-center gap-2 rounded-full px-3.5 text-[13px] font-medium text-[#3D4238] ring-1 ring-inset ring-black/[0.08] transition hover:bg-[#F6F7F2] max-lg:min-h-11">
            <History className="h-4 w-4" aria-hidden />
            Historial ({historial.length})
          </button>
          {sucio ? (
            <button type="button" onClick={descartar} className="inline-flex h-10 items-center gap-2 rounded-full px-3.5 text-[13px] font-medium text-[#7C8176] transition hover:text-[#141613] max-lg:min-h-11">
              <RotateCcw className="h-4 w-4" aria-hidden />
              Descartar
            </button>
          ) : null}
          <button
            type="button"
            onClick={guardar}
            disabled={!sucio || guardando}
            className="inline-flex h-10 items-center justify-center gap-2 rounded-full bg-[#141613] px-5 text-sm font-medium text-white transition hover:bg-black disabled:cursor-not-allowed disabled:opacity-40 max-lg:min-h-11 max-lg:flex-1"
          >
            {guardando ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Check className="h-4 w-4" aria-hidden />}
            Guardar cambios
          </button>
        </div>
      </div>

      <HistorialVersiones
        abierta={verHistorial}
        onCerrar={() => setVerHistorial(false)}
        agente={actual}
        versiones={historial}
        onRestaurado={(n) => {
          setVerHistorial(false);
          onAviso(`Restaurado. El prompt quedó en la versión ${n}.`);
          router.refresh();
        }}
        onError={(m) => onAviso(m, 'error')}
      />
    </section>
  );
}

function HistorialVersiones({
  abierta,
  onCerrar,
  agente,
  versiones,
  onRestaurado,
  onError,
}: {
  abierta: boolean;
  onCerrar: () => void;
  agente: PromptAgente;
  versiones: PromptVersion[];
  onRestaurado: (n: number) => void;
  onError: (m: string) => void;
}) {
  const [viendo, setViendo] = useState<number | null>(null);
  const [ocupado, setOcupado] = useState<number | null>(null);

  async function restaurar(v: PromptVersion) {
    if (!window.confirm(`¿Volver el prompt de ${agente.display_name} a la versión ${v.version_number}? Queda como una versión nueva: se puede deshacer.`)) return;
    setOcupado(v.id);
    try {
      const r = await api<{ versionNumber: number }>(`/api/prompts/${agente.agent_key}/restore`, { method: 'POST', body: { versionId: v.id } });
      onRestaurado(r.versionNumber);
    } catch (e) {
      onError(mensajeError(e, 'No se pudo restaurar la versión.'));
    } finally {
      setOcupado(null);
    }
  }

  return (
    <Hoja abierta={abierta} onCerrar={onCerrar} titulo={`Historial · ${agente.display_name}`} descripcion="Versiones guardadas del prompt. Restaurar crea una versión nueva." mostrarDescripcion ancho="sm:max-w-2xl">
      {versiones.length === 0 ? (
        <p className="py-6 text-center text-[13px] text-[#7C8176]">Todavía no hay versiones. La primera se guarda la próxima vez que cambies el prompt.</p>
      ) : (
        <ul className="divide-y divide-[#E6E7E0]">
          {versiones.map((v, i) => {
            const esActual = v.system_prompt.trim() === agente.system_prompt.trim() && i === 0;
            return (
              <li key={v.id} className="py-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full bg-[#F0F1EC] px-2 py-0.5 text-[12px] font-semibold tabular-nums text-[#141613]">v{v.version_number}</span>
                  {esActual ? <ChipEstado tono="lima">Actual</ChipEstado> : null}
                  <span className="min-w-0 flex-1 text-[13px] text-[#3D4238]">{v.change_summary || '—'}</span>
                </div>
                <p className="mt-1 text-[11.5px] text-[#A3A79C]">
                  {fechaHora(v.created_at)}
                  {v.created_by ? ` · ${v.created_by}` : ''}
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <button type="button" onClick={() => setViendo(viendo === v.id ? null : v.id)} className="inline-flex h-8 items-center rounded-full px-3 text-[12.5px] font-medium text-[#3D4238] ring-1 ring-inset ring-black/[0.08] hover:bg-[#F6F7F2] max-lg:min-h-10">
                    {viendo === v.id ? 'Ocultar cambios' : 'Ver diferencias con el actual'}
                  </button>
                  {!esActual ? (
                    <button type="button" disabled={ocupado !== null} onClick={() => restaurar(v)} className="inline-flex h-8 items-center gap-1.5 rounded-full bg-[#141613] px-3 text-[12.5px] font-medium text-white hover:bg-black disabled:opacity-50 max-lg:min-h-10">
                      {ocupado === v.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RotateCcw className="h-3.5 w-3.5" />}
                      Restaurar
                    </button>
                  ) : null}
                </div>
                {viendo === v.id ? (
                  <div className="mt-3">
                    <p className="mb-1.5 text-[11.5px] text-[#7C8176]">En rojo lo que tiene el actual y no esta versión; en verde lo que volvería.</p>
                    <DiffView before={agente.system_prompt} after={v.system_prompt} />
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </Hoja>
  );
}
