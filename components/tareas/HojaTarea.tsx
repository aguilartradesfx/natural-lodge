'use client';

import { useState, type FormEvent } from 'react';
import { Loader2 } from 'lucide-react';
import { CLASE_BOTON_PRIMARIO, CLASE_BOTON_SECUNDARIO, CLASE_INPUT, Campo, ErrorCaja, Hoja, api, mensajeError } from '@/components/panel/comun';
import { LG_BOTON_CLARO, LG_BOTON_OSCURO, LG_CAMPO } from '@/components/panel/disenio';
import { BuscadorContacto } from '@/components/pipeline/BuscadorContacto';
import { nombresEquipo } from '@/components/pipeline/equipo';
import { isoDesdeLocalCR, localCRDesdeIso } from '@/lib/tareas/agrupar';
import { PRIORIDADES, type Prioridad, type TareaLista } from '@/lib/tareas/tipos';
import type { PersonaEquipo } from '@/lib/pipeline/tipos';

// Hoja para crear o editar una tarea: qué hay que hacer, de quién (contacto), quién la
// hace, prioridad, cuándo (hora de Costa Rica) y notas.

export function HojaTarea({
  abierta,
  tarea,
  equipo,
  responsableInicial,
  onCerrar,
  onGuardada,
}: {
  abierta: boolean;
  tarea: TareaLista | null;
  equipo: PersonaEquipo[];
  responsableInicial: string;
  onCerrar: () => void;
  onGuardada: (t: TareaLista, nueva: boolean) => void;
}) {
  const [titulo, setTitulo] = useState(tarea?.titulo ?? '');
  const [contacto, setContacto] = useState(tarea?.contacto ?? null);
  const [responsable, setResponsable] = useState(tarea ? (tarea.responsable_id ?? '') : responsableInicial);
  const [prioridad, setPrioridad] = useState<Prioridad>(tarea?.prioridad ?? 'normal');
  const [cuando, setCuando] = useState(tarea?.vence_at ? localCRDesdeIso(tarea.vence_at) : '');
  const [notas, setNotas] = useState(tarea?.notas ?? '');
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const nombres = nombresEquipo(equipo);

  async function guardar(e: FormEvent) {
    e.preventDefault();
    const limpio = titulo.trim();
    if (!limpio || guardando) return;
    const vence_at = cuando ? isoDesdeLocalCR(cuando) : null;
    if (cuando && !vence_at) {
      setError('La fecha no es válida.');
      return;
    }
    setGuardando(true);
    setError(null);
    const cuerpo = { titulo: limpio, notas: notas.trim() || null, vence_at, prioridad, responsable_id: responsable || null, contacto_id: contacto?.id ?? null };
    try {
      const r = tarea
        ? await api<{ tarea: TareaLista }>(`/api/tareas/${tarea.id}`, { method: 'PATCH', body: cuerpo })
        : await api<{ tarea: TareaLista }>('/api/tareas', { method: 'POST', body: cuerpo });
      onGuardada(r.tarea, !tarea);
    } catch (err) {
      setError(mensajeError(err, 'No se pudo guardar la tarea.'));
    } finally {
      setGuardando(false);
    }
  }

  return (
    <Hoja
      abierta={abierta}
      onCerrar={onCerrar}
      titulo={tarea ? 'Editar tarea' : 'Nueva tarea'}
      descripcion="Qué hay que hacer, con quién, quién la hace y para cuándo."
      ancho="sm:max-w-md lg:max-w-[500px]"
      pie={
        <div className="flex gap-2">
          <button type="button" onClick={onCerrar} className={`${CLASE_BOTON_SECUNDARIO} ${LG_BOTON_CLARO}`}>
            Cancelar
          </button>
          <button type="submit" form="form-tarea" disabled={guardando || !titulo.trim()} className={`${CLASE_BOTON_PRIMARIO} ${LG_BOTON_OSCURO} flex-1`}>
            {guardando ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            {guardando ? 'Guardando…' : tarea ? 'Guardar' : 'Crear tarea'}
          </button>
        </div>
      }
    >
      <form id="form-tarea" onSubmit={guardar} className="space-y-4">
        <Campo label="Qué hay que hacer">
          <input
            className={`${CLASE_INPUT} ${LG_CAMPO}`}
            value={titulo}
            onChange={(e) => setTitulo(e.target.value)}
            required
            maxLength={200}
            autoFocus={!tarea}
            placeholder="Mandarle la tarifa de grupos a la agencia"
          />
        </Campo>

        <BuscadorContacto valor={contacto} onCambiar={setContacto} etiqueta="Contacto (opcional)" />

        <div className="grid gap-3 sm:grid-cols-2">
          <Campo label="Responsable">
            <select className={`${CLASE_INPUT} ${LG_CAMPO}`} value={responsable} onChange={(e) => setResponsable(e.target.value)}>
              <option value="">Sin asignar</option>
              {equipo.map((p) => (
                <option key={p.id} value={p.id}>
                  {nombres.get(p.id)}
                </option>
              ))}
            </select>
          </Campo>
          <div>
            <span className="mb-1.5 block text-[12px] font-medium text-[#7C8176]">Prioridad</span>
            <div role="radiogroup" aria-label="Prioridad" className="flex gap-1 rounded-xl border border-[#E6E7E0] bg-white p-1">
              {PRIORIDADES.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  role="radio"
                  aria-checked={prioridad === p.id}
                  onClick={() => setPrioridad(p.id)}
                  className={`min-h-9 flex-1 rounded-lg text-[13px] font-medium transition max-lg:min-h-10 ${
                    prioridad === p.id ? (p.id === 'alta' ? 'bg-[#C2410C] text-white' : 'bg-[#141613] text-white') : 'text-[#7C8176] hover:text-[#141613]'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div>
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <label htmlFor="tarea-cuando" className="text-[12px] font-medium text-[#7C8176]">
              Fecha y hora <span className="font-normal text-[#A3A79C]">(opcional)</span>
            </label>
            {cuando ? (
              <button type="button" onClick={() => setCuando('')} className="-my-3 py-3 text-[12px] font-medium text-[#4A6B17] hover:underline">
                Quitar fecha
              </button>
            ) : null}
          </div>
          <input
            id="tarea-cuando"
            type="datetime-local"
            className={`${CLASE_INPUT} ${LG_CAMPO} min-h-[42px] [&::-webkit-date-and-time-value]:text-left`}
            value={cuando}
            onChange={(e) => setCuando(e.target.value)}
          />
          <span className="mt-1 block text-[11px] text-[#A3A79C]">Hora de Costa Rica.</span>
        </div>

        <Campo label="Notas (opcional)">
          <textarea className={`${CLASE_INPUT} ${LG_CAMPO} min-h-[80px]`} rows={3} value={notas} onChange={(e) => setNotas(e.target.value)} maxLength={4000} />
        </Campo>

        {error ? <ErrorCaja mensaje={error} /> : null}
      </form>
    </Hoja>
  );
}
