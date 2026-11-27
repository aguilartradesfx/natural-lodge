'use client';

import { useState, type ReactNode } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ChevronLeft, ChevronRight, Hand, History, Loader2, Settings2, Users, Eye, Workflow } from 'lucide-react';
import type { DetalleAutomatizacion as Datos, EjecucionVista, InscripcionVista } from '@/lib/automatizaciones/datos';
import { CATEGORIAS } from '@/lib/automatizaciones/catalogo';
import { configSecuencia } from '@/lib/automatizaciones/secuencia-reglas';
import { definicionDe } from '@/lib/automatizaciones/catalogo';
import { ChipEstado, EncabezadoEscritorio, EncabezadoMovil, TARJETA, TARJETA_OSCURA, TITULO_TARJETA, type Tono } from '@/components/panel/disenio';
import { AvisoFlotante, Hoja, CLASE_BOTON_PRIMARIO, CLASE_BOTON_SECUNDARIO, api, fechaHora, fechaRelativa, mensajeError, nombreCompleto, useAviso, type DatosAviso } from '@/components/panel/comun';
import { CajaBloqueos, ChipAutomatizacion, Flujo, Interruptor, textoEstadisticas } from './piezas';
import { EditorConfig } from './EditorConfig';
import { VistaPreviaContacto } from './VistaPreviaContacto';
import { HojaConfirmar } from './ListaAutomatizaciones';

// /automatizaciones/[clave]: el flujo, la configuración, la vista previa con un contacto, el
// historial de ejecuciones y, en la secuencia, quiénes están adentro (con "Detener").

const TONO_EJECUCION: Record<EjecucionVista['estado'], { tono: Tono; label: string }> = {
  ok: { tono: 'lima', label: 'Hecha' },
  omitida: { tono: 'gris', label: 'Omitida' },
  error: { tono: 'rojo', label: 'Error' },
};

const TONO_INSCRIPCION: Record<InscripcionVista['estado'], { tono: Tono; label: string }> = {
  activa: { tono: 'lima', label: 'En curso' },
  completada: { tono: 'cielo', label: 'Completó' },
  detenida: { tono: 'gris', label: 'Detenida' },
  error: { tono: 'rojo', label: 'Error' },
};

