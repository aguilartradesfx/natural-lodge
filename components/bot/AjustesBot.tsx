'use client';

import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { api, CLASE_INPUT, Campo, ErrorCaja, Hoja, mensajeError } from '@/components/panel/comun';
import type { AjustesBotConfig } from '@/lib/ajustes';
import { Interruptor } from './Interruptor';
import type { DatosAvisosEquipo, MiembroAviso } from './tipos';

/** Mismo número aunque venga con o sin "+", espacios o guiones. */
const digitos = (t: string | null | undefined) => (t ?? '').replace(/\D/g, '');
const incluye = (lista: string[], t: string | null) => !!digitos(t) && lista.some((x) => digitos(x) === digitos(t));
const alternar = (lista: string[], t: string, si: boolean) => (si ? [...lista.filter((x) => digitos(x) !== digitos(t)), t] : lista.filter((x) => digitos(x) !== digitos(t)));

const ESTADO_PLANTILLA: Record<string, { texto: string; clase: string }> = {
  APPROVED: { texto: 'Aprobada por Meta: los avisos por WhatsApp salen.', clase: 'bg-[#EEF6E4] text-[#2F5A14]' },
  PENDING: { texto: 'En revisión de Meta (de minutos a unas horas). Hasta que la aprueben, el aviso queda solo en la campana del panel.', clase: 'bg-[#FFF6DD] text-[#7A5A00]' },
  REJECTED: { texto: 'Meta rechazó la plantilla del aviso: hay que crear otra.', clase: 'bg-[#FDECEC] text-[#8A1F1F]' },
};

