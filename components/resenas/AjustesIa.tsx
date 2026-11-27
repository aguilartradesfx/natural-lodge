'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Bot, ChevronDown } from 'lucide-react';
import { api, mensajeError, Hoja, CLASE_BOTON_PRIMARIO, CLASE_BOTON_SECUNDARIO } from '@/components/panel/comun';
import { BOTON_LIMA } from '@/components/panel/disenio';
import type { AjustesResenasIa } from '@/lib/ajustes';
import { Interruptor } from '@/components/comentarios/piezas';

// Tarjeta "IA de reseñas" (ajuste resenas_ia): el interruptor que pidió el cliente, el modo
// (borradores o publicar sola), el mínimo de estrellas para publicar sola (las bajas siempre
// van a borrador), indicaciones extra y la firma. Es la tarjeta destacada de la pantalla.

const CAMPO_OSCURO =
  'w-full rounded-xl border border-white/15 bg-white/[0.06] px-3 py-2 text-base text-white placeholder:text-white/40 focus:border-[#C6F36B]/60 focus:outline-none lg:text-sm max-lg:min-h-11';

export function AjustesIa({ inicial }: { inicial: AjustesResenasIa }) {
  const router = useRouter();
  const [a, setA] = useState(inicial);
  const [guardado, setGuardado] = useState(inicial);
  const [abierta, setAbierta] = useState(false);
  const [confirmar, setConfirmar] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const cambios = a.modo !== guardado.modo || a.minimo_estrellas_auto !== guardado.minimo_estrellas_auto || a.instrucciones !== guardado.instrucciones || a.firma !== guardado.firma;

  const guardar = async (parcial: Partial<AjustesResenasIa>) => {
    setGuardando(true);
    setError(null);
    try {
      const r = await api<AjustesResenasIa>('/api/resenas/ajustes', { method: 'PUT', body: parcial });
      setGuardado(r);
      setA((x) => ({ ...x, ...r }));
      router.refresh();
    } catch (e) {
      setError(mensajeError(e, 'No se pudo guardar.'));
    } finally {
      setGuardando(false);
      setConfirmar(false);
    }
  };

  return (
    <section className="rounded-[20px] bg-[#123C2D] p-[18px] text-white lg:bg-[#123A2A] lg:p-6" aria-label="IA de reseñas">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-white/10 text-[#C6F36B]">
            <Bot className="h-5 w-5" aria-hidden />
          </span>
          <div className="min-w-0">
            <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-white/60 lg:text-[11px]">IA de reseñas</p>
            <p className="mt-0.5 text-[16px] font-semibold tracking-[-0.02em]">{guardado.activa ? (guardado.modo === 'auto' ? 'Encendida · publica sola' : 'Encendida · deja borradores') : 'Apagada'}</p>
          </div>
        </div>
        <Interruptor
          activo={guardado.activa}
          oscuro
          deshabilitado={guardando}
          etiqueta={guardado.activa ? 'Apagar la IA de reseñas' : 'Encender la IA de reseñas'}
          onCambiar={(v) => (v ? setConfirmar(true) : guardar({ activa: false }))}
        />
      </div>
      <p className="mt-3 text-[12.5px] leading-snug text-white/70">
        {guardado.activa
          ? guardado.modo === 'auto'
            ? `Con cada reseña nueva escribe la respuesta. Las de ${guardado.minimo_estrellas_auto}★ o más las publica sola; las demás quedan como borrador para revisar.`
            : 'Con cada reseña nueva escribe una respuesta y la deja como borrador para que el equipo la apruebe.'
          : 'Las reseñas nuevas solo avisan en la campana. Igual podés pedirle una sugerencia a la IA en cada reseña.'}
      </p>
      {error ? <p className="mt-2 rounded-lg bg-white/10 px-2.5 py-1.5 text-[12px] text-[#FCD9C5]">{error}</p> : null}

      <button type="button" onClick={() => setAbierta((x) => !x)} aria-expanded={abierta} className="mt-3 inline-flex min-h-10 items-center gap-1 text-[13px] font-medium text-[#C6F36B]">
        Configurar
        <ChevronDown className={`h-4 w-4 transition ${abierta ? 'rotate-180' : ''}`} aria-hidden />
      </button>

      {abierta ? (
        <div className="mt-2 space-y-4 border-t border-white/10 pt-4">
          <div>
            <p className="mb-1.5 text-[12px] font-medium text-white/60">Qué hace con cada reseña nueva</p>
            <div className="grid grid-cols-2 gap-1 rounded-xl bg-white/[0.06] p-1" role="group" aria-label="Modo">
              {(
                [
                  ['borrador', 'Deja borrador'],
                  ['auto', 'Publica sola'],
                ] as const
              ).map(([id, t]) => (
                <button key={id} type="button" aria-pressed={a.modo === id} onClick={() => setA({ ...a, modo: id })} className={`min-h-9 rounded-lg text-[13px] font-medium transition ${a.modo === id ? 'bg-[#C6F36B] text-[#123A2A]' : 'text-white/70 hover:text-white'}`}>
                  {t}
                </button>
              ))}
            </div>
          </div>
          {a.modo === 'auto' ? (
            <div>
              <p className="mb-1.5 text-[12px] font-medium text-white/60">Publica sola desde</p>
              <div className="grid grid-cols-2 gap-1 rounded-xl bg-white/[0.06] p-1" role="group" aria-label="Mínimo de estrellas">
                {[4, 5].map((n) => (
                  <button key={n} type="button" aria-pressed={a.minimo_estrellas_auto === n} onClick={() => setA({ ...a, minimo_estrellas_auto: n })} className={`min-h-9 rounded-lg text-[13px] font-medium transition ${a.minimo_estrellas_auto === n ? 'bg-[#C6F36B] text-[#123A2A]' : 'text-white/70 hover:text-white'}`}>
                    {n === 5 ? 'Solo 5★' : '4★ o más'}
                  </button>
                ))}
              </div>
              <p className="mt-1.5 text-[11.5px] text-white/50">Las de 3★ o menos siempre quedan como borrador.</p>
            </div>
          ) : null}
          <label className="block">
            <span className="mb-1.5 block text-[12px] font-medium text-white/60">Indicaciones extra</span>
            <textarea value={a.instrucciones} onChange={(e) => setA({ ...a, instrucciones: e.target.value })} rows={3} maxLength={2000} placeholder="Ej.: mencioná la temporada de aves migratorias; si hablan del guía, agradecé por su nombre." className={`${CAMPO_OSCURO} resize-y`} />
          </label>
          <label className="block">
            <span className="mb-1.5 block text-[12px] font-medium text-white/60">Firma</span>
            <input value={a.firma} onChange={(e) => setA({ ...a, firma: e.target.value })} maxLength={120} className={CAMPO_OSCURO} />
          </label>
          <button type="button" onClick={() => guardar({ modo: a.modo, minimo_estrellas_auto: a.minimo_estrellas_auto, instrucciones: a.instrucciones, firma: a.firma })} disabled={!cambios || guardando} className={`${BOTON_LIMA} w-full max-lg:min-h-11`}>
            {guardando ? 'Guardando…' : cambios ? 'Guardar' : 'Guardado'}
          </button>
        </div>
      ) : null}

      <Hoja
        abierta={confirmar}
        onCerrar={() => setConfirmar(false)}
        titulo="¿Encender la IA de reseñas?"
        descripcion="Confirmar que se enciende la IA de reseñas"
        pie={
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setConfirmar(false)} className={CLASE_BOTON_SECUNDARIO}>
              Cancelar
            </button>
            <button type="button" onClick={() => guardar({ activa: true })} disabled={guardando} className={CLASE_BOTON_PRIMARIO}>
              {guardando ? 'Encendiendo…' : 'Sí, encender'}
            </button>
          </div>
        }
      >
        <p className="text-[14px] leading-relaxed text-[#3D4238]">
          {guardado.modo === 'auto'
            ? `Con cada reseña nueva, la IA escribe la respuesta y la PUBLICA sola en Google o Facebook si tiene ${guardado.minimo_estrellas_auto}★ o más. Las demás quedan como borrador.`
            : 'Con cada reseña nueva, la IA escribe una respuesta y la deja como borrador. No publica nada sin que alguien del equipo la apruebe.'}
        </p>
      </Hoja>
    </section>
  );
}
