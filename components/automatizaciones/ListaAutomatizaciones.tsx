'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowRight, CalendarClock, ChevronRight, FileText, Mail, MessageCircle, Star } from 'lucide-react';
import type { TarjetaAutomatizacion } from '@/lib/automatizaciones/datos';
import type { EstadoConexiones } from '@/lib/automatizaciones/conexiones';
import type { AjustesRevisionDiaria } from '@/lib/ajustes';
import { CATEGORIAS } from '@/lib/automatizaciones/catalogo';
import {
  BOTON_CLARO,
  ETIQUETA,
  EncabezadoEscritorio,
  EncabezadoMovil,
  M_DESTACADA,
  M_ETIQUETA,
  M_LISTA,
  TARJETA,
  TARJETA_OSCURA,
  TITULO_TARJETA,
} from '@/components/panel/disenio';
import { AvisoFlotante, CLASE_BOTON_PRIMARIO, CLASE_BOTON_SECUNDARIO, Hoja, api, fechaRelativa, mensajeError, useAviso, type DatosAviso } from '@/components/panel/comun';
import { CajaBloqueos, ChipAutomatizacion, Flujo, ICONO_CATEGORIA, Interruptor, textoEstadisticas } from './piezas';

// /automatizaciones: todas las automatizaciones agrupadas por categoría, con su flujo
// (disparador → acciones), el interruptor, lo que falta conectar y cuántas veces corrió.
// Encender una que envía mensajes pide confirmación.

interface Props {
  automatizaciones: TarjetaAutomatizacion[];
  conexiones: EstadoConexiones;
  revision: AjustesRevisionDiaria;
}

const ORDEN_CATEGORIAS = ['reservas', 'prospeccion', 'equipo', 'bot', 'redes', 'general'];

function resumenRevision(r: AjustesRevisionDiaria): string {
  if (!r.ultima_at) return 'La revisión diaria todavía no ha corrido con la plataforma nueva.';
  const s = r.resumen ?? {};
  const partes = [
    s.reservas_cambiadas ? `${s.reservas_cambiadas} ${s.reservas_cambiadas === 1 ? 'reserva cambió' : 'reservas cambiaron'} de etapa` : null,
    s.mensajes_reservas ? `${s.mensajes_reservas} mensajes a huéspedes` : null,
    s.secuencia_enviados ? `${s.secuencia_enviados} correos de prospección` : null,
    s.secuencia_respuestas ? `${s.secuencia_respuestas} respuestas` : null,
    s.sin_respuesta ? `${s.sin_respuesta} conversaciones sin respuesta` : null,
  ].filter(Boolean);
  return `Última revisión ${fechaRelativa(r.ultima_at)}${partes.length ? `: ${partes.join(' · ')}` : ': sin cambios'}.`;
}

