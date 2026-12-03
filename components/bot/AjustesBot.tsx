'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ArrowRight, Loader2 } from 'lucide-react';
import { api, CLASE_INPUT, Campo, ErrorCaja, Hoja, mensajeError } from '@/components/panel/comun';
import type { AjustesBotConfig } from '@/lib/ajustes';
import { Interruptor } from './Interruptor';
import type { DatosAvisosEquipo } from './tipos';

/** Mismo número aunque venga con o sin "+", espacios o guiones. */
const digitos = (t: string | null | undefined) => (t ?? '').replace(/\D/g, '');
const incluye = (lista: string[], t: string | null) => !!digitos(t) && lista.some((x) => digitos(x) === digitos(t));
const alternar = (lista: string[], t: string, si: boolean) => (si ? [...lista.filter((x) => digitos(x) !== digitos(t)), t] : lista.filter((x) => digitos(x) !== digitos(t)));

/** Ajustes finos del asistente (bot_config). Se abren desde /bot. A quién avisar se elige en Sistema → Avisos. */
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

  const fila = (titulo: string, texto: string, clave: 'crear_tarea' | 'registrar_consultas', deshabilitado = false) => (
    <div className="flex items-start justify-between gap-3 py-3">
      <div className="min-w-0">
        <p className="text-[13.5px] font-medium text-[#141613]">{titulo}</p>
        <p className="mt-0.5 text-[12px] leading-snug text-[#7C8176]">{texto}</p>
      </div>
      <Interruptor encendido={c[clave]} onCambiar={(v) => setC((x) => ({ ...x, [clave]: v }))} etiqueta={titulo} ocupado={deshabilitado} />
    </div>
  );

  const prueba = c.telefonos_prueba ?? [];
  // Quién recibe hoy el aviso (solo para mostrar; se cambia en Sistema → Avisos).
  const reciben = [
    ...avisosEquipo.equipo.filter((m) => m.recibe_avisos && m.telefono).map((m) => m.nombre.split(' ')[0]),
    ...avisosEquipo.numeros.filter((n) => n.activo).map((n) => n.nombre),
  ];
  // Desde qué números se puede probar el bot: los del equipo y los agregados en Avisos.
  const numerosPrueba = [
    ...avisosEquipo.equipo.filter((m) => m.telefono).map((m) => ({ id: m.id, nombre: m.nombre, telefono: m.telefono as string })),
    ...avisosEquipo.numeros.map((n) => ({ id: n.id, nombre: n.nombre, telefono: n.telefono })),
  ];

  return (
    <Hoja
      abierta={abierta}
      onCerrar={onCerrar}
      titulo="Ajustes del asistente"
      descripcion="Cuánto espera antes de contestar, cuánto se pausa al pasar una conversación al equipo y desde qué números se puede probar."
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

      <section className="mt-6 rounded-[14px] bg-[#F6F7F2] p-4">
        <h3 className="text-[14px] font-semibold tracking-[-0.01em] text-[#141613]">Avisos al equipo</h3>
        <p className="mt-1 text-[12.5px] leading-snug text-[#5A5F55]">
          {reciben.length
            ? `Cuando pasa una conversación al equipo, les llega un WhatsApp a: ${reciben.join(', ')}.`
            : 'Hoy el aviso por WhatsApp no le llega a nadie: solo suena la campana del panel.'}
        </p>
        <Link href="/avisos" className="mt-1 inline-flex min-h-10 items-center gap-1 text-[12.5px] font-medium text-[#4D6E16] hover:underline">
          Elegir a quién le llega
          <ArrowRight className="h-3.5 w-3.5" aria-hidden />
        </Link>
      </section>

      <section className="mt-6">
        <h3 className="text-[14px] font-semibold tracking-[-0.01em] text-[#141613]">Probar el bot desde un número del equipo</h3>
        <p className="mt-1 text-[12.5px] leading-snug text-[#7C8176]">
          A los números del equipo el asistente no les contesta, para no meterse en la coordinación interna. Marcá uno acá para que le conteste como a un huésped y así probarlo.
        </p>
        <div className="mt-3 flex flex-wrap gap-1.5">
          {numerosPrueba.map((m) => {
            const marcada = incluye(prueba, m.telefono);
            return (
              <label
                key={m.id}
                className={`inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-full px-3 text-[12.5px] ring-1 ring-inset transition max-lg:min-h-11 ${
                  marcada ? 'bg-[#141613] text-white ring-[#141613]' : 'text-[#3D4238] ring-black/[0.1] hover:ring-black/[0.2]'
                }`}
              >
                <input
                  type="checkbox"
                  className="sr-only"
                  checked={marcada}
                  onChange={(e) => setC((x) => ({ ...x, telefonos_prueba: alternar(x.telefonos_prueba ?? [], m.telefono, e.target.checked) }))}
                  aria-label={`Probar el bot desde el número de ${m.nombre}`}
                />
                {m.nombre}
              </label>
            );
          })}
        </div>
      </section>

      <div className="mt-4 divide-y divide-[#E6E7E0]">
        {fila('Dejar una tarea', 'Al pasar una conversación al equipo crea «Contestar a …» en Tareas (una por persona).', 'crear_tarea')}
        {fila('Registrar consultas', 'Cuando un huésped da fechas o pide precio, la deja en el pipeline «Ventas directas (huéspedes)».', 'registrar_consultas')}
      </div>
      {error ? <ErrorCaja mensaje={error} /> : null}
    </Hoja>
  );
}
