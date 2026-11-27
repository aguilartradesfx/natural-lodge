'use client';

import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Loader2, Search, Trash2 } from 'lucide-react';
import { CLASE_BOTON_PRIMARIO, CLASE_BOTON_SECUNDARIO, ChipTipo, Hoja, api, formatoTelefono, mensajeError, nombreCompleto, origenLabel, fechaCorta } from '@/components/panel/comun';
import type { Contacto } from '@/lib/crm/tipos';
import type { ContactoFila, PaginaContactos } from '@/lib/contactos/lista';
import type { VistaPreviaUnion } from '@/lib/contactos/union-db';
import { AvatarContacto } from '../piezas';

const CLASE_BOTON_PELIGRO =
  'inline-flex h-10 items-center justify-center gap-2 rounded-full bg-[#C2410C] px-4 text-sm font-medium text-white transition hover:bg-[#A8380A] disabled:cursor-not-allowed disabled:opacity-50 max-lg:min-h-11';

const numero = new Intl.NumberFormat('es-CR');

function plural(n: number, uno: string, varios: string) {
  return `${numero.format(n)} ${n === 1 ? uno : varios}`;
}

/**
 * "Unir con…": buscar la ficha duplicada, ver qué va a pasar y confirmar. Lo de la otra
 * ficha (historial, tareas, oportunidades, canales, reservas) pasa a esta, se completan
 * los datos vacíos y la otra se borra. El servidor lo hace todo o nada.
 */
