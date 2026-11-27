'use client';
import { useMemo, useState } from 'react';
import { ChevronRight, Loader2, MessagesSquare, RefreshCw } from 'lucide-react';
import { SIGNAL_LABELS, type Signal } from '@/lib/conversation-episodes';
import type { ReviewRow } from '@/lib/reviews';
import { fechaRelativa, formatoTelefono, PastillasFiltro, Vacio } from '@/components/panel/comun';
import { ChipEstado, TARJETA } from '@/components/panel/disenio';
import type { NombresRevision } from './ReviewWorkspace';

const ESTADOS = [
  { id: 'pendiente', label: 'Por revisar' },
  { id: 'revisada', label: 'Revisadas' },
  { id: '', label: 'Todas' },
] as const;

/** Señales que van en rojo; el resto en tono neutro. */
const SEÑALES_GRAVES: Signal[] = ['escalamiento', 'error_bot'];

const AGENTE: Record<string, string> = { ventas: 'Ventas', soporte: 'Soporte', bigday: 'Evento', escalamiento: 'Escalamiento', sistema: 'Sistema', desconocido: 'Sin agente' };

const DESENLACE: Record<string, string> = {
  resuelto: 'Resuelto',
  sin_resolver: 'Sin resolver',
  escalado: 'Escalado',
  derivado_ventas: 'Pasado a ventas',
  indeterminado: 'No se sabe',
};

/** Quién: el nombre del contacto si lo tenemos, si no el teléfono. Nunca "contacto:<id>". */
export function quienEs(r: Pick<ReviewRow, 'phone' | 'contact_id'>, nombres: NombresRevision): string {
  const n = r.contact_id ? nombres[r.contact_id]?.nombre : null;
  if (n) return n;
  if (r.phone && !r.phone.startsWith('contacto:')) return formatoTelefono(r.phone) || r.phone;
  return 'Contacto sin teléfono';
}

export function ReviewInbox({
  reviews,
  nombres,
  cargando,
  refrescando,
  onAbrir,
  onActualizar,
}: {
  reviews: ReviewRow[];
  nombres: NombresRevision;
  cargando: boolean;
  refrescando: boolean;
  onAbrir: (id: number) => void;
  onActualizar: () => void;
}) {
  const [estado, setEstado] = useState<string>('pendiente');
  const [agente, setAgente] = useState<string>('');

  const agentes = useMemo(() => [...new Set(reviews.map((r) => r.agente))].sort(), [reviews]);
  const visibles = useMemo(() => reviews.filter((r) => (!estado || r.status === estado) && (!agente || r.agente === agente)), [reviews, estado, agente]);

  return (
    <section className={`rounded-[19px] border border-[#E9ECE3] bg-white p-[17px] lg:p-6 ${TARJETA}`}>
      <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex min-w-0 flex-col gap-2">
          <PastillasFiltro etiqueta="Estado" opciones={ESTADOS.map((e) => ({ id: e.id, label: e.label }))} valor={estado} onCambiar={setEstado} />
          <PastillasFiltro
            etiqueta="Agente"
            opciones={[{ id: '', label: 'Todos los agentes' }, ...agentes.map((a) => ({ id: a, label: AGENTE[a] ?? a }))]}
            valor={agente}
            onCambiar={setAgente}
          />
        </div>
        <button
          type="button"
          onClick={onActualizar}
          disabled={refrescando}
          className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-full bg-white px-4 text-[13px] font-medium text-[#141613] ring-1 ring-inset ring-black/[0.08] transition hover:bg-[#F6F7F2] disabled:opacity-60 max-lg:min-h-11"
        >
          {refrescando ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <RefreshCw className="h-4 w-4" aria-hidden />}
          Buscar conversaciones nuevas
        </button>
      </div>

      {cargando ? (
        <p className="flex items-center gap-2 px-1 pb-3 text-[12.5px] text-[#7C8176]">
          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
          Abriendo conversación…
        </p>
      ) : null}

      {visibles.length === 0 ? (
        <Vacio icono={<MessagesSquare className="h-5 w-5" />} texto="No hay conversaciones con esos filtros. Probá con «Todas» o buscá conversaciones nuevas." />
      ) : (
        <ul className="divide-y divide-[#E6E7E0]">
          {visibles.map((r) => (
            <li key={r.id}>
              <button type="button" onClick={() => onAbrir(r.id)} className="group flex w-full items-start gap-3 py-3.5 text-left transition hover:bg-[#FAFAF7] lg:-mx-3 lg:w-[calc(100%+1.5rem)] lg:rounded-xl lg:px-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="text-[14px] font-semibold text-[#141613]">{quienEs(r, nombres)}</span>
                    <span className="text-[12px] text-[#7C8176]">{AGENTE[r.agente] ?? r.agente}</span>
                    <span className="text-[12px] text-[#A3A79C]">· {fechaRelativa(r.window_end)}</span>
                    {r.status === 'revisada' ? <ChipEstado tono="lima">Revisada</ChipEstado> : null}
                  </div>
                  <p className="mt-1 line-clamp-2 text-[13px] leading-relaxed text-[#3D4238]">{r.summary || 'Sin resumen'}</p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {r.outcome ? <ChipEstado tono="gris" punto={false}>{DESENLACE[r.outcome] ?? r.outcome}</ChipEstado> : null}
                    {r.signals.map((s) => (
                      <ChipEstado key={s} tono={SEÑALES_GRAVES.includes(s) ? 'rojo' : 'ambar'}>
                        {SIGNAL_LABELS[s] ?? s}
                      </ChipEstado>
                    ))}
                  </div>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1 pt-0.5">
                  <span className="rounded-full bg-[#F0F1EC] px-2 py-0.5 text-[11px] font-semibold tabular-nums text-[#3D4238]" title="Prioridad: señales + riesgo que estimó la IA">
                    {r.priority}
                  </span>
                  <ChevronRight className="h-4 w-4 text-[#A3A79C] transition group-hover:text-[#141613]" aria-hidden />
                </div>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
