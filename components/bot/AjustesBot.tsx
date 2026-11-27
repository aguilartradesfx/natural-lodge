'use client';

import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { api, CLASE_INPUT, Campo, ErrorCaja, Hoja, mensajeError } from '@/components/panel/comun';
import type { AjustesBotConfig } from '@/lib/ajustes';
import { Interruptor } from './Interruptor';

/** Ajustes finos del asistente (bot_config). Se abren desde /bot. */
export function AjustesBot({
  abierta,
  onCerrar,
  inicial,
  correosAviso,
  onGuardado,
}: {
  abierta: boolean;
  onCerrar: () => void;
  inicial: AjustesBotConfig;
  correosAviso: string[];
  onGuardado: (c: AjustesBotConfig) => void;
}) {
  const [c, setC] = useState(inicial);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function guardar() {
    setGuardando(true);
    setError(null);
    try {
      const r = await api<{ config: AjustesBotConfig }>('/api/bot/config', { method: 'PATCH', body: c });
      onGuardado(r.config);
    } catch (e) {
      setError(mensajeError(e, 'No se pudieron guardar los ajustes.'));
    } finally {
      setGuardando(false);
    }
  }

  const fila = (titulo: string, texto: string, clave: 'crear_tarea' | 'registrar_consultas' | 'avisos_por_correo', deshabilitado = false) => (
    <div className="flex items-start justify-between gap-3 py-3">
      <div className="min-w-0">
        <p className="text-[13.5px] font-medium text-[#141613]">{titulo}</p>
        <p className="mt-0.5 text-[12px] leading-snug text-[#7C8176]">{texto}</p>
      </div>
      <Interruptor encendido={c[clave]} onCambiar={(v) => setC((x) => ({ ...x, [clave]: v }))} etiqueta={titulo} ocupado={deshabilitado} />
    </div>
  );

  return (
    <Hoja
      abierta={abierta}
      onCerrar={onCerrar}
      titulo="Ajustes del asistente"
      descripcion="Cuánto espera antes de contestar y qué hace cuando pasa una conversación al equipo."
      mostrarDescripcion
      pie={
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onCerrar} className="inline-flex h-10 items-center rounded-full px-4 text-sm font-medium text-[#3D4238] ring-1 ring-inset ring-black/[0.08] max-lg:min-h-11">
            Cancelar
          </button>
          <button type="button" onClick={guardar} disabled={guardando} className="inline-flex h-10 items-center gap-2 rounded-full bg-[#141613] px-5 text-sm font-medium text-white disabled:opacity-50 max-lg:min-h-11">
            {guardando ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
            Guardar
          </button>
        </div>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Campo label="Espera antes de contestar (segundos)" ayuda="Junta los mensajes que la persona manda seguidos y contesta una sola vez.">
          <input type="number" min={0} max={120} inputMode="numeric" value={c.espera_segundos} onChange={(e) => setC((x) => ({ ...x, espera_segundos: Number(e.target.value) }))} className={CLASE_INPUT} />
        </Campo>
        <Campo label="Pausa al pasar al equipo (horas)" ayuda="Cuánto deja de contestarle a esa persona para que siga el equipo.">
          <input type="number" min={1} max={168} inputMode="numeric" value={c.pausa_horas_traspaso} onChange={(e) => setC((x) => ({ ...x, pausa_horas_traspaso: Number(e.target.value) }))} className={CLASE_INPUT} />
        </Campo>
        <Campo
          label="Si alguien del equipo escribió (horas)"
          ayuda="Si una persona del equipo le escribió a alguien en estas horas, el asistente no se mete en esa conversación. 0 = apagado."
          className="sm:col-span-2"
        >
          <input
            type="number"
            min={0}
            max={168}
            inputMode="numeric"
            value={c.silencio_tras_equipo_horas ?? 12}
            onChange={(e) => setC((x) => ({ ...x, silencio_tras_equipo_horas: Number(e.target.value) }))}
            className={CLASE_INPUT}
          />
        </Campo>
      </div>
      <div className="mt-2 divide-y divide-[#E6E7E0]">
        {fila('Dejar una tarea', 'Al pasar una conversación al equipo crea «Contestar a …» en Tareas (una por persona).', 'crear_tarea')}
        {fila('Registrar consultas', 'Cuando un huésped da fechas o pide precio, la deja en el pipeline «Ventas directas (huéspedes)».', 'registrar_consultas')}
        {fila(
          'Avisar también por correo',
          correosAviso.length ? `Manda un correo a ${correosAviso.join(', ')}. Necesita un correo conectado.` : 'No hay correos de aviso configurados todavía (Avisos al equipo). La campana del panel avisa siempre.',
          'avisos_por_correo',
        )}
      </div>
      {error ? <ErrorCaja mensaje={error} /> : null}
    </Hoja>
  );
}
