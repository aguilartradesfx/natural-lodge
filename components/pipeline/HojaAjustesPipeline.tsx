'use client';

import { useState, type FormEvent } from 'react';
import * as Menu from '@radix-ui/react-dropdown-menu';
import { ArrowDown, ArrowUp, Check, Loader2, Plus, Trash2 } from 'lucide-react';
import { CLASE_BOTON_PRIMARIO, CLASE_BOTON_SECUNDARIO, CLASE_INPUT, Campo, ErrorCaja, Hoja, api, mensajeError } from '@/components/panel/comun';
import { LG_BOTON_CLARO, LG_BOTON_OSCURO, LG_CAMPO } from '@/components/panel/disenio';
import { PALETA_ETAPAS, tinteEtapa } from '@/lib/pipeline/colores';
import { TIPOS_ETAPA, type PipelineTablero, type TipoEtapa } from '@/lib/pipeline/tipos';

// Ajustes del pipeline: nombre, etapas (nombre, color, tipo y orden). Una etapa solo se
// puede borrar si no tiene oportunidades. Cambiar el tipo de una etapa cambia el estado
// de las oportunidades que ya están en ella (p. ej. pasa a "Ganada").

interface FilaEtapa {
  clave: string;
  id?: string;
  nombre: string;
  color: string;
  tipo: TipoEtapa;
}

let siguienteClave = 0;
const nuevaClave = () => `nueva-${++siguienteClave}`;

