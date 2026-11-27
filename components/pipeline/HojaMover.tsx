'use client';

import { useState, type FormEvent } from 'react';
import { Loader2 } from 'lucide-react';
import { CLASE_INPUT, Campo, Hoja, mensajeError } from '@/components/panel/comun';
import { LG_CAMPO, M_BOTON_CLARO, M_BOTON_OSCURO } from '@/components/panel/disenio';
import type { EtapaTablero, TarjetaOportunidad } from '@/lib/pipeline/tipos';

// Panel "Mover oportunidad". Dos usos:
// - Teléfono: el botón "Mover" de la tarjeta lo abre con un selector de etapa (como en
//   EcoViva: nada de arrastrar en el teléfono). Se guarda recién cuando el servidor responde.
// - Escritorio: al soltar una tarjeta (o elegir en «Mover a…») una etapa de tipo
//   "perdida", se abre con esa etapa fija para anotar el motivo, que es opcional.

export interface PedidoMover {
  tarjeta: TarjetaOportunidad;
  /** Etapa ya elegida (escritorio); sin ella se muestra el selector. */
  destinoFijo?: string;
}

export function HojaMover({
  pedido,
  etapas,
  onCerrar,
  onConfirmar,
}: {
  pedido: PedidoMover | null;
  etapas: EtapaTablero[];
  onCerrar: () => void;
  onConfirmar: (t: TarjetaOportunidad, etapaId: string, motivo: string | null) => Promise<void>;
}) {
  const t = pedido?.tarjeta ?? null;
  const [destino, setDestino] = useState(pedido?.destinoFijo ?? t?.etapa_id ?? '');
  const [motivo, setMotivo] = useState('');
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const etapa = etapas.find((e) => e.id === destino);
  const igual = !t || destino === t.etapa_id;
  const perdida = etapa?.tipo === 'perdida';

  async function guardar(e?: FormEvent) {
    e?.preventDefault();
    if (!t || igual || guardando) return;
    setGuardando(true);
    setError(null);
    try {
      await onConfirmar(t, destino, perdida ? motivo.trim() || null : null);
      onCerrar();
    } catch (err) {
      setError(`No se pudo mover a ${etapa?.nombre ?? 'esa etapa'}. ${mensajeError(err, '')}`.trim());
    } finally {
      setGuardando(false);
    }
  }

  return (
    <Hoja
      abierta={Boolean(pedido)}
      onCerrar={() => {
        if (!guardando) onCerrar();
      }}
      titulo={pedido?.destinoFijo ? `Mover a ${etapa?.nombre ?? ''}` : 'Mover oportunidad'}
      descripcion={t?.nombre ?? ''}
      mostrarDescripcion
      pie={
        <div>
          {error ? (
            <p role="alert" className="mb-2 rounded-lg bg-red-50 px-3 py-2 text-[12.5px] text-red-700">
              {error}
            </p>
          ) : null}
          <div className="flex gap-2">
            {pedido?.destinoFijo ? (
              <button type="button" onClick={onCerrar} disabled={guardando} className={`${M_BOTON_CLARO} sm:rounded-full`}>
                Cancelar
              </button>
            ) : null}
            <button type="submit" form="hoja-mover-oportunidad" disabled={igual || guardando} className={`${M_BOTON_OSCURO} flex-1 text-[14px] sm:rounded-full`}>
              {guardando ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
              {guardando ? 'Moviendo…' : igual ? 'Elegí la etapa nueva' : `Mover a ${etapa?.nombre ?? ''}`}
            </button>
          </div>
        </div>
      }
    >
      <form id="hoja-mover-oportunidad" onSubmit={guardar} className="space-y-4">
        {!pedido?.destinoFijo ? (
          <Campo label="Nueva etapa">
            <select value={destino} onChange={(e) => setDestino(e.target.value)} disabled={guardando} className={`${CLASE_INPUT} ${LG_CAMPO} min-h-12`}>
              {etapas.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.nombre}
                  {t && x.id === t.etapa_id ? ' (actual)' : ''}
                  {x.tipo === 'ganada' ? ' · ganada' : x.tipo === 'perdida' ? ' · perdida' : ''}
                </option>
              ))}
            </select>
          </Campo>
        ) : null}
        {perdida && !igual ? (
          <Campo label="¿Por qué se perdió? (opcional)" ayuda="Queda en la oportunidad y en el historial del contacto.">
            <input
              className={`${CLASE_INPUT} ${LG_CAMPO}`}
              value={motivo}
              onChange={(e) => setMotivo(e.target.value)}
              maxLength={500}
              autoFocus={Boolean(pedido?.destinoFijo)}
              placeholder="Ya trabajan con otro lodge, sin presupuesto…"
            />
          </Campo>
        ) : null}
        {etapa?.tipo === 'ganada' && !igual ? (
          <p className="rounded-xl bg-[#EEF8D6] px-3 py-2 text-[12.5px] text-[#4A6B17]">La oportunidad queda como ganada.</p>
        ) : null}
      </form>
    </Hoja>
  );
}
