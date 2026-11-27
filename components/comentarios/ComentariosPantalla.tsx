'use client';

import { useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { BarChart3, ChevronDown, MessageCircle, MessageSquareQuote, Pencil, Plus, Power, Zap } from 'lucide-react';
import { api, mensajeError, fechaRelativa, Hoja, CLASE_BOTON_PRIMARIO, CLASE_BOTON_SECUNDARIO, AvisoFlotante, ErrorCaja, Cargando, Vacio, type DatosAviso } from '@/components/panel/comun';
import {
  BOTON_OSCURO,
  EncabezadoEscritorio,
  EncabezadoMovil,
  M_BOTON_ICONO,
  M_METRICA,
  SEGMENTO_CONTENEDOR,
  SegmentoMovil,
  TarjetaIndicador,
  segmento,
  TONO,
} from '@/components/panel/disenio';
import { NOMBRE_PLATAFORMA, resumenAcciones, resumenAlcance } from '@/lib/redes/comentarios-reglas';
import type { DatosComentarios, ReglaConEstado } from '@/lib/redes/comentarios-datos';
import { BaldosaRed, ChipZernio, Interruptor } from './piezas';
import { EditorRegla } from './EditorRegla';
import { ComentariosRecientes } from './ComentariosRecientes';
import { Miniatura } from './SelectorPublicaciones';

// "Comenta y recibe": reglas (tarjetas con su estado en Instagram/Facebook) y comentarios
// recientes. El editor se abre con ?regla=<id> o ?regla=nueva (pantalla entera en el teléfono).

type Tab = 'reglas' | 'recientes';

export function ComentariosPantalla({ datos, reglaAbierta, tab }: { datos: DatosComentarios; reglaAbierta: string | null; tab: Tab }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [aviso, setAviso] = useState<DatosAviso | null>(null);

  const ir = (cambios: Record<string, string | null>) => {
    const q = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(cambios)) {
      if (v === null) q.delete(k);
      else q.set(k, v);
    }
    const s = q.toString();
    router.push(`${pathname}${s ? `?${s}` : ''}`, { scroll: false });
  };

  const abierta = reglaAbierta === 'nueva' ? null : (datos.reglas.find((r) => r.id === reglaAbierta) ?? null);
  if (reglaAbierta && (reglaAbierta === 'nueva' || abierta)) {
    return <EditorRegla key={reglaAbierta} regla={abierta} cuentas={datos.cuentas} pipelines={datos.pipelines} onCerrar={() => ir({ regla: null })} />;
  }

  const { resumen } = datos;
  const ig = datos.cuentas.find((c) => c.platform === 'instagram');
  const fb = datos.cuentas.find((c) => c.platform === 'facebook');

  return (
    <>
      <EncabezadoMovil
        sobretitulo="Marketing"
        titulo="Comenta y recibe"
        bajada="Comentan una palabra, reciben un mensaje."
        accion={
          <button type="button" onClick={() => ir({ regla: 'nueva' })} aria-label="Nueva regla" className={M_BOTON_ICONO}>
            <Plus className="h-5 w-5" />
          </button>
        }
      />
      <EncabezadoEscritorio
        sobretitulo="Marketing · Instagram y Facebook"
        titulo="Comenta y recibe."
        bajada={`${resumen.activas} regla${resumen.activas === 1 ? '' : 's'} encendida${resumen.activas === 1 ? '' : 's'} · ${resumen.comentarios30} comentario${resumen.comentarios30 === 1 ? '' : 's'} en 30 días`}
        acciones={
          <button type="button" onClick={() => ir({ regla: 'nueva' })} className={BOTON_OSCURO}>
            <Plus className="h-4 w-4" aria-hidden />
            Nueva regla
          </button>
        }
      />

      {/* Indicadores */}
      <div className="mb-5 grid grid-cols-2 gap-2.5 lg:hidden">
        {[
          ['Encendidas', resumen.activas],
          ['En IG/FB', resumen.enZernio],
          ['Disparos', resumen.disparos],
          ['Comentarios 30 d', resumen.comentarios30],
        ].map(([t, v]) => (
          <div key={t} className={M_METRICA}>
            <p className="text-[28px] font-semibold leading-none tracking-[-0.04em] text-[#151914] tabular-nums">{v}</p>
            <p className="mt-1.5 text-[11.5px] text-[#6F7568]">{t}</p>
          </div>
        ))}
      </div>
      <div className="mb-6 hidden grid-cols-4 gap-4 lg:grid">
        <TarjetaIndicador icono={<Power className="h-5 w-5" />} valor={resumen.activas} etiqueta="Reglas encendidas" detalle={`de ${datos.reglas.length} en total`} tono="lima" />
        <TarjetaIndicador icono={<Zap className="h-5 w-5" />} valor={resumen.enZernio} etiqueta="Respondiendo en IG/FB" detalle="Con la automatización de Zernio" tono="tinta" />
        <TarjetaIndicador icono={<BarChart3 className="h-5 w-5" />} valor={resumen.disparos} etiqueta="Disparos" detalle="Comentarios que activaron una regla" tono="cielo" />
        <TarjetaIndicador icono={<MessageCircle className="h-5 w-5" />} valor={resumen.comentarios30} etiqueta="Comentarios" detalle="Últimos 30 días, en el CRM" tono="ambar" />
      </div>

      <SegmentoMovil
        className="mb-4 lg:hidden"
        etiqueta="Sección"
        valor={tab}
        onCambiar={(v) => ir({ tab: v === 'reglas' ? null : v })}
        opciones={[
          { id: 'reglas', label: `Reglas (${datos.reglas.length})` },
          { id: 'recientes', label: 'Comentarios recientes' },
        ]}
      />
      <div className="mb-5 hidden lg:block">
        <div className={SEGMENTO_CONTENEDOR} role="group" aria-label="Sección">
          <button type="button" aria-pressed={tab === 'reglas'} onClick={() => ir({ tab: null })} className={segmento(tab === 'reglas')}>
            Reglas · {datos.reglas.length}
          </button>
          <button type="button" aria-pressed={tab === 'recientes'} onClick={() => ir({ tab: 'recientes' })} className={segmento(tab === 'recientes')}>
            Comentarios recientes
          </button>
        </div>
      </div>

      <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start lg:gap-6">
        <div className="min-w-0">
          {tab === 'reglas' ? (
            datos.reglas.length ? (
              <ul className="space-y-3 lg:space-y-4">
                {datos.reglas.map((r) => (
                  <TarjetaRegla key={r.id} regla={r} onEditar={() => ir({ regla: r.id })} onAviso={(t, tono) => setAviso({ id: Date.now(), texto: t, tono })} />
                ))}
              </ul>
            ) : (
              <Vacio texto="Todavía no hay reglas. Creá la primera: qué palabra, en qué publicaciones y qué mensaje recibe." icono={<MessageSquareQuote className="h-5 w-5" />}>
                <button type="button" onClick={() => ir({ regla: 'nueva' })} className={CLASE_BOTON_PRIMARIO}>
                  <Plus className="h-4 w-4" aria-hidden />
                  Nueva regla
                </button>
              </Vacio>
            )
          ) : (
            <ComentariosRecientes comentarios={datos.comentarios} />
          )}
        </div>

        {/* Destacada: cómo funciona y qué está conectado */}
        <aside className="mt-5 rounded-[20px] bg-[#123C2D] p-[18px] text-white lg:sticky lg:top-24 lg:mt-0 lg:bg-[#123A2A] lg:p-6">
          <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-white/60 lg:text-[11px]">Cómo funciona</p>
          <ol className="mt-3 space-y-3 text-[13px] leading-snug text-white/85">
            <li className="flex gap-2.5">
              <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-[#C6F36B] text-[11px] font-bold text-[#123A2A]">1</span>
              Alguien comenta la palabra en una publicación.
            </li>
            <li className="flex gap-2.5">
              <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-[#C6F36B] text-[11px] font-bold text-[#123A2A]">2</span>
              Zernio le responde en público y le manda el mensaje privado al instante.
            </li>
            <li className="flex gap-2.5">
              <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-[#C6F36B] text-[11px] font-bold text-[#123A2A]">3</span>
              Queda como contacto en el CRM, con etiqueta, aviso, tarea u oportunidad.
            </li>
          </ol>
          <div className="mt-5 space-y-2 border-t border-white/10 pt-4">
            {[
              ['instagram', ig] as const,
              ['facebook', fb] as const,
            ].map(([red, c]) => (
              <div key={red} className="flex items-center gap-2.5">
                <BaldosaRed red={red} />
                <div className="min-w-0 flex-1">
                  <p className="text-[13px] font-medium">{NOMBRE_PLATAFORMA[red]}</p>
                  <p className="truncate text-[11.5px] text-white/60">{c ? `@${c.usuario} · conectado` : 'No conectado en Zernio'}</p>
                </div>
                <span className={`h-2 w-2 rounded-full ${c ? 'bg-[#C6F36B]' : 'bg-white/30'}`} aria-hidden />
              </div>
            ))}
          </div>
        </aside>
      </div>

      <AvisoFlotante aviso={aviso} onCerrar={() => setAviso(null)} />
    </>
  );
}

function TarjetaRegla({ regla, onEditar, onAviso }: { regla: ReglaConEstado; onEditar: () => void; onAviso: (t: string, tono?: 'ok' | 'error') => void }) {
  const router = useRouter();
  const [cambiando, setCambiando] = useState(false);
  const [confirmarApagar, setConfirmarApagar] = useState(false);
  const [stats, setStats] = useState<null | 'cargando' | Estadisticas>(null);
  const [errorStats, setErrorStats] = useState<string | null>(null);
  const acciones = resumenAcciones(regla, regla.etapaNombre);
  const enZernio = regla.zernio_ids.some((z) => z.activa);

  const alternar = async (activa: boolean) => {
    setCambiando(true);
    try {
      await api(`/api/comentarios/reglas/${regla.id}`, { method: 'PATCH', body: { activa } });
      onAviso(activa ? (regla.zernio_ids.length ? 'Encendida en el panel. Tocá "Activar en Instagram/Facebook" para que vuelva a responder.' : 'Regla encendida en el panel') : 'Regla apagada');
      router.refresh();
    } catch (e) {
      onAviso(mensajeError(e, 'No se pudo cambiar la regla.'), 'error');
    } finally {
      setCambiando(false);
      setConfirmarApagar(false);
    }
  };

  const verStats = async () => {
    if (stats && stats !== 'cargando') {
      setStats(null);
      return;
    }
    setStats('cargando');
    setErrorStats(null);
    try {
      setStats(await api<Estadisticas>(`/api/comentarios/reglas/${regla.id}/zernio`));
    } catch (e) {
      setErrorStats(mensajeError(e, 'No se pudieron leer las estadísticas.'));
      setStats(null);
    }
  };

  const fotos = regla.publicaciones.filter((p) => regla.plataformas.includes(p.platform)).slice(0, 4);

  return (
    <li className={`rounded-[19px] border border-[#E9ECE3] bg-white p-[15px] lg:rounded-[20px] lg:border-black/[0.04] lg:p-6 lg:shadow-[0_1px_2px_rgba(20,28,16,0.04),0_12px_32px_-18px_rgba(20,28,16,0.18)] ${regla.activa ? '' : 'opacity-[0.92]'}`}>
      <div className="flex items-start justify-between gap-3">
        <button type="button" onClick={onEditar} className="min-w-0 text-left">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-[16px] font-semibold tracking-[-0.02em] text-[#141613] lg:text-[17px]">{regla.nombre}</h3>
            <ChipZernio estado={regla.estadoZernio} />
            {!regla.activa ? <span className={`inline-flex h-6 items-center rounded-full px-2.5 text-[12px] font-medium ${TONO.gris}`}>Apagada</span> : null}
          </div>
          <p className="mt-1 text-[12.5px] text-[#7C8176]">
            {regla.creada_por === 'importado_ghl' ? 'Borrador replicado de GHL · ' : ''}
            {regla.disparos ? `${regla.disparos} disparo${regla.disparos === 1 ? '' : 's'}` : 'Sin disparos todavía'}
            {regla.ultimo_disparo_at ? ` · último ${fechaRelativa(regla.ultimo_disparo_at)}` : ''}
          </p>
        </button>
        <Interruptor
          activo={regla.activa}
          deshabilitado={cambiando}
          etiqueta={regla.activa ? `Apagar ${regla.nombre}` : `Encender ${regla.nombre}`}
          onCambiar={(v) => (!v && enZernio ? setConfirmarApagar(true) : alternar(v))}
        />
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-start">
        <div className="min-w-0 space-y-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-0.5 text-[12px] text-[#7C8176]">Cuando comentan</span>
            {regla.palabras_clave.length ? (
              regla.palabras_clave.map((p) => (
                <span key={p} className="inline-flex h-7 items-center rounded-full bg-[#EEF8D6] px-2.5 text-[12.5px] font-semibold text-[#4A6B17]">
                  {p}
                </span>
              ))
            ) : (
              <span className="inline-flex h-7 items-center rounded-full bg-[#FDF1DC] px-2.5 text-[12.5px] font-semibold text-[#8A5300]">cualquier cosa</span>
            )}
            {regla.coincidencia === 'exacta' ? <span className="text-[11.5px] text-[#A3A79C]">(exacta)</span> : null}
          </div>
          <div className="flex flex-wrap items-center gap-2 text-[12.5px] text-[#3D4238]">
            <span className="inline-flex items-center gap-1">
              {regla.plataformas.map((p) => (
                <BaldosaRed key={p} red={p} tam={22} />
              ))}
            </span>
            <span>{resumenAlcance(regla)}</span>
          </div>
          {acciones.length ? (
            <ul className="flex flex-wrap gap-1.5">
              {acciones.map((a) => (
                <li key={a} className="rounded-full bg-[#F0F1EC] px-2.5 py-1 text-[11.5px] font-medium text-[#3D4238]">
                  {a}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-[12px] text-[#C2410C]">Todavía no hace nada: falta el mensaje privado.</p>
          )}
        </div>
        {fotos.length ? (
          <div className="flex gap-1.5">
            {fotos.map((p) =>
              p.imagen ? (
                <Miniatura key={`${p.platform}:${p.platformPostId ?? p.postId}`} src={p.imagen} className="h-14 w-14 rounded-xl ring-1 ring-black/[0.05]" />
              ) : (
                <a
                  key={`${p.platform}:${p.platformPostId ?? p.postId}`}
                  href={p.permalink ?? '#'}
                  target="_blank"
                  rel="noreferrer"
                  title={p.preview ?? 'Ver publicación'}
                  className="grid h-14 w-14 place-items-center rounded-xl bg-[#F6F7F2] text-[#7C8176] ring-1 ring-black/[0.05] hover:bg-[#F0F1EC]"
                >
                  <span className="flex flex-col items-center gap-0.5">
                    <BaldosaRed red={p.platform} tam={20} />
                    <span className="text-[10px] font-medium">Ver</span>
                  </span>
                </a>
              ),
            )}
          </div>
        ) : null}
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-[#E9ECE3] pt-3">
        <button
          type="button"
          onClick={onEditar}
          className="inline-flex h-9 items-center gap-1.5 rounded-full bg-white px-3.5 text-[13px] font-medium text-[#141613] ring-1 ring-inset ring-black/[0.08] transition hover:bg-[#F6F7F2] max-lg:min-h-10"
        >
          <Pencil className="h-3.5 w-3.5" aria-hidden />
          Editar
        </button>
        {regla.estadoZernio !== 'activa' ? (
          <button type="button" onClick={onEditar} className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#C6F36B] px-3.5 text-[13px] font-semibold text-[#141613] hover:brightness-95 max-lg:min-h-10">
            <Zap className="h-3.5 w-3.5" aria-hidden />
            {regla.estadoZernio === 'cambios' ? 'Actualizar en IG/FB' : 'Activar en IG/FB'}
          </button>
        ) : null}
        {regla.zernio_ids.length ? (
          <button type="button" onClick={verStats} aria-expanded={!!stats} className="ml-auto inline-flex h-9 items-center gap-1 rounded-full px-3 text-[13px] font-medium text-[#4A6B17] hover:bg-[#EEF8D6] max-lg:min-h-10">
            Estadísticas
            <ChevronDown className={`h-4 w-4 transition ${stats && stats !== 'cargando' ? 'rotate-180' : ''}`} aria-hidden />
          </button>
        ) : null}
      </div>
      {errorStats ? <div className="mt-3"><ErrorCaja mensaje={errorStats} onReintentar={verStats} /></div> : null}
      {stats === 'cargando' ? <Cargando texto="Leyendo de Zernio…" /> : stats ? <PanelEstadisticas s={stats} /> : null}

      <Hoja
        abierta={confirmarApagar}
        onCerrar={() => setConfirmarApagar(false)}
        titulo="¿Apagar la regla?"
        descripcion="Confirmar que se apaga la regla"
        pie={
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setConfirmarApagar(false)} className={CLASE_BOTON_SECUNDARIO}>
              Cancelar
            </button>
            <button type="button" onClick={() => alternar(false)} disabled={cambiando} className={CLASE_BOTON_PRIMARIO}>
              {cambiando ? 'Apagando…' : 'Sí, apagar'}
            </button>
          </div>
        }
      >
        <p className="text-[14px] leading-relaxed text-[#3D4238]">Se pausa también en Instagram y Facebook: los que comenten «{regla.palabras_clave.join('», «') || 'cualquier cosa'}» dejan de recibir el mensaje.</p>
      </Hoja>
    </li>
  );
}

interface Estadisticas {
  automatizaciones: { automationId: string; platform: string; activa: boolean | null; disparos: number; dmsEnviados: number; dmsFallidos: number; clics: number; leidos: number; error: string | null }[];
  registros: { id: string; platform: string; usuario: string | null; nombre: string | null; comentario: string | null; estado: string; respuestaPublica: string | null; error: string | null; fecha: string }[];
  sinCoincidencia: { total: number; dias: number | null; ejemplos: string[] };
}

const ESTADO_LOG: Record<string, string> = { sent: 'DM enviado', failed: 'Falló', skipped: 'Omitido', gated: 'Esperando confirmación', pending: 'En cola' };

function PanelEstadisticas({ s }: { s: Estadisticas }) {
  const t = s.automatizaciones.reduce(
    (a, x) => ({ disparos: a.disparos + x.disparos, enviados: a.enviados + x.dmsEnviados, fallidos: a.fallidos + x.dmsFallidos, clics: a.clics + x.clics }),
    { disparos: 0, enviados: 0, fallidos: 0, clics: 0 },
  );
  return (
    <div className="mt-3 space-y-3 rounded-2xl bg-[#F6F7F2] p-3.5">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {[
          ['Disparos en Zernio', t.disparos],
          ['DM enviados', t.enviados],
          ['DM fallidos', t.fallidos],
          ['Clics al botón', t.clics],
        ].map(([k, v]) => (
          <div key={k} className="rounded-xl bg-white p-2.5">
            <p className="text-[20px] font-semibold tabular-nums text-[#141613]">{v}</p>
            <p className="text-[11px] text-[#7C8176]">{k}</p>
          </div>
        ))}
      </div>
      {s.automatizaciones.some((a) => a.error) ? <p className="text-[12px] text-red-700">{s.automatizaciones.find((a) => a.error)?.error}</p> : null}
      {s.sinCoincidencia.total ? (
        <p className="text-[12px] text-[#7C8176]">
          {s.sinCoincidencia.total} comentario{s.sinCoincidencia.total === 1 ? '' : 's'} no coincidieron con la palabra{s.sinCoincidencia.dias ? ` (últimos ${s.sinCoincidencia.dias} días)` : ''}
          {s.sinCoincidencia.ejemplos.length ? `: «${s.sinCoincidencia.ejemplos.slice(0, 3).join('», «')}»` : ''}.
        </p>
      ) : null}
      {s.registros.length ? (
        <ul className="divide-y divide-[#E6E7E0] rounded-xl bg-white px-3">
          {s.registros.slice(0, 8).map((l) => (
            <li key={l.id} className="flex items-start gap-2 py-2 text-[12.5px]">
              <BaldosaRed red={l.platform} tam={18} />
              <div className="min-w-0 flex-1">
                <p className="truncate">
                  <span className="font-medium text-[#141613]">{l.usuario ? `@${l.usuario}` : (l.nombre ?? 'Alguien')}</span> <span className="text-[#7C8176]">«{l.comentario ?? ''}»</span>
                </p>
                {l.error ? <p className="truncate text-[11.5px] text-[#C2410C]">{l.error}</p> : null}
              </div>
              <span className="shrink-0 text-[11.5px] text-[#7C8176]">{ESTADO_LOG[l.estado] ?? l.estado}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-[12px] text-[#A3A79C]">Todavía nadie la disparó en Zernio.</p>
      )}
    </div>
  );
}