export function HojaUnir({ abierta, onCerrar, contacto, onUnido }: { abierta: boolean; onCerrar: () => void; contacto: Contacto; onUnido: (texto: string) => void }) {
  const [q, setQ] = useState('');
  const [resultados, setResultados] = useState<ContactoFila[] | null>(null);
  const [buscando, setBuscando] = useState(false);
  const [elegido, setElegido] = useState<ContactoFila | null>(null);
  const [vista, setVista] = useState<VistaPreviaUnion | null>(null);
  const [cargandoVista, setCargandoVista] = useState(false);
  const [uniendo, setUniendo] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pedido = useRef(0);

  // Al abrir, se busca por el correo o el nombre (lo más común: la misma persona por dos canales).
  const [abiertaAntes, setAbiertaAntes] = useState(false);
  if (abierta !== abiertaAntes) {
    setAbiertaAntes(abierta);
    if (abierta) {
      setQ(contacto.email ?? ([contacto.nombre, contacto.apellidos].filter(Boolean).join(' ') || ''));
      setElegido(null);
      setVista(null);
      setError(null);
    }
  }

  const corto = q.trim().length < 2;
  useEffect(() => {
    const t = q.trim();
    if (!abierta || t.length < 2) return;
    const n = ++pedido.current;
    const id = window.setTimeout(async () => {
      setBuscando(true);
      try {
        const r = await api<PaginaContactos>(`/api/contactos?q=${encodeURIComponent(t)}&limite=8`);
        if (n === pedido.current) setResultados(r.contactos.filter((c) => c.id !== contacto.id));
      } catch (e) {
        if (n === pedido.current) setError(mensajeError(e, 'No se pudo buscar.'));
      } finally {
        if (n === pedido.current) setBuscando(false);
      }
    }, 250);
    return () => window.clearTimeout(id);
  }, [q, abierta, contacto.id]);

  async function elegir(c: ContactoFila) {
    setElegido(c);
    setVista(null);
    setError(null);
    setCargandoVista(true);
    try {
      setVista(await api<VistaPreviaUnion>(`/api/contactos/${contacto.id}/unir?otro=${c.id}`));
    } catch (e) {
      setError(mensajeError(e, 'No se pudo preparar la unión.'));
    } finally {
      setCargandoVista(false);
    }
  }

  async function unir() {
    if (!elegido || uniendo) return;
    setUniendo(true);
    setError(null);
    try {
      await api(`/api/contactos/${contacto.id}/unir`, { method: 'POST', body: { otro: elegido.id } });
      onCerrar();
      onUnido(`Listo: ${nombreCompleto(elegido)} quedó unido a esta ficha.`);
    } catch (e) {
      setError(mensajeError(e, 'No se pudieron unir. No se cambió nada.'));
    } finally {
      setUniendo(false);
    }
  }

  const c = vista?.conteos;
  const pasan = c
    ? [
        c.actividades ? plural(c.actividades, 'actividad del historial', 'actividades del historial') : '',
        c.tareas ? plural(c.tareas, 'tarea', 'tareas') : '',
        c.oportunidades ? plural(c.oportunidades, 'oportunidad', 'oportunidades') : '',
        c.reservas ? plural(c.reservas, 'reserva', 'reservas') : '',
        c.canales ? plural(c.canales, 'canal', 'canales') : '',
      ].filter(Boolean)
    : [];

  return (
    <Hoja
      abierta={abierta}
      onCerrar={() => !uniendo && onCerrar()}
      titulo={elegido ? 'Unir las dos fichas' : 'Unir con otra ficha'}
      descripcion={elegido ? `Queda ${nombreCompleto(contacto)} con todo lo de la otra.` : 'Buscá la ficha duplicada de esta persona.'}
      mostrarDescripcion
      ancho="sm:max-w-lg"
      pie={
        elegido ? (
          <div className="space-y-2">
            {error ? (
              <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-[12.5px] text-red-700">
                {error}
              </p>
            ) : null}
            <div className="flex gap-2">
              <button type="button" onClick={() => (setElegido(null), setVista(null), setError(null))} disabled={uniendo} className={CLASE_BOTON_SECUNDARIO}>
                <ArrowLeft className="h-4 w-4" aria-hidden />
                Otra
              </button>
              <button type="button" onClick={unir} disabled={!vista || uniendo} className={`${CLASE_BOTON_PRIMARIO} flex-1`}>
                {uniendo ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
                {uniendo ? 'Uniendo…' : 'Unir y borrar la otra ficha'}
              </button>
            </div>
          </div>
        ) : undefined
      }
    >
      {!elegido ? (
        <div className="space-y-3">
          <label className="flex h-11 items-center gap-2 rounded-xl border border-[#E6E7E0] bg-white px-3 focus-within:border-[#141613]/40">
            <Search className="h-4 w-4 shrink-0 text-[#A3A79C]" aria-hidden />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              autoFocus
              placeholder="Nombre, correo, teléfono o empresa"
              aria-label="Buscar la otra ficha"
              className="min-w-0 flex-1 bg-transparent text-base text-[#141613] placeholder:text-[#A3A79C] focus:outline-none lg:text-sm"
            />
            {buscando ? <Loader2 className="h-4 w-4 animate-spin text-[#A3A79C]" aria-hidden /> : null}
          </label>
          {error ? <p className="rounded-xl bg-red-50 px-3 py-2 text-[12.5px] text-red-700">{error}</p> : null}
          {corto || resultados === null ? (
            <p className="px-1 text-[12.5px] text-[#7C8176]">{corto ? 'Escribí al menos dos letras.' : 'Buscando…'}</p>
          ) : resultados.length === 0 ? (
            <p className="px-1 text-[12.5px] text-[#7C8176]">No hay otras fichas con eso.</p>
          ) : (
            <ul className="divide-y divide-[#E9ECE3] rounded-2xl border border-[#E9ECE3]">
              {resultados.map((r) => (
                <li key={r.id}>
                  <button type="button" onClick={() => elegir(r)} className="flex min-h-[60px] w-full items-center gap-3 px-3 py-2.5 text-left transition hover:bg-[#F6F7F2]">
                    <AvatarContacto c={r} tam={34} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[14px] font-medium text-[#141613]">{nombreCompleto(r)}</span>
                      <span className="block truncate text-[12px] text-[#7C8176]">
                        {[formatoTelefono(r.telefono), r.email, r.empresa].filter(Boolean).join(' · ') || origenLabel(r.origen)}
                      </span>
                    </span>
                    <ChipTipo tipo={r.tipo} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-2">
            <FichaChica titulo="Queda" c={contacto} />
            <FichaChica titulo="Se borra" c={elegido} peligro />
          </div>
          {cargandoVista ? (
            <p className="flex items-center gap-2 text-[13px] text-[#7C8176]">
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Revisando qué tiene la otra ficha…
            </p>
          ) : vista ? (
            <ul className="space-y-2 rounded-2xl bg-[#F6F7F2] p-3.5 text-[13px] text-[#3D4238]">
              <li>
                <strong className="font-semibold text-[#141613]">Pasan a esta ficha:</strong> {pasan.length ? pasan.join(', ') : 'nada (la otra está vacía)'}.
              </li>
              <li>
                <strong className="font-semibold text-[#141613]">Se completan:</strong>{' '}
                {vista.plan.completados.length ? vista.plan.completados.join(', ') : 'nada; esta ficha ya tiene esos datos'}
                {vista.plan.camposNuevos.length ? ` y ${plural(vista.plan.camposNuevos.length, 'campo personalizado', 'campos personalizados')}` : ''}.
              </li>
              {vista.plan.etiquetasNuevas.length ? (
                <li>
                  <strong className="font-semibold text-[#141613]">Etiquetas nuevas:</strong> {vista.plan.etiquetasNuevas.join(', ')}.
                </li>
              ) : null}
              <li className="text-[#7C8176]">Nada de esta ficha se pisa. La otra se borra y no se puede deshacer.</li>
            </ul>
          ) : null}
        </div>
      )}
    </Hoja>
  );
}

function FichaChica({ titulo, c, peligro = false }: { titulo: string; c: Pick<Contacto, 'nombre' | 'apellidos' | 'email' | 'telefono' | 'empresa' | 'created_at'>; peligro?: boolean }) {
  return (
    <div className={`min-w-0 rounded-2xl border p-3 ${peligro ? 'border-[#F3D3C4] bg-[#FDF6F2]' : 'border-[#DDEFB8] bg-[#F6FBEA]'}`}>
      <p className={`text-[10.5px] font-semibold uppercase tracking-[0.14em] ${peligro ? 'text-[#B03A0B]' : 'text-[#4A6B17]'}`}>{titulo}</p>
      <p className="mt-1 truncate text-[14px] font-semibold text-[#141613]">{nombreCompleto(c)}</p>
      <p className="truncate text-[12px] text-[#7C8176]">{c.email || formatoTelefono(c.telefono) || '—'}</p>
      <p className="truncate text-[12px] text-[#A3A79C]">Desde {fechaCorta(c.created_at)}</p>
    </div>
  );
}

/** Confirmación para borrar el contacto con todo su historial. */
export function HojaBorrar({ abierta, onCerrar, contacto, onBorrado }: { abierta: boolean; onCerrar: () => void; contacto: Contacto; onBorrado: () => void }) {
  const [borrando, setBorrando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function borrar() {
    setBorrando(true);
    setError(null);
    try {
      await api(`/api/contactos/${contacto.id}`, { method: 'DELETE' });
      onBorrado();
    } catch (e) {
      setError(mensajeError(e, 'No se pudo borrar el contacto.'));
      setBorrando(false);
    }
  }

  return (
    <Hoja
      abierta={abierta}
      onCerrar={() => !borrando && onCerrar()}
      titulo="¿Borrar este contacto?"
      descripcion={`Se borra ${nombreCompleto(contacto)} con su historial, sus tareas y sus oportunidades. Sus reservas de Orbe quedan, pero sin contacto. No se puede deshacer.`}
      mostrarDescripcion
      ancho="sm:max-w-sm"
      pie={
        <div className="space-y-2">
          {error ? (
            <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-[12.5px] text-red-700">
              {error}
            </p>
          ) : null}
          <div className="flex gap-2">
            <button type="button" onClick={onCerrar} disabled={borrando} className={`${CLASE_BOTON_SECUNDARIO} flex-1`}>
              Cancelar
            </button>
            <button type="button" onClick={borrar} disabled={borrando} className={`${CLASE_BOTON_PELIGRO} flex-1`}>
              {borrando ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Trash2 className="h-4 w-4" aria-hidden />}
              Borrar
            </button>
          </div>
        </div>
      }
    />
  );
}
