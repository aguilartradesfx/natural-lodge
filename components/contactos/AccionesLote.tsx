'use client';

import { useState, type FormEvent } from 'react';
import { Download, Loader2, Tag, Tags, UserCog, X } from 'lucide-react';
import { CLASE_BOTON_PRIMARIO, CLASE_BOTON_SECUNDARIO, CLASE_INPUT, Campo, Hoja, api, mensajeError } from '@/components/panel/comun';
import type { PersonaEquipo } from '@/lib/contactos/lista';

// Barra oscura que aparece al elegir contactos en la lista: agregar o quitar una
// etiqueta, asignar responsable y exportar lo elegido. Cada acción abre una hoja corta
// que dice a cuántos contactos le va a pasar.

type Accion = 'agregar_etiqueta' | 'quitar_etiqueta' | 'asignar';

const numero = new Intl.NumberFormat('es-CR');

export default function AccionesLote({
  cantidad,
  ids,
  todos,
  filtros,
  equipo,
  etiquetas,
  exportando,
  onExportar,
  onSoltar,
  onHecho,
  onError,
}: {
  cantidad: number;
  ids: string[];
  todos: boolean;
  /** Query string de los filtros de la lista (para "todos los del filtro"). */
  filtros: string;
  equipo: PersonaEquipo[];
  etiquetas: { etiqueta: string; n: number }[];
  exportando: boolean;
  onExportar: () => void;
  onSoltar: () => void;
  onHecho: (texto: string) => void;
  onError: (texto: string) => void;
}) {
  const [accion, setAccion] = useState<Accion | null>(null);
  const [etiqueta, setEtiqueta] = useState('');
  const [responsable, setResponsable] = useState('');
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (cantidad === 0 && !accion) return null;
  const quien = `${numero.format(cantidad)} ${cantidad === 1 ? 'contacto' : 'contactos'}`;

  function abrir(a: Accion) {
    setAccion(a);
    setError(null);
    setEtiqueta('');
    setResponsable('');
  }

  async function aplicar(e: FormEvent) {
    e.preventDefault();
    if (!accion || guardando) return;
    if (accion !== 'asignar' && !etiqueta.trim()) {
      setError('Escribí o elegí la etiqueta.');
      return;
    }
    setGuardando(true);
    setError(null);
    try {
      const r = await api<{ cambiados: number; total: number }>('/api/contactos/lote', {
        method: 'POST',
        body: {
          accion,
          ...(todos ? { todos: true, filtros } : { ids }),
          ...(accion === 'asignar' ? { responsable_id: responsable || null } : { etiqueta: etiqueta.trim() }),
        },
      });
      const nombre = equipo.find((p) => p.id === responsable)?.nombre;
      const sinCambio = r.total - r.cambiados;
      const resto = sinCambio > 0 ? ` (${numero.format(sinCambio)} ya ${accion === 'quitar_etiqueta' ? 'no la tenían' : accion === 'asignar' ? 'estaban así' : 'la tenían'})` : '';
      const texto =
        accion === 'agregar_etiqueta'
          ? `Etiqueta «${etiqueta.trim()}» agregada a ${numero.format(r.cambiados)}${resto}.`
          : accion === 'quitar_etiqueta'
            ? `Etiqueta «${etiqueta.trim()}» quitada a ${numero.format(r.cambiados)}${resto}.`
            : `${numero.format(r.cambiados)} ${r.cambiados === 1 ? 'contacto asignado' : 'contactos asignados'} ${nombre ? `a ${nombre}` : 'sin responsable'}${resto}.`;
      setAccion(null);
      onHecho(texto);
    } catch (err) {
      const msg = mensajeError(err, 'No se pudo aplicar a los contactos elegidos.');
      setError(msg);
      onError(msg);
    } finally {
      setGuardando(false);
    }
  }

  const boton =
    'inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full px-3 text-[13px] font-medium text-white/85 transition hover:bg-white/10 hover:text-white disabled:opacity-50 max-lg:min-h-11 max-lg:px-2.5 max-lg:text-[12px]';

  return (
    <>
      {cantidad > 0 ? (
        <div
          role="toolbar"
          aria-label="Acciones con los contactos elegidos"
          className="fixed inset-x-3 bottom-[calc(80px+env(safe-area-inset-bottom))] z-30 mx-auto flex max-w-[760px] items-center gap-1 overflow-x-auto rounded-full bg-[#141613] py-1.5 pl-4 pr-1.5 text-white shadow-[0_24px_60px_-20px_rgba(20,28,16,0.6)] [scrollbar-width:none] lg:bottom-6 lg:left-[calc(264px+2rem)] lg:right-8 [&::-webkit-scrollbar]:hidden"
        >
          <span className="mr-1 shrink-0 text-[13px] font-semibold tabular-nums">
            {quien}
            <span className="hidden font-normal text-white/50 sm:inline"> elegidos</span>
          </span>
          <span className="mx-1 h-5 w-px shrink-0 bg-white/15" aria-hidden />
          <button type="button" onClick={() => abrir('agregar_etiqueta')} className={boton}>
            <Tag className="h-4 w-4 text-[#C6F36B]" aria-hidden />
            Etiquetar
          </button>
          <button type="button" onClick={() => abrir('quitar_etiqueta')} className={boton}>
            <Tags className="h-4 w-4" aria-hidden />
            Quitar etiqueta
          </button>
          <button type="button" onClick={() => abrir('asignar')} className={boton}>
            <UserCog className="h-4 w-4" aria-hidden />
            Asignar
          </button>
          <button type="button" onClick={onExportar} disabled={exportando} className={boton}>
            {exportando ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Download className="h-4 w-4" aria-hidden />}
            Exportar
          </button>
          <button type="button" onClick={onSoltar} aria-label="Soltar la selección" className="ml-auto grid h-10 w-10 shrink-0 place-items-center rounded-full text-white/60 transition hover:bg-white/10 hover:text-white">
            <X className="h-4 w-4" aria-hidden />
          </button>
        </div>
      ) : null}

      <Hoja
        abierta={accion !== null}
        onCerrar={() => !guardando && setAccion(null)}
        titulo={accion === 'agregar_etiqueta' ? 'Agregar etiqueta' : accion === 'quitar_etiqueta' ? 'Quitar etiqueta' : 'Asignar responsable'}
        descripcion={`Se aplica a ${quien}${todos ? ' (todos los del filtro)' : ''}.`}
        mostrarDescripcion
        pie={
          <div className="space-y-2">
            {error ? (
              <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-[12.5px] text-red-700">
                {error}
              </p>
            ) : null}
            <div className="flex gap-2">
              <button type="button" onClick={() => setAccion(null)} disabled={guardando} className={`${CLASE_BOTON_SECUNDARIO} max-lg:hidden`}>
                Cancelar
              </button>
              <button type="submit" form="accion-lote" disabled={guardando} className={`${CLASE_BOTON_PRIMARIO} flex-1`}>
                {guardando ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
                {accion === 'asignar' ? `Asignar a ${quien}` : accion === 'quitar_etiqueta' ? `Quitar a ${quien}` : `Agregar a ${quien}`}
              </button>
            </div>
          </div>
        }
      >
        <form id="accion-lote" onSubmit={aplicar} className="space-y-4">
          {accion === 'asignar' ? (
            <Campo label="Responsable">
              <select className={CLASE_INPUT} value={responsable} onChange={(e) => setResponsable(e.target.value)}>
                <option value="">Sin responsable</option>
                {equipo
                  .filter((p) => p.activo)
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.nombre}
                    </option>
                  ))}
              </select>
            </Campo>
          ) : (
            <>
              <Campo label="Etiqueta" ayuda={accion === 'agregar_etiqueta' ? 'Elegí una que ya existe o escribí una nueva.' : 'Se quita solo a quien la tenga.'}>
                <input className={CLASE_INPUT} value={etiqueta} onChange={(e) => setEtiqueta(e.target.value)} list="etiquetas-lote" autoComplete="off" autoFocus placeholder="vip, b2b-agent, usa…" />
              </Campo>
              <datalist id="etiquetas-lote">
                {etiquetas.slice(0, 150).map((t) => (
                  <option key={t.etiqueta} value={t.etiqueta} />
                ))}
              </datalist>
              {etiquetas.length ? (
                <div className="flex flex-wrap gap-1.5">
                  {etiquetas.slice(0, 10).map((t) => (
                    <button
                      key={t.etiqueta}
                      type="button"
                      onClick={() => setEtiqueta(t.etiqueta)}
                      className={`inline-flex h-8 items-center rounded-full px-3 text-[12px] font-medium transition ${
                        etiqueta === t.etiqueta ? 'bg-[#141613] text-white' : 'bg-[#F0F1EC] text-[#3D4238] hover:bg-[#E6E7E0]'
                      }`}
                    >
                      {t.etiqueta}
                    </button>
                  ))}
                </div>
              ) : null}
            </>
          )}
        </form>
      </Hoja>
    </>
  );
}