function Tarjeta({ titulo, icono, children, accion, className = '' }: { titulo: string; icono: ReactNode; children: ReactNode; accion?: ReactNode; className?: string }) {
  return (
    <section className={`rounded-[19px] border border-[#E9ECE3] bg-white p-[17px] lg:p-6 ${TARJETA} ${className}`}>
      <div className="mb-4 flex items-center gap-2.5">
        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-[10px] bg-[#F0F1EC] text-[#3D4238]">{icono}</span>
        <h2 className={`text-[16px] font-semibold tracking-[-0.02em] text-[#151914] ${TITULO_TARJETA}`}>{titulo}</h2>
        {accion ? <div className="ml-auto">{accion}</div> : null}
      </div>
      {children}
    </section>
  );
}

export function DetalleAutomatizacion({ datos }: { datos: Datos }) {
  const router = useRouter();
  const t = datos.tarjeta;
  const def = definicionDe(t.clave);
  const [activa, setActiva] = useState(t.activa);
  const [ocupada, setOcupada] = useState(false);
  const [confirmar, setConfirmar] = useState(false);
  const [aviso, setAviso] = useState<DatosAviso | null>(null);
  const { crear } = useAviso();
  const [aDetener, setADetener] = useState<InscripcionVista | null>(null);
  const categoria = CATEGORIAS.find((c) => c.id === t.categoria)?.label ?? 'Automatización';
  const pasosSecuencia = t.clave === 'prospeccion_secuencia' ? configSecuencia(datos.config).pasos.length : 0;

  async function cambiar(v: boolean, confirmado = false) {
    if (v && t.envia && !confirmado) {
      setConfirmar(true);
      return;
    }
    setConfirmar(false);
    setOcupada(true);
    setActiva(v);
    try {
      await api(`/api/automatizaciones/${t.clave}`, { method: 'PATCH', body: { activa: v } });
      setAviso(crear(v ? 'Quedó encendida' : 'Quedó apagada'));
      router.refresh();
    } catch (e) {
      setActiva(!v);
      setAviso(crear(mensajeError(e, 'No se pudo cambiar.'), { tono: 'error' }));
    } finally {
      setOcupada(false);
    }
  }

  const interruptor =
    t.gestionadaEn || t.activaSiempre ? null : (
      <div className="flex items-center gap-2.5 rounded-full bg-white py-1 pl-4 pr-1.5 ring-1 ring-inset ring-black/[0.06] max-lg:py-0">
        <span className="text-[13px] font-medium text-[#141613]">{activa ? 'Encendida' : 'Apagada'}</span>
        <Interruptor encendido={activa} onCambiar={(v) => void cambiar(v)} etiqueta={activa ? 'Apagar esta automatización' : 'Encender esta automatización'} ocupado={ocupada} />
      </div>
    );

  const volver = (
    <Link href="/automatizaciones" className="mb-3 inline-flex min-h-10 items-center gap-1 text-[13px] font-medium text-[#4D6E16] lg:mb-4 lg:text-[#7C8176] lg:hover:text-[#141613]">
      <ChevronLeft className="h-4 w-4" aria-hidden /> Automatizaciones
    </Link>
  );

  return (
    <div className="lg:pb-6">
      {volver}
      <EncabezadoEscritorio sobretitulo={categoria} titulo={t.nombre} bajada={t.descripcion ?? undefined} acciones={interruptor} />
      <EncabezadoMovil sobretitulo={categoria} titulo={t.nombre} bajada={t.descripcion ?? undefined} />
      <div className="mb-4 flex flex-wrap items-center gap-2 lg:hidden">
        {interruptor ?? <ChipAutomatizacion t={{ ...t, activa }} />}
      </div>

      {t.gestionadaEn ? (
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-[19px] bg-[#F0F1EC] px-4 py-3.5 text-[13.5px] text-[#3D4238] lg:rounded-[20px] lg:px-5">
          <span>Se enciende, se apaga y se ajusta en {t.gestionadaEn.etiqueta}. Acá queda el registro de lo que hizo.</span>
          <Link href={t.gestionadaEn.ruta} className={CLASE_BOTON_SECUNDARIO}>
            Ir a {t.gestionadaEn.etiqueta} <ChevronRight className="h-4 w-4" aria-hidden />
          </Link>
        </div>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_380px] lg:gap-5">
        <div className="min-w-0 space-y-4 lg:space-y-5">
          <Tarjeta titulo="Cómo funciona" icono={<Workflow className="h-4 w-4" aria-hidden />}>
            <Flujo disparador={t.disparador} pasos={t.flujo} grande />
            <CajaBloqueos bloqueos={t.bloqueos} className="mt-4" />
            <p className="mt-4 border-t border-[#F0F1EC] pt-3 text-[12.5px] text-[#A3A79C]">
              {t.ghlNombre ? `Antes en GHL: ${t.ghlNombre}` : 'Nueva en la plataforma (no existía en GHL).'}
              {t.diaria ? ' · Corre en la revisión diaria de las 9:00 a. m.' : ''}
            </p>
          </Tarjeta>

          {def?.editor ? (
            <Tarjeta titulo="Configuración" icono={<Settings2 className="h-4 w-4" aria-hidden />}>
              <EditorConfig
                key={JSON.stringify(datos.config)}
                clave={t.clave}
                editor={def.editor}
                config={datos.config}
                plantillas={datos.plantillasCorreo}
                etapas={datos.etapas}
                whatsapp={datos.whatsapp}
                onGuardado={(texto) => setAviso(crear(texto))}
              />
            </Tarjeta>
          ) : null}

          {def?.envia && !def.gestionadaEn ? (
            <Tarjeta titulo="Vista previa con un contacto" icono={<Eye className="h-4 w-4" aria-hidden />}>
              <VistaPreviaContacto clave={t.clave} />
            </Tarjeta>
          ) : null}

          {datos.inscripciones ? (
            <Tarjeta
              titulo="Quiénes están en la secuencia"
              icono={<Users className="h-4 w-4" aria-hidden />}
              accion={
                datos.conteoInscripciones ? (
                  <span className="text-[12.5px] text-[#7C8176]">
                    {datos.conteoInscripciones.activa ?? 0} en curso · {datos.conteoInscripciones.detenida ?? 0} detenidas
                  </span>
                ) : null
              }
            >
              {datos.etiquetadosSinEntrar ? (
                <p className="mb-3 rounded-[14px] bg-[#F4F5EF] px-3 py-2.5 text-[12.5px] text-[#3D4238]">
                  {datos.etiquetadosSinEntrar} {datos.etiquetadosSinEntrar === 1 ? 'contacto tiene' : 'contactos tienen'} la etiqueta y {activa ? 'entran en la próxima revisión diaria' : 'entrarían al encenderla'}.
                </p>
              ) : null}
              {!datos.inscripciones.length ? (
                <p className="py-4 text-center text-[13px] text-[#7C8176]">
                  Nadie todavía. Entran los contactos con la etiqueta «{String(datos.config.etiqueta ?? 'secuencia-prospeccion')}» cuando la secuencia está encendida.
                </p>
              ) : (
                <ul className="divide-y divide-[#F0F1EC]">
                  {datos.inscripciones.map((i) => {
                    const e = TONO_INSCRIPCION[i.estado];
                    return (
                      <li key={i.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-3">
                        <div className="min-w-0 flex-1">
                          {i.contacto ? (
                            <Link href={`/contactos/${i.contacto.id}`} className="block truncate text-[13.5px] font-medium text-[#141613] hover:underline">
                              {nombreCompleto(i.contacto)}
                            </Link>
                          ) : (
                            <span className="text-[13.5px] text-[#7C8176]">Contacto borrado</span>
                          )}
                          <p className="truncate text-[12px] text-[#7C8176]">
                            {i.estado === 'activa'
                              ? `${i.paso >= pasosSecuencia ? 'Terminó los correos' : `Va por el correo ${i.paso + 1} de ${pasosSecuencia}`}${i.proximo_at ? ` · ${i.paso >= pasosSecuencia ? 'cierra' : 'sale'} ${fechaRelativa(i.proximo_at)}` : ''}`
                              : `Entró ${fechaRelativa(i.created_at)}`}
                            {i.motivo ? ` · ${i.motivo}` : ''}
                          </p>
                        </div>
                        <ChipEstado tono={e.tono}>{e.label}</ChipEstado>
                        {i.estado === 'activa' ? (
                          <button type="button" onClick={() => setADetener(i)} className="inline-flex h-9 items-center gap-1.5 rounded-full bg-white px-3 text-[12.5px] font-medium text-[#C2410C] ring-1 ring-inset ring-[#C2410C]/25 hover:bg-[#FDF3EE] max-lg:min-h-11">
                            <Hand className="h-3.5 w-3.5" aria-hidden /> Detener
                          </button>
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
              )}
            </Tarjeta>
          ) : null}
        </div>

        <div className="min-w-0 space-y-4 lg:space-y-5">
          <section className={`rounded-[20px] bg-[#123C2D] p-[18px] text-white lg:p-6 ${TARJETA_OSCURA}`}>
            <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-white/60 lg:text-[11px]">Últimos 30 días</p>
            <div className="mt-3 grid grid-cols-3 gap-3">
              {[
                { n: datos.conteos30.ok, label: 'Hechas' },
                { n: datos.conteos30.omitida, label: 'Omitidas' },
                { n: datos.conteos30.error, label: 'Errores' },
              ].map((x) => (
                <div key={x.label}>
                  <p className="text-[28px] font-semibold leading-none tracking-[-0.03em] text-white tabular-nums lg:text-[30px]">{x.n}</p>
                  <p className="mt-1.5 text-[12px] text-white/60">{x.label}</p>
                </div>
              ))}
            </div>
            <p className="mt-4 border-t border-white/10 pt-3 text-[12.5px] text-white/70">{textoEstadisticas(t.ejecuciones, t.ultimaEjecucionAt, fechaRelativa)} en total.</p>
          </section>

          <Tarjeta titulo="Historial" icono={<History className="h-4 w-4" aria-hidden />}>
            {!datos.ejecuciones.length ? (
              <p className="py-4 text-center text-[13px] text-[#7C8176]">{activa || t.activaSiempre || t.gestionadaEn ? 'Todavía no ha corrido.' : 'Está apagada: no ha corrido.'}</p>
            ) : (
              <ul className="-my-1 divide-y divide-[#F0F1EC]">
                {datos.ejecuciones.map((e) => {
                  const est = TONO_EJECUCION[e.estado];
                  return (
                    <li key={e.id} className="py-2.5">
                      <div className="flex items-center gap-2">
                        <ChipEstado tono={est.tono} className="!h-5 !px-2 !text-[11px]">
                          {est.label}
                        </ChipEstado>
                        <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-[#141613]">
                          {e.contacto ? (
                            <Link href={`/contactos/${e.contacto.id}`} className="hover:underline">
                              {nombreCompleto(e.contacto)}
                            </Link>
                          ) : (
                            'Sin contacto'
                          )}
                        </span>
                        <time className="shrink-0 text-[11.5px] text-[#A3A79C]" dateTime={e.created_at} title={fechaHora(e.created_at)}>
                          {fechaRelativa(e.created_at)}
                        </time>
                      </div>
                      {e.detalle ? <p className="mt-1 line-clamp-2 text-[12px] leading-snug text-[#7C8176]">{e.detalle}</p> : null}
                    </li>
                  );
                })}
              </ul>
            )}
          </Tarjeta>
        </div>
      </div>

      <HojaConfirmar t={confirmar ? { ...t, activa } : null} onCerrar={() => setConfirmar(false)} onConfirmar={() => void cambiar(true, true)} />
      <HojaDetener inscripcion={aDetener} clave={t.clave} onCerrar={() => setADetener(null)} onHecho={() => {
        setADetener(null);
        setAviso(crear('Salió de la secuencia'));
        router.refresh();
      }} />
      <AvisoFlotante aviso={aviso} onCerrar={() => setAviso(null)} />
    </div>
  );
}

function HojaDetener({ inscripcion, clave, onCerrar, onHecho }: { inscripcion: InscripcionVista | null; clave: string; onCerrar: () => void; onHecho: () => void }) {
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function detener() {
    if (!inscripcion) return;
    setOcupado(true);
    setError(null);
    try {
      await api(`/api/automatizaciones/${clave}/inscripciones/${inscripcion.id}`, { method: 'PATCH', body: { accion: 'detener' } });
      onHecho();
    } catch (e) {
      setError(mensajeError(e, 'No se pudo detener.'));
    } finally {
      setOcupado(false);
    }
  }
  return (
    <Hoja
      abierta={!!inscripcion}
      onCerrar={() => !ocupado && onCerrar()}
      titulo="¿Sacarlo de la secuencia?"
      descripcion="No recibe más correos de la secuencia y no vuelve a entrar solo."
      mostrarDescripcion
      pie={
        <div className="space-y-2">
          {error ? <p className="text-[12.5px] font-medium text-[#C2410C]">{error}</p> : null}
          <div className="flex gap-2">
            <button type="button" onClick={onCerrar} disabled={ocupado} className={`${CLASE_BOTON_SECUNDARIO} flex-1`}>
              Cancelar
            </button>
            <button type="button" onClick={() => void detener()} disabled={ocupado} className={`${CLASE_BOTON_PRIMARIO} flex-1 !bg-[#C2410C] hover:!bg-[#A8380A]`}>
              {ocupado ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Hand className="h-4 w-4" aria-hidden />}
              Detener
            </button>
          </div>
        </div>
      }
    >
      {inscripcion?.contacto ? <p className="text-[14px] text-[#3D4238]">{nombreCompleto(inscripcion.contacto)} sale de la secuencia de prospección.</p> : null}
    </Hoja>
  );
}