export function HojaAjustesPipeline({
  abierta,
  pipeline,
  conteos,
  onCerrar,
  onGuardado,
}: {
  abierta: boolean;
  pipeline: PipelineTablero;
  /** Oportunidades por etapa (todas, sin filtros). */
  conteos: Map<string, number>;
  onCerrar: () => void;
  onGuardado: () => void;
}) {
  const [nombre, setNombre] = useState(pipeline.nombre);
  const [etapas, setEtapas] = useState<FilaEtapa[]>(() =>
    pipeline.etapas.map((e) => ({ clave: e.id, id: e.id, nombre: e.nombre, color: e.color ?? '#F0F1EC', tipo: e.tipo })),
  );
  const [borrar, setBorrar] = useState<string[]>([]);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function cambiar(clave: string, cambio: Partial<FilaEtapa>) {
    setEtapas((xs) => xs.map((x) => (x.clave === clave ? { ...x, ...cambio } : x)));
  }

  function mover(i: number, paso: -1 | 1) {
    setEtapas((xs) => {
      const j = i + paso;
      if (j < 0 || j >= xs.length) return xs;
      const copia = [...xs];
      [copia[i], copia[j]] = [copia[j], copia[i]];
      return copia;
    });
  }

  function quitar(f: FilaEtapa) {
    setEtapas((xs) => xs.filter((x) => x.clave !== f.clave));
    if (f.id) setBorrar((b) => [...b, f.id!]);
  }

  function agregar() {
    const usados = new Set(etapas.map((e) => e.color.toUpperCase()));
    const color = PALETA_ETAPAS.find((p) => !usados.has(p.color))?.color ?? PALETA_ETAPAS[0].color;
    setEtapas((xs) => [...xs, { clave: nuevaClave(), nombre: '', color, tipo: 'abierta' }]);
  }

  async function guardar(e: FormEvent) {
    e.preventDefault();
    if (guardando) return;
    setGuardando(true);
    setError(null);
    try {
      await api(`/api/pipeline/pipelines/${pipeline.id}`, {
        method: 'PUT',
        body: {
          nombre: nombre.trim(),
          etapas: etapas.map(({ id, nombre: n, color, tipo }) => ({ ...(id ? { id } : {}), nombre: n.trim(), color, tipo })),
          borrar,
        },
      });
      onGuardado();
    } catch (err) {
      setError(mensajeError(err, 'No se pudieron guardar los ajustes.'));
    } finally {
      setGuardando(false);
    }
  }

  const tiposCambiados = etapas.filter((f) => f.id && pipeline.etapas.find((e) => e.id === f.id)?.tipo !== f.tipo && (conteos.get(f.id) ?? 0) > 0);

  return (
    <Hoja
      abierta={abierta}
      onCerrar={onCerrar}
      titulo="Ajustes del pipeline"
      descripcion="Nombre, etapas, colores y en qué estado deja cada etapa a la oportunidad."
      mostrarDescripcion
      ancho="sm:max-w-xl"
      pie={
        <div className="flex gap-2">
          <button type="button" onClick={onCerrar} className={`${CLASE_BOTON_SECUNDARIO} ${LG_BOTON_CLARO}`}>
            Cancelar
          </button>
          <button type="submit" form="form-ajustes-pipeline" disabled={guardando || !nombre.trim() || !etapas.length} className={`${CLASE_BOTON_PRIMARIO} ${LG_BOTON_OSCURO} flex-1`}>
            {guardando ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            {guardando ? 'Guardando…' : 'Guardar ajustes'}
          </button>
        </div>
      }
    >
      <form id="form-ajustes-pipeline" onSubmit={guardar} className="space-y-5">
        <Campo label="Nombre del pipeline">
          <input className={`${CLASE_INPUT} ${LG_CAMPO}`} value={nombre} onChange={(e) => setNombre(e.target.value)} maxLength={80} required />
        </Campo>

        <div>
          <div className="mb-2 flex items-end justify-between gap-2">
            <span className="text-[12px] font-medium text-[#7C8176]">Etapas, en el orden del tablero</span>
            <span className="text-[11.5px] text-[#A3A79C]">{etapas.length} de 20</span>
          </div>
          <ol className="space-y-2">
            {etapas.map((f, i) => {
              const n = f.id ? (conteos.get(f.id) ?? 0) : 0;
              const t = tinteEtapa(f.color);
              return (
                <li key={f.clave} className="rounded-2xl border border-[#E6E7E0] bg-white p-2.5" style={{ borderLeft: `4px solid ${t.borde}` }}>
                  <div className="flex items-center gap-2">
                    <SelectorColor color={f.color} nombre={f.nombre} onElegir={(c) => cambiar(f.clave, { color: c })} />
                    <input
                      aria-label={`Nombre de la etapa ${i + 1}`}
                      className={`${CLASE_INPUT} ${LG_CAMPO} min-w-0 flex-1`}
                      value={f.nombre}
                      onChange={(e) => cambiar(f.clave, { nombre: e.target.value })}
                      maxLength={60}
                      placeholder="Nombre de la etapa"
                      required
                    />
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    <select
                      aria-label={`Tipo de la etapa ${f.nombre || i + 1}`}
                      value={f.tipo}
                      onChange={(e) => cambiar(f.clave, { tipo: e.target.value as TipoEtapa })}
                      className="h-9 rounded-full border border-[#E6E7E0] bg-white pl-3 pr-8 text-[13px] text-[#3D4238] focus:border-[#141613]/40 focus:outline-none max-lg:h-11 max-lg:text-base"
                    >
                      {TIPOS_ETAPA.map((x) => (
                        <option key={x.id} value={x.id}>
                          {x.label}
                        </option>
                      ))}
                    </select>
                    <span className="mr-auto text-[11.5px] tabular-nums text-[#A3A79C]">
                      {f.id ? `${n} ${n === 1 ? 'oportunidad' : 'oportunidades'}` : 'Nueva'}
                    </span>
                    <BotonIcono etiqueta={`Subir ${f.nombre || 'la etapa'}`} onClick={() => mover(i, -1)} deshabilitado={i === 0}>
                      <ArrowUp className="h-4 w-4" />
                    </BotonIcono>
                    <BotonIcono etiqueta={`Bajar ${f.nombre || 'la etapa'}`} onClick={() => mover(i, 1)} deshabilitado={i === etapas.length - 1}>
                      <ArrowDown className="h-4 w-4" />
                    </BotonIcono>
                    <BotonIcono
                      etiqueta={n ? `${f.nombre} tiene ${n} oportunidades: movelas antes de borrarla` : `Borrar ${f.nombre || 'la etapa'}`}
                      onClick={() => quitar(f)}
                      deshabilitado={n > 0}
                      peligro
                    >
                      <Trash2 className="h-4 w-4" />
                    </BotonIcono>
                  </div>
                </li>
              );
            })}
          </ol>
          <button
            type="button"
            onClick={agregar}
            disabled={etapas.length >= 20}
            className="mt-2 flex min-h-11 w-full items-center justify-center gap-1.5 rounded-2xl border border-dashed border-[#D2D4CC] text-[13px] font-medium text-[#3D4238] transition hover:bg-[#F6F7F2] disabled:opacity-50"
          >
            <Plus className="h-4 w-4" /> Agregar etapa
          </button>
        </div>

        <p className="text-[11.5px] leading-relaxed text-[#A3A79C]">
          «Ganada» y «Perdida» cierran la oportunidad al moverla a esa etapa. Una etapa con oportunidades no se puede borrar: primero movelas a otra.
        </p>
        {tiposCambiados.length ? (
          <p className="rounded-xl bg-[#FDF1DC] px-3 py-2 text-[12.5px] text-[#8A5300]">
            Al guardar, las oportunidades de {tiposCambiados.map((f) => `«${f.nombre}»`).join(', ')} pasan al estado de su etapa nueva.
          </p>
        ) : null}
        {error ? <ErrorCaja mensaje={error} /> : null}
      </form>
    </Hoja>
  );
}

function BotonIcono({ etiqueta, onClick, deshabilitado, peligro, children }: { etiqueta: string; onClick: () => void; deshabilitado?: boolean; peligro?: boolean; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={deshabilitado}
      aria-label={etiqueta}
      title={etiqueta}
      className={`grid h-9 w-9 place-items-center rounded-full ring-1 ring-inset transition disabled:cursor-not-allowed disabled:opacity-35 max-lg:h-11 max-lg:w-11 ${
        peligro ? 'text-[#C2410C] ring-[#C2410C]/20 hover:bg-[#FDF3EE]' : 'text-[#3D4238] ring-black/[0.08] hover:bg-[#F6F7F2]'
      }`}
    >
      {children}
    </button>
  );
}

function SelectorColor({ color, nombre, onElegir }: { color: string; nombre: string; onElegir: (c: string) => void }) {
  return (
    <Menu.Root modal={false}>
      <Menu.Trigger
        aria-label={`Color de la etapa ${nombre}`}
        className="grid h-10 w-10 shrink-0 place-items-center rounded-xl ring-1 ring-inset ring-black/[0.08] transition hover:ring-black/20 max-lg:h-11 max-lg:w-11"
        style={{ background: color }}
      >
        <span className="h-3 w-3 rounded-full" style={{ background: tinteEtapa(color).texto }} aria-hidden />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Content align="start" sideOffset={6} className="z-[60] grid grid-cols-5 gap-1.5 rounded-2xl bg-white p-2.5 shadow-[0_24px_60px_-20px_rgba(20,28,16,0.35)] ring-1 ring-black/[0.06]">
          {PALETA_ETAPAS.map((p) => (
            <Menu.Item
              key={p.color}
              onSelect={() => onElegir(p.color)}
              aria-label={p.nombre}
              title={p.nombre}
              className="grid h-9 w-9 cursor-pointer place-items-center rounded-xl outline-none ring-1 ring-inset ring-black/[0.06] data-[highlighted]:ring-2 data-[highlighted]:ring-[#141613]/40"
              style={{ background: p.color }}
            >
              {p.color.toUpperCase() === color.toUpperCase() ? <Check className="h-4 w-4" style={{ color: tinteEtapa(p.color).texto }} /> : null}
            </Menu.Item>
          ))}
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  );
}
