'use client';

import { useMemo, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { CheckCheck, Clock, MessageSquareQuote, RefreshCw, Star } from 'lucide-react';
import { api, mensajeError, fechaRelativa, AvisoFlotante, Vacio, PastillasFiltro, type DatosAviso } from '@/components/panel/comun';
import { BOTON_CLARO, EncabezadoEscritorio, EncabezadoMovil, M_BOTON_ICONO, M_METRICA, TarjetaIndicador, ETIQUETA } from '@/components/panel/disenio';
import { estrellasEfectivas, type Resena } from '@/lib/resenas/mapeo';
import type { DatosResenas } from '@/lib/resenas/datos';
import { AjustesIa } from './AjustesIa';
import { TarjetaResena } from './TarjetaResena';
import { PerfilGoogle } from './PerfilGoogle';
import { Estrellas } from './piezas';

// Reseñas de Google y Facebook: indicadores, la IA de reseñas (tarjeta destacada), pestañas
// Pendientes / Borradores de la IA / Respondidas / Todas / Perfil de Google, filtros por red
// y estrellas, y cada reseña con su editor de respuesta.

export type TabResenas = 'pendientes' | 'borradores' | 'respondidas' | 'todas' | 'google';

const formatoHoras = (h: number | null) => {
  if (h === null) return '—';
  if (h < 1) return `${Math.max(1, Math.round(h * 60))} min`;
  if (h < 48) return `${Math.round(h)} h`;
  return `${Math.round(h / 24)} días`;
};

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

export function ResenasPantalla({ datos, tab }: { datos: DatosResenas; tab: TabResenas }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [red, setRed] = useState<'' | 'googlebusiness' | 'facebook'>('');
  const [estrellas, setEstrellas] = useState<'' | '5' | '4' | '3' | '2' | '1'>('');
  const [sincronizando, setSincronizando] = useState(false);
  const [aviso, setAviso] = useState<DatosAviso | null>(null);
  const i = datos.indicadores;

  const irTab = (t: TabResenas) => {
    const q = new URLSearchParams(params.toString());
    if (t === 'pendientes') q.delete('tab');
    else q.set('tab', t);
    const s = q.toString();
    router.push(`${pathname}${s ? `?${s}` : ''}`, { scroll: false });
  };

  const sincronizar = async () => {
    setSincronizando(true);
    try {
      const r = await api<{ leidas: number; nuevas: number; fallidas: { cuenta: string; error: string }[] }>('/api/resenas/sincronizar', { method: 'POST' });
      setAviso({
        id: Date.now(),
        texto: r.fallidas.length ? `Leídas ${r.leidas}; falló ${r.fallidas.map((f) => f.cuenta).join(', ')}` : `Listo: ${r.leidas} reseña${r.leidas === 1 ? '' : 's'}${r.nuevas ? `, ${r.nuevas} nueva${r.nuevas === 1 ? '' : 's'}` : ''}.`,
        tono: r.fallidas.length ? 'error' : 'ok',
      });
      router.refresh();
    } catch (e) {
      setAviso({ id: Date.now(), texto: mensajeError(e, 'No se pudieron sincronizar las reseñas.'), tono: 'error' });
    } finally {
      setSincronizando(false);
    }
  };

  const lista = useMemo(() => {
    const porTab = (r: Resena) =>
      tab === 'pendientes' ? r.estado === 'pendiente' : tab === 'borradores' ? r.estado === 'borrador_ia' : tab === 'respondidas' ? r.estado === 'respondida' : true;
    return datos.resenas.filter((r) => porTab(r) && (!red || r.plataforma === red) && (!estrellas || estrellasEfectivas(r) === Number(estrellas)));
  }, [datos.resenas, tab, red, estrellas]);

  const conteo = { pendientes: i.pendientes, borradores: i.borradores, respondidas: i.respondidas, todas: i.total };
  const tabs: { id: TabResenas; label: string }[] = [
    { id: 'pendientes', label: `Pendientes · ${conteo.pendientes}` },
    { id: 'borradores', label: `Borradores de la IA · ${conteo.borradores}` },
    { id: 'respondidas', label: `Respondidas · ${conteo.respondidas}` },
    { id: 'todas', label: `Todas · ${conteo.todas}` },
    { id: 'google', label: 'Perfil de Google' },
  ];
  const maxDist = Math.max(1, ...Object.values(i.distribucion), i.recomiendan, i.noRecomiendan);
  const maxMes = Math.max(1, ...i.tendencia.map((t) => t.cantidad));
  const redes = [datos.conectadas.google ? 'Google' : null, datos.conectadas.facebook ? 'Facebook' : null].filter(Boolean).join(' y ') || 'ninguna red conectada';

  const botonSync = (
    <button type="button" onClick={sincronizar} disabled={sincronizando} className={BOTON_CLARO}>
      <RefreshCw className={`h-4 w-4 ${sincronizando ? 'animate-spin' : ''}`} aria-hidden />
      {sincronizando ? 'Sincronizando…' : 'Sincronizar reseñas'}
    </button>
  );

  return (
    <>
      <EncabezadoMovil
        sobretitulo="Marketing"
        titulo="Reseñas"
        bajada={`${redes} · ${i.pendientes + i.borradores} por responder`}
        accion={
          <button type="button" onClick={sincronizar} disabled={sincronizando} aria-label="Sincronizar reseñas" className={M_BOTON_ICONO}>
            <RefreshCw className={`h-5 w-5 ${sincronizando ? 'animate-spin' : ''}`} />
          </button>
        }
      />
      <EncabezadoEscritorio
        sobretitulo={`Marketing · ${redes}`}
        titulo="Reseñas."
        bajada={`${i.pendientes + i.borradores} por responder${datos.ultimaSincronizacion ? ` · actualizado ${fechaRelativa(datos.ultimaSincronizacion)}` : ''}`}
        acciones={botonSync}
      />

      {/* Indicadores */}
      <div className="mb-5 grid grid-cols-2 gap-2.5 lg:hidden">
        <div className={M_METRICA}>
          <p className="text-[28px] font-semibold leading-none tracking-[-0.04em] text-[#151914] tabular-nums">{i.promedio !== null ? i.promedio.toFixed(1) : '—'}</p>
          <p className="mt-1.5 text-[11.5px] text-[#6F7568]">Promedio{i.conCalificacion ? ` (${i.conCalificacion} con estrellas)` : ''}</p>
        </div>
        <div className={M_METRICA}>
          <p className="text-[28px] font-semibold leading-none tracking-[-0.04em] text-[#151914] tabular-nums">{i.total}</p>
          <p className="mt-1.5 text-[11.5px] text-[#6F7568]">Reseñas</p>
        </div>
        <div className={M_METRICA}>
          <p className="text-[28px] font-semibold leading-none tracking-[-0.04em] text-[#151914] tabular-nums">{i.porcentajeRespondidas !== null ? `${i.porcentajeRespondidas}%` : '—'}</p>
          <p className="mt-1.5 text-[11.5px] text-[#6F7568]">Respondidas</p>
        </div>
        <div className={M_METRICA}>
          <p className="text-[28px] font-semibold leading-none tracking-[-0.04em] text-[#151914] tabular-nums">{formatoHoras(i.horasRespuesta)}</p>
          <p className="mt-1.5 text-[11.5px] text-[#6F7568]">Tiempo de respuesta</p>
        </div>
      </div>
      <div className="mb-6 hidden grid-cols-4 gap-4 lg:grid">
        <TarjetaIndicador
          icono={<Star className="h-5 w-5" />}
          valor={i.promedio !== null ? i.promedio.toFixed(1) : '—'}
          etiqueta="Promedio de estrellas"
          detalle={i.conCalificacion ? `${i.conCalificacion} con estrellas · ${i.recomiendan} recomiendan` : `${i.recomiendan} recomiendan en Facebook`}
          tono="ambar"
        />
        <TarjetaIndicador icono={<MessageSquareQuote className="h-5 w-5" />} valor={i.total} etiqueta="Reseñas" detalle={redes} tono="gris" />
        <TarjetaIndicador icono={<CheckCheck className="h-5 w-5" />} valor={i.porcentajeRespondidas !== null ? `${i.porcentajeRespondidas}%` : '—'} etiqueta="Respondidas" detalle={`${i.respondidas} con respuesta`} tono="lima" />
        <TarjetaIndicador icono={<Clock className="h-5 w-5" />} valor={formatoHoras(i.horasRespuesta)} etiqueta="Tiempo de respuesta" detalle="Mediana desde la reseña" tono="cielo" />
      </div>

      <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_360px] lg:items-start lg:gap-6">
        <div className="min-w-0">
          {/* En el teléfono la IA va arriba: es lo que pidió el cliente. */}
          <div className="mb-5 lg:hidden">
            <AjustesIa inicial={datos.ajustes} />
          </div>

          <PastillasFiltro className="mb-3" etiqueta="Pestañas de reseñas" valor={tab} onCambiar={irTab} opciones={tabs} />

          {tab === 'google' ? (
            <PerfilGoogle conectadoInicial={datos.conectadas.google} />
          ) : (
            <>
              <div className="mb-4 flex flex-wrap items-center gap-2">
                <PastillasFiltro
                  etiqueta="Red"
                  valor={red}
                  onCambiar={setRed}
                  opciones={[
                    { id: '', label: 'Todas las redes' },
                    { id: 'googlebusiness', label: 'Google' },
                    { id: 'facebook', label: 'Facebook' },
                  ]}
                />
                <label className="inline-flex h-9 items-center gap-1.5 rounded-full bg-white px-3 text-[13px] text-[#3D4238] ring-1 ring-inset ring-black/[0.06] max-lg:h-10">
                  <Star className="h-3.5 w-3.5 text-[#E0A030]" aria-hidden />
                  <select value={estrellas} onChange={(e) => setEstrellas(e.target.value as typeof estrellas)} aria-label="Estrellas" className="bg-transparent text-[13px] focus:outline-none max-lg:text-base">
                    <option value="">Todas las estrellas</option>
                    {['5', '4', '3', '2', '1'].map((n) => (
                      <option key={n} value={n}>
                        {n} estrella{n === '1' ? '' : 's'}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              {lista.length ? (
                <ul className="space-y-3 lg:space-y-4">
                  {lista.map((r) => (
                    <TarjetaResena key={`${r.id}:${r.updated_at}`} r={r} onAviso={(texto, tono) => setAviso({ id: Date.now(), texto, tono })} />
                  ))}
                </ul>
              ) : (
                <Vacio
                  icono={<Star className="h-5 w-5" />}
                  texto={
                    !datos.resenas.length
                      ? 'Todavía no hay reseñas en el panel. Tocá «Sincronizar reseñas» para traer las de Facebook (y las de Google cuando esté conectado).'
                      : tab === 'pendientes'
                        ? 'No hay reseñas sin responder. 🎉'
                        : tab === 'borradores'
                          ? 'La IA no tiene borradores esperando.'
                          : 'No hay reseñas con estos filtros.'
                  }
                />
              )}
            </>
          )}
        </div>

        <aside className="mt-5 space-y-4 lg:sticky lg:top-24 lg:mt-0 lg:space-y-5">
          <div className="hidden lg:block">
            <AjustesIa inicial={datos.ajustes} />
          </div>
          <section className="rounded-[19px] border border-[#E9ECE3] bg-white p-[17px] lg:rounded-[20px] lg:border-black/[0.04] lg:p-6 lg:shadow-[0_1px_2px_rgba(20,28,16,0.04),0_12px_32px_-18px_rgba(20,28,16,0.18)]">
            <div className="flex items-baseline justify-between gap-2">
              <p className={`text-[10px] font-semibold uppercase tracking-[0.14em] text-[#6F7568] ${ETIQUETA}`}>Por estrellas</p>
              {i.promedio !== null ? <Estrellas valor={i.promedio} tam={13} /> : null}
            </div>
            <ul className="mt-3 space-y-1.5">
              {([5, 4, 3, 2, 1] as const).map((n) => (
                <li key={n} className="flex items-center gap-2 text-[12.5px]">
                  <span className="w-6 shrink-0 tabular-nums text-[#7C8176]">{n}★</span>
                  <span className="h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-[#F0F1EC]">
                    <span className="block h-full rounded-full bg-[#E0A030]" style={{ width: `${(i.distribucion[n] / maxDist) * 100}%` }} />
                  </span>
                  <span className="w-6 shrink-0 text-right tabular-nums text-[#3D4238]">{i.distribucion[n]}</span>
                </li>
              ))}
              {i.recomiendan || i.noRecomiendan ? (
                <>
                  <li className="flex items-center gap-2 pt-1 text-[12.5px]">
                    <span className="w-6 shrink-0 text-[#7C8176]">👍</span>
                    <span className="h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-[#F0F1EC]">
                      <span className="block h-full rounded-full bg-[#6FA82B]" style={{ width: `${(i.recomiendan / maxDist) * 100}%` }} />
                    </span>
                    <span className="w-6 shrink-0 text-right tabular-nums text-[#3D4238]">{i.recomiendan}</span>
                  </li>
                  <li className="flex items-center gap-2 text-[12.5px]">
                    <span className="w-6 shrink-0 text-[#7C8176]">👎</span>
                    <span className="h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-[#F0F1EC]">
                      <span className="block h-full rounded-full bg-[#C2410C]" style={{ width: `${(i.noRecomiendan / maxDist) * 100}%` }} />
                    </span>
                    <span className="w-6 shrink-0 text-right tabular-nums text-[#3D4238]">{i.noRecomiendan}</span>
                  </li>
                  <li className="pt-1 text-[11px] text-[#A3A79C]">Facebook no da estrellas: «recomienda» o «no recomienda».</li>
                </>
              ) : null}
            </ul>
            <p className={`mt-5 text-[10px] font-semibold uppercase tracking-[0.14em] text-[#6F7568] ${ETIQUETA}`}>Últimos 6 meses</p>
            <div className="mt-3 flex h-24 items-end gap-2">
              {i.tendencia.map((t) => (
                <div key={t.mes} className="flex min-w-0 flex-1 flex-col items-center gap-1">
                  <span className="text-[10.5px] tabular-nums text-[#7C8176]">{t.cantidad || ''}</span>
                  <span className="w-full rounded-t-md bg-[#141613]" style={{ height: `${Math.max(3, (t.cantidad / maxMes) * 64)}px`, opacity: t.cantidad ? 1 : 0.12 }} title={t.promedio ? `${t.promedio.toFixed(1)}★` : undefined} />
                  <span className="text-[10.5px] text-[#A3A79C]">{MESES[Number(t.mes.slice(5, 7)) - 1]}</span>
                </div>
              ))}
            </div>
            {!i.tendencia.some((t) => t.cantidad) ? <p className="mt-2 text-[12px] text-[#A3A79C]">Sin reseñas nuevas en estos meses.</p> : null}
          </section>
        </aside>
      </div>

      <AvisoFlotante aviso={aviso} onCerrar={() => setAviso(null)} />
    </>
  );
}