/** Ajustes finos del asistente (bot_config y avisos_equipo). Se abren desde /bot. */
export function AjustesBot({
  abierta,
  onCerrar,
  inicial,
  avisosEquipo,
  onGuardado,
}: {
  abierta: boolean;
  onCerrar: () => void;
  inicial: AjustesBotConfig;
  avisosEquipo: DatosAvisosEquipo;
  onGuardado: (c: AjustesBotConfig) => void;
}) {
  const [c, setC] = useState<AjustesBotConfig>({ ...inicial, telefonos_prueba: inicial.telefonos_prueba ?? [] });
  const [avisos, setAvisos] = useState(avisosEquipo.avisos);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function guardar() {
    setGuardando(true);
    setError(null);
    try {
      const [r] = await Promise.all([
        api<{ config: AjustesBotConfig }>('/api/bot/config', { method: 'PATCH', body: c }),
        api('/api/bot/avisos', { method: 'PUT', body: avisos }),
      ]);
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

  const casilla = (m: MiembroAviso, texto: string, marcada: boolean, onCambiar: (v: boolean) => void, deshabilitada: boolean) => (
    <label
      className={`inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-full px-3 text-[12.5px] ring-1 ring-inset transition max-lg:min-h-11 ${
        deshabilitada ? 'cursor-not-allowed text-[#B4B8AE] ring-black/[0.05]' : marcada ? 'bg-[#141613] text-white ring-[#141613]' : 'text-[#3D4238] ring-black/[0.1] hover:ring-black/[0.2]'
      }`}
    >
      <input
        type="checkbox"
        className="sr-only"
        checked={marcada}
        disabled={deshabilitada}
        onChange={(e) => onCambiar(e.target.checked)}
        aria-label={`${texto} · ${m.nombre}`}
      />
      {texto}
    </label>
  );

  const plantilla = avisosEquipo.plantilla ? ESTADO_PLANTILLA[avisosEquipo.plantilla] : null;
  const prueba = c.telefonos_prueba ?? [];

  return (
    <Hoja
      abierta={abierta}
      onCerrar={onCerrar}
      titulo="Ajustes del asistente"
      descripcion="Cuánto espera antes de contestar, a quién avisa cuando pasa una conversación al equipo y desde qué números se puede probar."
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
        <Campo label="Pausa al pasar al equipo (horas)" ayuda="Si el asistente cierra con «el equipo le contacta», deja de contestarle estas horas. Si cierra con una pregunta, sigue la conversación.">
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

      <section className="mt-6">
        <h3 className="text-[14px] font-semibold tracking-[-0.01em] text-[#141613]">Avisos al equipo</h3>
        <p className="mt-1 text-[12.5px] leading-snug text-[#7C8176]">
          Cuando el asistente le dice a alguien que el equipo lo va a contactar, avisa en la campana del panel y, además, a quien marques acá: un WhatsApp desde la línea del lodge
          y, si está encendido abajo, un correo. «Probar el bot» hace que el asistente le conteste a ese número como a un huésped: a los demás números del equipo no les contesta,
          para no meterse en la coordinación interna.
        </p>
        {plantilla ? (
          <p className={`mt-3 rounded-[12px] px-3 py-2 text-[12px] leading-snug ${plantilla.clase}`}>Plantilla del aviso por WhatsApp: {plantilla.texto}</p>
        ) : (
          <p className="mt-3 rounded-[12px] bg-[#F4F5F0] px-3 py-2 text-[12px] leading-snug text-[#5A5F55]">
            No se pudo leer la plantilla del aviso por WhatsApp (aviso_equipo_asistente). Mientras no esté aprobada, el aviso queda solo en la campana del panel.
          </p>
        )}
        <ul className="mt-3 divide-y divide-[#E6E7E0]">
          {avisosEquipo.equipo.map((m) => (
            <li key={m.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
              <div className="min-w-0">
                <p className="text-[13.5px] font-medium text-[#141613]">{m.nombre}</p>
                <p className="mt-0.5 truncate text-[12px] text-[#7C8176]">{[m.telefono ?? 'Sin teléfono', m.email].filter(Boolean).join(' · ')}</p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {casilla(m, 'WhatsApp', incluye(avisos.whatsapp, m.telefono), (v) => setAvisos((a) => ({ ...a, whatsapp: alternar(a.whatsapp, m.telefono ?? '', v) })), !m.telefono)}
                {casilla(
                  m,
                  'Correo',
                  !!m.email && avisos.correos.includes(m.email.toLowerCase()),
                  (v) => setAvisos((a) => ({ ...a, correos: v ? [...new Set([...a.correos, (m.email ?? '').toLowerCase()])] : a.correos.filter((x) => x !== (m.email ?? '').toLowerCase()) })),
                  !m.email,
                )}
                {casilla(m, 'Probar el bot', incluye(prueba, m.telefono), (v) => setC((x) => ({ ...x, telefonos_prueba: alternar(x.telefonos_prueba ?? [], m.telefono ?? '', v) })), !m.telefono)}
              </div>
            </li>
          ))}
        </ul>
        {avisosEquipo.equipo.some((m) => !m.telefono) ? (
          <p className="mt-1 text-[12px] text-[#7C8176]">Para avisarle a alguien sin teléfono, agregalo en Usuarios.</p>
        ) : null}
      </section>

      <div className="mt-4 divide-y divide-[#E6E7E0]">
        {fila('Dejar una tarea', 'Al pasar una conversación al equipo crea «Contestar a …» en Tareas (una por persona).', 'crear_tarea')}
        {fila('Registrar consultas', 'Cuando un huésped da fechas o pide precio, la deja en el pipeline «Ventas directas (huéspedes)».', 'registrar_consultas')}
        {fila(
          'Avisar también por correo',
          avisos.correos.length
            ? `Manda un correo a ${avisos.correos.join(', ')}. Necesita un correo conectado en Conexiones.`
            : 'Marcá «Correo» en alguien de la lista de arriba. Necesita un correo conectado en Conexiones.',
          'avisos_por_correo',
        )}
      </div>
      {error ? <ErrorCaja mensaje={error} /> : null}
    </Hoja>
  );
}