export function ListaAutomatizaciones({ automatizaciones, conexiones, revision }: Props) {
  const router = useRouter();
  const [estado, setEstado] = useState<Record<string, boolean>>({});
  const [ocupada, setOcupada] = useState<string | null>(null);
  const [confirmar, setConfirmar] = useState<TarjetaAutomatizacion | null>(null);
  const [aviso, setAviso] = useState<DatosAviso | null>(null);
  const { crear } = useAviso();

  const activaDe = (t: TarjetaAutomatizacion) => estado[t.clave] ?? t.activa;
  const lista = automatizaciones.map((t) => ({ ...t, activa: activaDe(t) }));
  const encendidas = lista.filter((t) => t.activa && !t.gestionadaEn).length;
  const propias = lista.filter((t) => !t.gestionadaEn && !t.activaSiempre).length;

  const grupos = useMemo(
    () =>
      ORDEN_CATEGORIAS.map((id) => ({ cat: CATEGORIAS.find((c) => c.id === id)!, items: lista.filter((t) => t.categoria === id) })).filter((g) => g.items.length),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [automatizaciones, estado],
  );

  async function cambiar(t: TarjetaAutomatizacion, activa: boolean) {
    if (activa && t.envia && !confirmar) {
      setConfirmar(t);
      return;
    }
    setConfirmar(null);
    setOcupada(t.clave);
    setEstado((e) => ({ ...e, [t.clave]: activa }));
    try {
      await api(`/api/automatizaciones/${t.clave}`, { method: 'PATCH', body: { activa } });
      setAviso(crear(activa ? `«${t.nombre}» quedó encendida` : `«${t.nombre}» quedó apagada`));
      router.refresh();
    } catch (e) {
      setEstado((x) => ({ ...x, [t.clave]: !activa }));
      setAviso(crear(mensajeError(e, 'No se pudo cambiar.'), { tono: 'error' }));
    } finally {
      setOcupada(null);
    }
  }

  const conexionesLista = [
    { id: 'correo', label: 'Correo', icono: Mail, ...conexiones.correo },
    { id: 'whatsapp', label: 'WhatsApp', icono: MessageCircle, ...conexiones.whatsapp },
    { id: 'google', label: 'Google Business', icono: Star, ...conexiones.google },
  ];
  const bajada = `${encendidas} ${encendidas === 1 ? 'encendida' : 'encendidas'} de ${propias} · nada envía mientras esté apagado`;

  return (
    <div className="lg:pb-6">
      <EncabezadoEscritorio
        sobretitulo="Automatización"
        titulo="Automatizaciones"
        bajada={bajada}
        acciones={
          <Link href="/plantillas" className={BOTON_CLARO}>
            <FileText className="h-4 w-4" aria-hidden />
            Plantillas
          </Link>
        }
      />
      <EncabezadoMovil sobretitulo="Automatización" titulo="Automatizaciones" bajada={bajada} />

      {/* Tarjeta destacada: qué está conectado y la revisión diaria. */}
      <section aria-label="Conexiones" className={`mb-6 hidden lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)] lg:items-center lg:gap-8 lg:p-6 ${TARJETA_OSCURA}`}>
        <div className="min-w-0">
          <p className="text-[17px] font-semibold tracking-[-0.01em] text-white">Lo que pasa solo, sin GHL.</p>
          <p className="mt-1.5 text-[14px] leading-relaxed text-white/65">
            Cada automatización corre cuando pasa algo (una reserva de Orbe, un mensaje) o en la revisión diaria de las 9:00 a. m. Todas empezaron apagadas.
          </p>
          <p className="mt-3 flex items-start gap-2 text-[13px] leading-snug text-white/80">
            <CalendarClock className="mt-0.5 h-4 w-4 shrink-0 text-[#C6F36B]" aria-hidden />
            {resumenRevision(revision)}
          </p>
        </div>
        <ul className="grid grid-cols-3 gap-3">
          {conexionesLista.map((c) => (
            <li key={c.id} className="rounded-2xl bg-white/[0.06] p-4 ring-1 ring-inset ring-white/[0.06]">
              <span className={`grid h-8 w-8 place-items-center rounded-full ${c.conectado ? 'bg-[#C6F36B] text-[#141613]' : 'bg-white/10 text-white/70'}`}>
                <c.icono className="h-4 w-4" aria-hidden />
              </span>
              <p className="mt-3 text-[14px] font-semibold text-white">{c.label}</p>
              <p className={`mt-0.5 truncate text-[12.5px] ${c.conectado ? 'text-[#C6F36B]' : 'text-white/55'}`}>{c.conectado ? c.detalle : 'Sin conectar'}</p>
            </li>
          ))}
        </ul>
      </section>

      {/* Teléfono: la misma tarjeta, compacta. */}
      <section aria-label="Conexiones" className={`mb-5 lg:hidden ${M_DESTACADA}`}>
        <p className="text-[15px] font-semibold">Conexiones</p>
        <ul className="mt-3 space-y-2">
          {conexionesLista.map((c) => (
            <li key={c.id} className="flex items-center gap-2.5 text-[13px]">
              <span className={`h-2 w-2 shrink-0 rounded-full ${c.conectado ? 'bg-[#C2F567]' : 'bg-white/30'}`} aria-hidden />
              <span className="font-medium">{c.label}</span>
              <span className="ml-auto truncate text-white/60">{c.conectado ? c.detalle : 'Sin conectar'}</span>
            </li>
          ))}
        </ul>
        <p className="mt-3 border-t border-white/10 pt-3 text-[12px] leading-snug text-white/65">{resumenRevision(revision)}</p>
        <Link href="/conexiones" className="mt-3 inline-flex min-h-10 items-center gap-1 text-[12.5px] font-semibold text-[#C2F567]">
          Ir a Conexiones <ArrowRight className="h-3.5 w-3.5" aria-hidden />
        </Link>
      </section>

      <div className="space-y-8 lg:space-y-10">
        {grupos.map(({ cat, items }) => {
          const Icono = ICONO_CATEGORIA[cat.id] ?? ICONO_CATEGORIA.general;
          return (
            <section key={cat.id} aria-labelledby={`cat-${cat.id}`}>
              <div className="mb-3 flex items-end justify-between gap-3 lg:mb-4">
                <div className="min-w-0">
                  <h2 id={`cat-${cat.id}`} className={`${M_ETIQUETA} ${ETIQUETA}`}>
                    {cat.label}
                  </h2>
                  <p className="mt-0.5 hidden text-[13px] text-[#7C8176] lg:block">{cat.descripcion}</p>
                </div>
              </div>

              {/* Escritorio: tarjetas con el flujo. */}
              <ul className="hidden gap-5 lg:grid lg:grid-cols-2 2xl:grid-cols-3">
                {items.map((t) => (
                  <li key={t.clave} className={`flex flex-col border p-5 ${TARJETA}`}>
                    <div className="flex items-start gap-3">
                      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-[13px] bg-[#F0F1EC] text-[#3D4238]">
                        <Icono className="h-[18px] w-[18px]" aria-hidden />
                      </span>
                      <div className="min-w-0 flex-1">
                        <h3 className={`${TITULO_TARJETA} leading-snug`}>
                          <Link href={`/automatizaciones/${t.clave}`} className="hover:underline">
                            {t.nombre}
                          </Link>
                        </h3>
                        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                          <ChipAutomatizacion t={t} />
                          {t.diaria ? <span className="text-[12px] text-[#A3A79C]">Revisión diaria</span> : null}
                        </div>
                      </div>
                      {t.gestionadaEn || t.activaSiempre ? null : (
                        <Interruptor encendido={t.activa} onCambiar={(v) => void cambiar(t, v)} etiqueta={`${t.activa ? 'Apagar' : 'Encender'} «${t.nombre}»`} ocupado={ocupada === t.clave} />
                      )}
                    </div>
                    {t.descripcion ? <p className="mt-3 line-clamp-2 text-[13px] leading-relaxed text-[#7C8176]">{t.descripcion}</p> : null}
                    <div className="mt-4 rounded-[16px] bg-[#F7F8F3] p-3.5">
                      <Flujo disparador={t.disparador} pasos={t.flujo} />
                    </div>
                    <CajaBloqueos bloqueos={t.bloqueos} className="mt-3" />
                    <div className="mt-auto flex items-end justify-between gap-3 border-t border-[#F0F1EC] pt-3.5 [&:not(:first-child)]:mt-4">
                      <div className="min-w-0 text-[12px] leading-relaxed text-[#7C8176]">
                        <p>{textoEstadisticas(t.ejecuciones, t.ultimaEjecucionAt, fechaRelativa)}</p>
                        {t.ghlNombre ? <p className="truncate text-[#A3A79C]">Antes en GHL: {t.ghlNombre}</p> : <p className="text-[#A3A79C]">Nueva en la plataforma</p>}
                      </div>
                      {t.gestionadaEn ? (
                        <Link href={t.gestionadaEn.ruta} className="inline-flex h-8 shrink-0 items-center gap-1 rounded-full bg-white px-3 text-[12.5px] font-medium text-[#141613] ring-1 ring-inset ring-black/[0.08] hover:bg-[#F6F7F2]">
                          Ir a {t.gestionadaEn.etiqueta} <ChevronRight className="h-3.5 w-3.5" aria-hidden />
                        </Link>
                      ) : (
                        <Link href={`/automatizaciones/${t.clave}`} className="inline-flex h-8 shrink-0 items-center gap-1 rounded-full bg-white px-3 text-[12.5px] font-medium text-[#141613] ring-1 ring-inset ring-black/[0.08] hover:bg-[#F6F7F2]">
                          {t.editable ? 'Configurar' : 'Ver detalle'} <ChevronRight className="h-3.5 w-3.5" aria-hidden />
                        </Link>
                      )}
                    </div>
                  </li>
                ))}
              </ul>

              {/* Teléfono: filas con el interruptor a la derecha. */}
              <ul className={`lg:hidden ${M_LISTA}`}>
                {items.map((t) => (
                  <li key={t.clave} className="flex items-center gap-2 py-3">
                    <Link href={t.gestionadaEn ? t.gestionadaEn.ruta : `/automatizaciones/${t.clave}`} className="min-w-0 flex-1 rounded-lg py-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#151914]/30">
                      <span className="block text-[14px] font-semibold leading-snug tracking-[-0.01em] text-[#151914]">{t.nombre}</span>
                      <span className="mt-0.5 block truncate text-[11.5px] text-[#6F7568]">
                        {t.flujo[0]
                          ? `${t.flujo[0].texto}${t.flujo[0].detalle ? `${t.flujo[0].detalle.startsWith('«') ? ' ' : ' · '}${t.flujo[0].detalle}` : ''}`
                          : t.disparador}
                      </span>
                      {t.bloqueos.length ? <span className="mt-1 inline-block rounded-md bg-[#FDF1DC] px-1.5 py-0.5 text-[10.5px] font-medium text-[#8A5300]">{t.bloqueos[0].texto}</span> : null}
                      {t.gestionadaEn ? <span className="mt-1 inline-block rounded-md bg-[#F0F1EC] px-1.5 py-0.5 text-[10.5px] font-medium text-[#6F7568]">Se ajusta en {t.gestionadaEn.etiqueta}</span> : null}
                      {t.activaSiempre ? <span className="mt-1 inline-block rounded-md bg-[#E7F0F6] px-1.5 py-0.5 text-[10.5px] font-medium text-[#2F5D7C]">Siempre encendida</span> : null}
                    </Link>
                    {t.gestionadaEn || t.activaSiempre ? (
                      <ChevronRight className="h-4 w-4 shrink-0 text-[#9DA295]" aria-hidden />
                    ) : (
                      <Interruptor encendido={t.activa} onCambiar={(v) => void cambiar(t, v)} etiqueta={`${t.activa ? 'Apagar' : 'Encender'} «${t.nombre}»`} ocupado={ocupada === t.clave} />
                    )}
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>

      <HojaConfirmar t={confirmar} onCerrar={() => setConfirmar(null)} onConfirmar={(t) => void cambiar(t, true)} />
      <AvisoFlotante aviso={aviso} onCerrar={() => setAviso(null)} />
    </div>
  );
}

/** Confirmación al encender una automatización que manda mensajes a personas de afuera. */
export function HojaConfirmar({ t, onCerrar, onConfirmar }: { t: TarjetaAutomatizacion | null; onCerrar: () => void; onConfirmar: (t: TarjetaAutomatizacion) => void }) {
  return (
    <Hoja
      abierta={!!t}
      onCerrar={onCerrar}
      titulo="¿Encender esta automatización?"
      descripcion="Al encenderla empieza a enviar mensajes reales."
      mostrarDescripcion
      pie={
        <div className="flex gap-2">
          <button type="button" onClick={onCerrar} className={`${CLASE_BOTON_SECUNDARIO} flex-1`}>
            Cancelar
          </button>
          <button type="button" onClick={() => t && onConfirmar(t)} className={`${CLASE_BOTON_PRIMARIO} flex-1`}>
            Sí, encender
          </button>
        </div>
      }
    >
      {t ? (
        <div className="space-y-3 text-[14px] leading-relaxed text-[#3D4238]">
          <p>
            <span className="font-semibold text-[#141613]">«{t.nombre}»</span> va a enviar mensajes de verdad a huéspedes o agencias
            {t.diaria ? ' desde la próxima revisión diaria (9:00 a. m.)' : ' la próxima vez que pase lo que la dispara'}.
          </p>
          {t.bloqueos.length ? (
            <CajaBloqueos bloqueos={t.bloqueos} />
          ) : (
            <p className="rounded-[14px] bg-[#F4F5EF] px-3 py-2.5 text-[13px]">Antes de encenderla, revisá la vista previa con un contacto en su detalle.</p>
          )}
        </div>
      ) : null}
    </Hoja>
  );
}
