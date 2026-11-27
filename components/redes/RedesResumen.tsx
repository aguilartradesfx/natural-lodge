'use client';

import Link from 'next/link';
import { CalendarClock, ChevronRight, Eye, Heart, MessageCircle, MousePointerClick, PenSquare, Users } from 'lucide-react';
import { fechaHora, fechaRelativa } from '@/components/panel/comun';
import { BOTON_CLARO, BOTON_OSCURO, EncabezadoEscritorio, EncabezadoMovil, M_BOTON_ICONO, M_ENLACE, M_PANEL, TARJETA, TITULO_TARJETA } from '@/components/panel/disenio';
import type { DatosRedes } from '@/lib/redes/analiticas';
import { mejoresPosts, sumar, ultimosPosts, variacion } from '@/lib/redes/metricas';
import type { CuentaRed } from '@/lib/redes/tipos';
import {
  BaldosaRed,
  ChipCuenta,
  cifra,
  compacto,
  EnlaceSeccion,
  EstadoDatos,
  etiquetaPeriodo,
  Indicador,
  numero,
  PeriodosEscritorio,
  PeriodosMovil,
  RED_INFO,
  Seccion,
  TarjetaPost,
  TituloMovil,
  usuarioCuenta,
  type RedPanel,
} from './comun';
import { GraficoBarras, GraficoLineas } from './graficos';

// Redes → Resumen (port de EcoViva RedesResumen): seguidores, alcance, visualizaciones,
// interacciones y visitas de Instagram + Facebook (analíticas de Zernio), mensajes de
// WhatsApp / Instagram / Messenger (CRM), el alcance por día, una tarjeta por red, las
// mejores publicaciones y lo programado.

export function resumenEstado(d: DatosRedes) {
  const estados = [d.estadoInstagram, d.estadoFacebook, d.estadoPosts].filter(Boolean) as NonNullable<DatosRedes['estadoInstagram']>[];
  const fechas = estados.map((e) => e.actualizadoAt).filter(Boolean) as string[];
  return {
    actualizadoAt: fechas.length ? fechas.sort()[0] : null,
    errores: [...estados.map((e) => e.error), d.estadoCuentas.error].filter(Boolean) as string[],
  };
}

export function serieAlcance(d: DatosRedes) {
  const ig = d.instagram?.series.reach ?? [];
  const fb = d.facebook?.series.page_total_media_view_unique ?? [];
  const fechas = (ig.length >= fb.length ? ig : fb).map((p) => p.fecha);
  const mapa = (s: { fecha: string; valor: number }[]) => new Map(s.map((p) => [p.fecha, p.valor]));
  const mi = mapa(ig);
  const mf = mapa(fb);
  const series = [];
  if (d.instagram) series.push({ nombre: 'Instagram', color: RED_INFO.instagram.color, puntos: fechas.map((f) => ({ fecha: f, valor: mi.get(f) ?? 0 })) });
  if (d.facebook) series.push({ nombre: 'Facebook', color: RED_INFO.facebook.color, puntos: fechas.map((f) => ({ fecha: f, valor: mf.get(f) ?? 0 })) });
  return series;
}

export default function RedesResumen({ d }: { d: DatosRedes }) {
  const ig = d.instagram;
  const fb = d.facebook;
  const cuentaIg = d.cuentas.find((c) => c.plataforma === 'instagram') ?? null;
  const cuentaFb = d.cuentas.find((c) => c.plataforma === 'facebook') ?? null;
  const cuentaGbp = d.cuentas.find((c) => c.plataforma === 'googlebusiness') ?? null;
  const lineasWa = d.cuentas.filter((c) => c.plataforma === 'whatsapp');
  const c = d.actividad.canales;
  const msg = (k: string) => c[k] ?? { recibidos: 0, enviados: 0, personas: 0, bot: 0 };

  const seguidores = sumar(cuentaIg?.seguidores, cuentaFb?.seguidores ?? fb?.actual.page_follows);
  const alcance = sumar(ig?.actual.reach, fb?.actual.page_total_media_view_unique);
  const alcanceAnt = sumar(ig?.anterior.reach, fb?.anterior.page_total_media_view_unique);
  const vistas = sumar(ig?.actual.views, fb?.actual.page_media_view);
  const vistasAnt = sumar(ig?.anterior.views, fb?.anterior.page_media_view);
  const interacciones = sumar(ig?.actual.total_interactions, fb?.actual.page_post_engagements);
  const interaccionesAnt = sumar(ig?.anterior.total_interactions, fb?.anterior.page_post_engagements);
  const visitas = sumar(ig?.actual.profile_views, fb?.actual.page_views_total);
  const visitasAnt = sumar(ig?.anterior.profile_views, fb?.anterior.page_views_total);
  const recibidos = msg('whatsapp').recibidos + msg('instagram').recibidos + msg('messenger').recibidos;
  const personas = msg('whatsapp').personas + msg('instagram').personas + msg('messenger').personas;
  const esperan = Object.values(d.actividad.esperan).reduce((a, b) => a + Number(b), 0);
  const estado = resumenEstado(d);
  const mejores = mejoresPosts(d.posts, 6);
  const desglose = (a: number | null | undefined, b: number | null | undefined) =>
    [a !== null && a !== undefined ? `IG ${compacto(a)}` : null, b !== null && b !== undefined ? `FB ${compacto(b)}` : null].filter(Boolean).join(' · ') || undefined;

  const bajada = [
    seguidores !== null ? `${numero.format(seguidores)} seguidores` : null,
    alcance !== null ? `${numero.format(alcance)} personas alcanzadas` : null,
    `${numero.format(recibidos)} ${recibidos === 1 ? 'mensaje recibido' : 'mensajes recibidos'}`,
  ]
    .filter(Boolean)
    .join(' · ');
  const proxima = d.publicaciones.proxima;

  return (
    <>
      <EncabezadoMovil
        titulo="Redes"
        bajada={`${etiquetaPeriodo(d.dias)} · Instagram, Facebook y WhatsApp`}
        accion={
          <Link href="/publicaciones?nueva=1" className={M_BOTON_ICONO} aria-label="Nueva publicación">
            <PenSquare className="h-[19px] w-[19px]" strokeWidth={1.7} aria-hidden />
          </Link>
        }
        className="!mb-4"
      />
      <EncabezadoEscritorio
        sobretitulo={`Instagram · Facebook · WhatsApp — ${etiquetaPeriodo(d.dias)}`}
        titulo="Redes"
        bajada={`${bajada}.`}
        acciones={
          <>
            <PeriodosEscritorio dias={d.dias} ruta="/redes" />
            <Link href="/publicaciones?nueva=1" className={BOTON_OSCURO}>
              <PenSquare className="h-4 w-4" aria-hidden />
              Nueva publicación
            </Link>
          </>
        }
      />

      <div className="space-y-3 lg:space-y-5">
        <PeriodosMovil dias={d.dias} ruta="/redes" />
        <EstadoDatos actualizadoAt={estado.actualizadoAt} errores={estado.errores} dias={d.dias} />

        <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-3 lg:gap-4 xl:gap-5">
          <Indicador etiqueta="Seguidores" valor={seguidores} detalle={desglose(cuentaIg?.seguidores, cuentaFb?.seguidores)} icono={Users} />
          <Indicador etiqueta="Personas alcanzadas" valor={alcance} delta={variacion(alcance, alcanceAnt)} detalle={desglose(ig?.actual.reach, fb?.actual.page_total_media_view_unique)} icono={Eye} />
          <Indicador etiqueta="Visualizaciones" valor={vistas} delta={variacion(vistas, vistasAnt)} detalle={desglose(ig?.actual.views, fb?.actual.page_media_view)} icono={Eye} />
          <Indicador etiqueta="Interacciones" valor={interacciones} delta={variacion(interacciones, interaccionesAnt)} detalle={desglose(ig?.actual.total_interactions, fb?.actual.page_post_engagements)} icono={Heart} />
          <Indicador etiqueta="Visitas al perfil" valor={visitas} delta={variacion(visitas, visitasAnt)} detalle={desglose(ig?.actual.profile_views, fb?.actual.page_views_total)} icono={MousePointerClick} />
          <Indicador
            etiqueta="Mensajes recibidos"
            valor={recibidos}
            detalle={`${numero.format(personas)} personas · ${esperan ? `${numero.format(esperan)} esperan` : 'nadie espera'}`}
            alerta={esperan > 0}
            icono={MessageCircle}
          />
        </div>

        <div className="grid grid-cols-[minmax(0,1fr)] gap-3 lg:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)] lg:gap-5">
          <GraficoLineas
            titulo="Personas alcanzadas por día"
            series={serieAlcance(d)}
            resumen="Instagram: cuentas alcanzadas · Facebook: personas que vieron la página o sus publicaciones."
          />
          <TarjetaPublicaciones d={d} proxima={proxima} />
        </div>

        {/* Una tarjeta por red (escritorio). */}
        <div className="hidden gap-4 lg:grid lg:grid-cols-2 xl:gap-5 2xl:grid-cols-4">
          <TarjetaRed red="instagram" cuenta={cuentaIg} filas={[
            ['Alcance', ig?.actual.reach ?? null],
            ['Interacciones', ig?.actual.total_interactions ?? null],
            ['Mensajes', msg('instagram').recibidos],
          ]} nota={`${numero.format(msg('instagram').personas)} ${msg('instagram').personas === 1 ? 'persona escribió' : 'personas escribieron'} por DM`} />
          <TarjetaRed red="facebook" cuenta={cuentaFb} filas={[
            ['Alcance', fb?.actual.page_total_media_view_unique ?? null],
            ['Interacciones', fb?.actual.page_post_engagements ?? null],
            ['Messenger', msg('messenger').recibidos],
          ]} nota={`${numero.format(msg('messenger').personas)} ${msg('messenger').personas === 1 ? 'persona escribió' : 'personas escribieron'} por Messenger`} />
          <TarjetaWhatsApp lineas={lineasWa} recibidos={msg('whatsapp').recibidos} personas={msg('whatsapp').personas} esperan={Number(d.actividad.esperan.whatsapp ?? 0)} bot={msg('whatsapp').bot} />
          <TarjetaGoogle cuenta={cuentaGbp} />
        </div>

        {/* Teléfono: "Canales", una tarjeta por red. */}
        <section aria-labelledby="redes-canales" className="!mt-6 lg:hidden">
          <TituloMovil
            accion={
              <Link href="/bandeja" className={M_ENLACE}>
                Bandeja <ChevronRight className="h-[15px] w-[15px]" aria-hidden />
              </Link>
            }
          >
            <span id="redes-canales">Canales</span>
          </TituloMovil>
          <div className="grid grid-cols-[minmax(0,1fr)] gap-2.5">
            <CanalMovil red="instagram" cuenta={cuentaIg} principal={ig?.actual.reach ?? null} principalEtiqueta="Alcance" linea={`${numero.format(msg('instagram').recibidos)} mensajes · ${cifra(ig?.actual.total_interactions ?? null)} interacciones`} />
            <CanalMovil red="facebook" cuenta={cuentaFb} principal={fb?.actual.page_total_media_view_unique ?? null} principalEtiqueta="Alcance" linea={`${numero.format(msg('messenger').recibidos)} por Messenger · ${cifra(fb?.actual.page_post_engagements ?? null)} interacciones`} />
            <CanalMovil
              red="whatsapp"
              cuenta={lineasWa[0] ?? null}
              principal={msg('whatsapp').recibidos}
              principalEtiqueta="Mensajes"
              linea={`${numero.format(msg('whatsapp').personas)} personas · ${lineasWa.length ? `${lineasWa.length} de 2 líneas` : 'las líneas se conectan en Conexiones'}`}
            />
          </div>
        </section>

        <div className="grid grid-cols-[minmax(0,1fr)] gap-3 lg:grid-cols-2 lg:gap-5">
          <Seccion titulo="Mejores publicaciones" accion={<EnlaceSeccion href="/redes/instagram">Instagram</EnlaceSeccion>} cuerpo="p-2 lg:p-4">
            {mejores.length ? (
              <div className="grid grid-cols-2 gap-1 sm:grid-cols-3">
                {mejores.map((p, i) => (
                  <TarjetaPost key={p.id} post={p} destacada={i === 0 && p.metricas.interaccion > 0} />
                ))}
              </div>
            ) : (
              <p className="px-3 py-10 text-center text-[13px] text-[#7C8176]">{d.estadoPosts?.error ? 'No se pudieron leer las publicaciones de Zernio.' : 'No hay publicaciones en este periodo.'}</p>
            )}
          </Seccion>
          <GraficoBarras titulo="Mensajes recibidos por día" serie={d.actividad.serie} redes={['whatsapp', 'instagram', 'facebook'] as RedPanel[]} />
        </div>
      </div>
    </>
  );
}

function TarjetaPublicaciones({ d, proxima }: { d: DatosRedes; proxima: DatosRedes['publicaciones']['proxima'] }) {
  const recientes = ultimosPosts(d.posts.filter((p) => p.formato !== 'STORY'), 3);
  return (
    <section className="flex flex-col rounded-[20px] bg-[#123C2D] p-[18px] text-white lg:rounded-[20px] lg:bg-[#123A2A] lg:p-6">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-white/60 lg:text-[11px]">Publicaciones</p>
          <p className="mt-2 text-[34px] font-semibold leading-none tracking-[-0.03em] tabular-nums lg:text-[44px]">{numero.format(d.publicaciones.programadas)}</p>
          <p className="mt-1.5 text-[12.5px] text-white/70">{d.publicaciones.programadas === 1 ? 'programada' : 'programadas'} · {numero.format(d.publicaciones.publicadasPeriodo)} publicadas desde el panel en el periodo</p>
        </div>
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-white/10 text-[#C6F36B]">
          <CalendarClock className="h-5 w-5" aria-hidden />
        </span>
      </div>
      <div className="mt-5 rounded-2xl bg-white/[0.07] px-4 py-3">
        <p className="text-[11px] font-medium uppercase tracking-[0.12em] text-white/50">Próxima</p>
        {proxima ? (
          <>
            <p className="mt-1 line-clamp-2 text-[13.5px] leading-snug text-white">{proxima.contenido || 'Publicación sin texto'}</p>
            <p className="mt-1 text-[12px] text-[#C6F36B]">{fechaHora(proxima.programada_para)}</p>
          </>
        ) : (
          <p className="mt-1 text-[13px] text-white/75">No hay nada programado. Armá la próxima y dejala lista con fecha y hora.</p>
        )}
      </div>
      {recientes.length ? (
        <div className="mt-4">
          <p className="text-[11px] font-medium uppercase tracking-[0.12em] text-white/50">Lo último publicado</p>
          <ul className="mt-2 grid grid-cols-3 gap-2">
            {recientes.map((p) => (
              <li key={p.id}>
                <a href={p.url ?? '#'} target="_blank" rel="noreferrer" className="group block">
                  <span className="block aspect-square overflow-hidden rounded-xl bg-white/10">
                    {p.miniatura ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={p.miniatura} alt="" loading="lazy" className="h-full w-full object-cover opacity-90 transition group-hover:opacity-100" />
                    ) : null}
                  </span>
                  <span className="mt-1 block truncate text-[11px] text-white/60">{p.publicadaAt ? fechaRelativa(p.publicadaAt) : ''}</span>
                </a>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <div className="mt-auto flex flex-wrap gap-2 pt-5">
        <Link href="/publicaciones?nueva=1" className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-[13px] bg-[#C2F567] px-4 text-[13px] font-semibold text-[#18361C] transition hover:brightness-95 lg:h-10 lg:min-h-0 lg:rounded-full">
          <PenSquare className="h-4 w-4" aria-hidden />
          Nueva publicación
        </Link>
        <Link href="/publicaciones" className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-[13px] bg-white/10 px-4 text-[13px] font-medium text-white transition hover:bg-white/15 lg:h-10 lg:min-h-0 lg:rounded-full">
          Ver calendario
        </Link>
      </div>
    </section>
  );
}

function TarjetaRed({ red, cuenta, filas, nota }: { red: 'instagram' | 'facebook'; cuenta: CuentaRed | null; filas: [string, number | null][]; nota: string }) {
  const info = RED_INFO[red];
  return (
    <Link href={`/redes/${info.ruta}`} className={`group flex flex-col border p-6 transition hover:border-black/[0.08] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#141613]/25 ${TARJETA}`}>
      <div className="flex items-start justify-between gap-3">
        <span className="flex min-w-0 items-center gap-3">
          <BaldosaRed red={red} />
          <span className="min-w-0">
            <span className={`block ${TITULO_TARJETA}`}>{info.label}</span>
            <span className="block truncate text-[12px] text-[#7C8176]">{usuarioCuenta(cuenta)}</span>
          </span>
        </span>
        <ChipCuenta cuenta={cuenta} corto />
      </div>
      <div className="mt-6">
        <p className="text-[30px] font-semibold leading-none tracking-[-0.03em] tabular-nums text-[#141613]">{compacto(cuenta?.seguidores ?? null)}</p>
        <p className="mt-1.5 text-[12px] text-[#7C8176]">seguidores</p>
      </div>
      <dl className="mt-5 grid grid-cols-3 gap-2">
        {filas.map(([k, v]) => (
          <div key={k} className="rounded-xl bg-[#F6F7F2] px-3 py-2.5">
            <dt className="truncate text-[11px] text-[#7C8176]">{k}</dt>
            <dd className="mt-0.5 text-[17px] font-semibold tabular-nums text-[#141613]">{compacto(v)}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-auto flex items-center justify-between gap-3 pt-4 text-[12px] text-[#7C8176]">
        <span className="min-w-0 truncate">{nota}</span>
        <span className="inline-flex shrink-0 items-center gap-1 font-medium text-[#4A6B17] transition group-hover:text-[#141613]">
          Ver detalle <ChevronRight className="h-3.5 w-3.5" aria-hidden />
        </span>
      </p>
    </Link>
  );
}

function TarjetaWhatsApp({ lineas, recibidos, personas, esperan, bot }: { lineas: CuentaRed[]; recibidos: number; personas: number; esperan: number; bot: number }) {
  return (
    <Link href="/redes/whatsapp" className={`group flex flex-col border p-6 transition hover:border-black/[0.08] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#141613]/25 ${TARJETA}`}>
      <div className="flex items-start justify-between gap-3">
        <span className="flex min-w-0 items-center gap-3">
          <BaldosaRed red="whatsapp" />
          <span className="min-w-0">
            <span className={`block ${TITULO_TARJETA}`}>WhatsApp</span>
            <span className="block truncate text-[12px] text-[#7C8176]">{lineas.length ? `${lineas.length} de 2 líneas conectadas` : 'Dos líneas por conectar'}</span>
          </span>
        </span>
        <ChipCuenta cuenta={lineas[0] ?? null} corto />
      </div>
      <div className="mt-6">
        <p className="text-[30px] font-semibold leading-none tracking-[-0.03em] tabular-nums text-[#141613]">{compacto(personas)}</p>
        <p className="mt-1.5 text-[12px] text-[#7C8176]">{personas === 1 ? 'persona escribió' : 'personas escribieron'}</p>
      </div>
      <dl className="mt-5 grid grid-cols-3 gap-2">
        <div className="rounded-xl bg-[#F6F7F2] px-3 py-2.5">
          <dt className="text-[11px] text-[#7C8176]">Recibidos</dt>
          <dd className="mt-0.5 text-[17px] font-semibold tabular-nums text-[#141613]">{compacto(recibidos)}</dd>
        </div>
        <div className="rounded-xl bg-[#F6F7F2] px-3 py-2.5">
          <dt className="text-[11px] text-[#7C8176]">Esperan</dt>
          <dd className={`mt-0.5 text-[17px] font-semibold tabular-nums ${esperan ? 'text-[#C2410C]' : 'text-[#141613]'}`}>{compacto(esperan)}</dd>
        </div>
        <div className="rounded-xl bg-[#F6F7F2] px-3 py-2.5">
          <dt className="text-[11px] text-[#7C8176]">Asistente</dt>
          <dd className="mt-0.5 text-[17px] font-semibold tabular-nums text-[#141613]">{compacto(bot)}</dd>
        </div>
      </dl>
      <p className="mt-auto flex items-center justify-between gap-3 pt-4 text-[12px] text-[#7C8176]">
        <span className="min-w-0 truncate">Mensajes del CRM</span>
        <span className="inline-flex shrink-0 items-center gap-1 font-medium text-[#4A6B17] transition group-hover:text-[#141613]">
          Ver detalle <ChevronRight className="h-3.5 w-3.5" aria-hidden />
        </span>
      </p>
    </Link>
  );
}

function TarjetaGoogle({ cuenta }: { cuenta: CuentaRed | null }) {
  return (
    <div className={`flex flex-col border p-6 ${TARJETA}`}>
      <div className="flex items-start justify-between gap-3">
        <span className="flex min-w-0 items-center gap-3">
          <BaldosaRed red="googlebusiness" />
          <span className="min-w-0">
            <span className={`block ${TITULO_TARJETA}`}>Google Business</span>
            <span className="block truncate text-[12px] text-[#7C8176]">{cuenta ? usuarioCuenta(cuenta) : 'Perfil del lodge en Google'}</span>
          </span>
        </span>
        <ChipCuenta cuenta={cuenta} corto />
      </div>
      <p className="mt-6 text-[13.5px] leading-relaxed text-[#3D4238]">
        {cuenta
          ? 'Conectado: ya se puede elegir al publicar. Las métricas de Google son por ubicación y llegan más adelante.'
          : 'Conectalo en Zernio para publicar novedades en el perfil de Google y contestar reseñas desde el panel.'}
      </p>
      <div className="mt-auto pt-5">
        <Link href={cuenta ? '/resenas' : '/conexiones'} className={BOTON_CLARO}>
          {cuenta ? 'Ver reseñas' : 'Conectá Google Business Profile'}
        </Link>
      </div>
    </div>
  );
}

function CanalMovil({ red, cuenta, principal, principalEtiqueta, linea }: { red: RedPanel; cuenta: CuentaRed | null; principal: number | null; principalEtiqueta: string; linea: string }) {
  const info = RED_INFO[red];
  return (
    <Link href={`/redes/${info.ruta}`} className={`${M_PANEL} block transition active:bg-[#F4F5EF] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#151914]/25`}>
      <div className="flex items-start justify-between gap-3">
        <span className="flex min-w-0 items-center gap-2.5">
          <BaldosaRed red={red} tam="sm" />
          <span className="min-w-0">
            <span className="block text-[14px] font-semibold text-[#151914]">{info.label}</span>
            <span className="block truncate text-[11.5px] text-[#6F7568]">
              {red === 'whatsapp' ? (cuenta ? usuarioCuenta(cuenta) : 'Sin líneas conectadas') : `${usuarioCuenta(cuenta)}${cuenta?.seguidores != null ? ` · ${compacto(cuenta.seguidores)} seguidores` : ''}`}
            </span>
          </span>
        </span>
        <ChipCuenta cuenta={cuenta} corto />
      </div>
      <div className="mt-4 flex items-end justify-between gap-3">
        <span className="text-[12px] text-[#6F7568]">{principalEtiqueta}</span>
        <span className="text-[23px] font-semibold leading-none tracking-[-0.02em] tabular-nums text-[#151914]">{compacto(principal)}</span>
      </div>
      <p className="mt-3.5 flex items-center justify-between gap-2 border-t border-[#E9ECE3] pt-3 text-[11.5px] text-[#6F7568]">
        <span className="min-w-0 truncate">{linea}</span>
        <span className="inline-flex shrink-0 items-center gap-0.5 font-medium text-[#4D6E16]">
          Ver detalle <ChevronRight className="h-3.5 w-3.5" aria-hidden />
        </span>
      </p>
    </Link>
  );
}

