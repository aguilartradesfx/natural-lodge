'use client';

import Link from 'next/link';
import { Bot, ExternalLink, Eye, Heart, Inbox, MessageCircle, MessageSquareText, MousePointerClick, PlayCircle, PlugZap, Send, UserPlus, Users } from 'lucide-react';
import { fechaRelativa } from '@/components/panel/comun';
import { BOTON_CLARO, EncabezadoEscritorio, EncabezadoMovil, M_BOTON_ICONO, M_PANEL, TARJETA, TITULO_TARJETA } from '@/components/panel/disenio';
import type { DatosRedes, FilaConversacion } from '@/lib/redes/analiticas';
import { CANAL_VACIO, mejoresPosts, ultimosPosts, variacion } from '@/lib/redes/metricas';
import type { CuentaRed } from '@/lib/redes/tipos';
import {
  BaldosaRed,
  ChipCuenta,
  compacto,
  EnlaceSeccion,
  EstadoDatos,
  etiquetaPeriodo,
  Indicador,
  ListaConversaciones,
  numero,
  PeriodosEscritorio,
  PeriodosMovil,
  RED_INFO,
  Seccion,
  TarjetaPost,
  usuarioCuenta,
} from './comun';
import { GraficoBarras, GraficoLineas } from './graficos';
import { resumenEstado } from './RedesResumen';

// Redes → Instagram / Facebook / WhatsApp (port de EcoViva RedesCanal): los números de esa
// red (analíticas de Zernio), el alcance por día, las mejores y últimas publicaciones, y los
// mensajes del CRM con quién espera respuesta. WhatsApp vive del CRM hasta que sus líneas
// estén conectadas en Zernio.

export type CanalRed = 'instagram' | 'facebook' | 'whatsapp';

export interface ComentarioReciente {
  id: string;
  contactoId: string;
  texto: string;
  usuario: string | null;
  enlace: string | null;
  ocurrioAt: string;
}

interface Props {
  red: CanalRed;
  d: DatosRedes;
  conversaciones: { ultimas: FilaConversacion[]; esperan: FilaConversacion[]; error: string | null };
  comentarios: ComentarioReciente[];
}

export default function RedesCanal({ red, d, conversaciones, comentarios }: Props) {
  const info = RED_INFO[red];
  const ruta = `/redes/${red}`;
  const tipoBandeja = red === 'facebook' ? 'messenger' : red;
  const m = d.actividad.canales[tipoBandeja] ?? CANAL_VACIO;
  const esperan = Number(d.actividad.esperan[tipoBandeja] ?? 0);
  const nuevos = Number(d.actividad.nuevos[tipoBandeja] ?? 0);
  const cuentas = d.cuentas.filter((c) => c.plataforma === red);
  const cuenta = cuentas[0] ?? null;
  const estado = resumenEstado(d);

  const lineaCuenta =
    red === 'whatsapp'
      ? cuentas.length
        ? `${cuentas.length} de 2 líneas conectadas`
        : 'Las dos líneas se conectan en Conexiones'
      : [usuarioCuenta(cuenta), cuenta?.seguidores != null ? `${numero.format(cuenta.seguidores)} seguidores` : null].filter(Boolean).join(' · ');

  return (
    <>
      <EncabezadoMovil
        sobretitulo={`Redes · ${etiquetaPeriodo(d.dias)}`}
        titulo={info.label}
        bajada={
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <ChipCuenta cuenta={cuenta} />
            <span className="min-w-0">{lineaCuenta}</span>
          </span>
        }
        accion={
          <Link href={`/bandeja?canal=${tipoBandeja}`} className={M_BOTON_ICONO} aria-label={`Abrir la bandeja de ${info.label}`}>
            <Inbox className="h-[19px] w-[19px]" strokeWidth={1.7} aria-hidden />
          </Link>
        }
        className="!mb-4"
      />
      <EncabezadoEscritorio
        sobretitulo={`Redes — ${etiquetaPeriodo(d.dias)}`}
        titulo={
          <span className="flex items-center gap-4">
            <BaldosaRed red={red} tam="lg" />
            {info.label}
          </span>
        }
        bajada={
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <ChipCuenta cuenta={cuenta} />
            <span>{lineaCuenta}</span>
          </span>
        }
        acciones={
          <>
            <PeriodosEscritorio dias={d.dias} ruta={ruta} />
            {cuenta?.url ? (
              <a href={cuenta.url} target="_blank" rel="noreferrer" className={BOTON_CLARO}>
                <ExternalLink className="h-4 w-4" aria-hidden />
                Abrir {info.label}
              </a>
            ) : null}
            <Link href={`/bandeja?canal=${tipoBandeja}`} className={BOTON_CLARO}>
              <Inbox className="h-4 w-4" aria-hidden />
              Bandeja
            </Link>
          </>
        }
      />

      <div className="space-y-3 lg:space-y-5">
        <PeriodosMovil dias={d.dias} ruta={ruta} />
        {red !== 'whatsapp' ? <EstadoDatos actualizadoAt={estado.actualizadoAt} errores={estado.errores} dias={d.dias} /> : null}

        {red === 'instagram' ? <IndicadoresInstagram d={d} cuenta={cuenta} /> : null}
        {red === 'facebook' ? <IndicadoresFacebook d={d} cuenta={cuenta} /> : null}
        {red === 'whatsapp' ? <LineasWhatsApp lineas={cuentas} d={d} /> : null}

        {red === 'instagram' && d.instagram ? (
          <GraficoLineas titulo="Cuentas alcanzadas por día" series={[{ nombre: 'Instagram', color: info.color, puntos: d.instagram.series.reach }]} resumen="Personas distintas que vieron algo de la cuenta cada día." />
        ) : null}
        {red === 'facebook' && d.facebook ? (
          <GraficoLineas
            titulo="Visualizaciones y personas por día"
            series={[
              { nombre: 'Visualizaciones', color: info.color, puntos: d.facebook.series.page_media_view },
              { nombre: 'Personas', color: '#7C8176', puntos: d.facebook.series.page_total_media_view_unique },
            ]}
            resumen={d.dias > 89 ? 'Facebook entrega como máximo 89 días.' : 'Veces que se vieron la página y sus publicaciones, y cuántas personas distintas.'}
          />
        ) : null}
        {red !== 'whatsapp' && !(red === 'instagram' ? d.instagram : d.facebook) ? (
          <div className={`${M_PANEL} ${TARJETA} text-[13px] text-[#7C8176] lg:p-6`}>
            {cuenta ? 'No se pudieron leer las analíticas de esta cuenta en Zernio. Probá “Actualizar” en un rato.' : `${info.label} no está conectado en Zernio.`}
          </div>
        ) : null}

        {red !== 'whatsapp' ? <Publicaciones d={d} red={red} /> : null}

        <div className="grid grid-cols-[minmax(0,1fr)] gap-3 lg:grid-cols-2 lg:gap-5">
          <MensajesCanal red={red} m={m} esperan={esperan} nuevos={nuevos} dias={d.dias} />
          {red === 'whatsapp' ? (
            <GraficoBarras titulo="Mensajes recibidos por día" serie={d.actividad.serie} redes={['whatsapp']} />
          ) : (
            <Seccion titulo={<span className="flex items-center gap-2"><span aria-hidden className="hidden h-2 w-2 rounded-full bg-[#C2410C] lg:inline-block" />Esperan respuesta</span>} accion={<EnlaceSeccion href={`/bandeja?canal=${tipoBandeja}`}>Bandeja</EnlaceSeccion>} cuerpo="">
              <ListaConversaciones filas={conversaciones.esperan} pendientes vacio={`Nadie espera respuesta por ${red === 'facebook' ? 'Messenger' : info.label}.`} />
            </Seccion>
          )}
        </div>

        <div className="grid grid-cols-[minmax(0,1fr)] gap-3 lg:grid-cols-2 lg:gap-5">
          {red === 'whatsapp' ? (
            <Seccion titulo="Esperan respuesta" accion={<EnlaceSeccion href="/bandeja?canal=whatsapp">Bandeja</EnlaceSeccion>} cuerpo="">
              <ListaConversaciones filas={conversaciones.esperan} pendientes vacio="Nadie espera respuesta por WhatsApp." />
            </Seccion>
          ) : null}
          <Seccion titulo="Últimas conversaciones" accion={<EnlaceSeccion href={`/bandeja?canal=${tipoBandeja}`}>Bandeja</EnlaceSeccion>} cuerpo="">
            <ListaConversaciones filas={conversaciones.ultimas} vacio="Todavía no hay conversaciones en este canal." />
          </Seccion>
          {red !== 'whatsapp' ? <Comentarios red={red} comentarios={comentarios} total={d.actividad.canales[`comentario_${red}`]?.recibidos ?? 0} /> : null}
        </div>
      </div>
    </>
  );
}

function IndicadoresInstagram({ d, cuenta }: { d: DatosRedes; cuenta: CuentaRed | null }) {
  const a = d.instagram?.actual;
  const p = d.instagram?.anterior;
  const v = (k: keyof NonNullable<typeof a>) => (a ? a[k] : null);
  const delta = (k: keyof NonNullable<typeof a>) => variacion(a?.[k], p?.[k]);
  return (
    <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-3 lg:gap-4 xl:gap-5">
      <Indicador etiqueta="Seguidores" valor={cuenta?.seguidores ?? null} detalle={v('follows_and_unfollows') ? `${numero.format(v('follows_and_unfollows')!)} seguimientos nuevos netos` : 'actualizado una vez al día'} icono={Users} />
      <Indicador etiqueta="Cuentas alcanzadas" valor={v('reach')} delta={delta('reach')} detalle="personas distintas" icono={Eye} />
      <Indicador etiqueta="Visualizaciones" valor={v('views')} delta={delta('views')} detalle="veces que se vio el contenido" icono={PlayCircle} />
      <Indicador etiqueta="Interacciones" valor={v('total_interactions')} delta={delta('total_interactions')} detalle={`${compacto(v('likes'))} me gusta · ${compacto(v('comments'))} coment. · ${compacto(v('saves'))} guardados`} icono={Heart} />
      <Indicador etiqueta="Cuentas que interactuaron" valor={v('accounts_engaged')} delta={delta('accounts_engaged')} detalle={`${compacto(v('shares'))} veces compartido`} icono={Users} />
      <Indicador etiqueta="Visitas al perfil" valor={v('profile_views')} delta={delta('profile_views')} detalle={`${compacto(v('website_clicks'))} clics al sitio web · ${compacto(v('profile_links_taps'))} toques en enlaces`} icono={MousePointerClick} />
    </div>
  );
}

function IndicadoresFacebook({ d, cuenta }: { d: DatosRedes; cuenta: CuentaRed | null }) {
  const a = d.facebook?.actual;
  const p = d.facebook?.anterior;
  const v = (k: keyof NonNullable<typeof a>) => (a ? a[k] : null);
  const delta = (k: keyof NonNullable<typeof a>) => variacion(a?.[k], p?.[k]);
  const ganados = v('followers_gained');
  const perdidos = v('followers_lost');
  return (
    <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-3 lg:gap-4 xl:gap-5">
      <Indicador
        etiqueta="Seguidores"
        valor={cuenta?.seguidores ?? v('page_follows')}
        detalle={ganados || perdidos ? `+${numero.format(ganados ?? 0)} / −${numero.format(perdidos ?? 0)} en el periodo` : 'actualizado una vez al día'}
        icono={Users}
      />
      <Indicador etiqueta="Personas alcanzadas" valor={v('page_total_media_view_unique')} delta={delta('page_total_media_view_unique')} detalle="vieron la página o sus publicaciones" icono={Eye} />
      <Indicador etiqueta="Visualizaciones" valor={v('page_media_view')} delta={delta('page_media_view')} detalle="veces que se vio el contenido" icono={PlayCircle} />
      <Indicador etiqueta="Interacciones" valor={v('page_post_engagements')} delta={delta('page_post_engagements')} detalle="reacciones, comentarios, compartidos y clics" icono={Heart} />
      <Indicador etiqueta="Visitas a la página" valor={v('page_views_total')} delta={delta('page_views_total')} detalle="veces que abrieron la página" icono={MousePointerClick} />
      <Indicador etiqueta="Reproducciones de video" valor={v('page_video_views')} delta={delta('page_video_views')} detalle="de 3 segundos o más" icono={PlayCircle} />
    </div>
  );
}

function LineasWhatsApp({ lineas, d }: { lineas: CuentaRed[]; d: DatosRedes }) {
  const huecos = Math.max(0, 2 - lineas.length);
  return (
    <section aria-label="Líneas de WhatsApp" className="grid grid-cols-[minmax(0,1fr)] gap-2.5 sm:grid-cols-2 lg:gap-4 xl:gap-5">
      {lineas.map((l, i) => {
        const porLinea = d.actividad.whatsappLineas[l.id];
        return (
          <div key={l.id} className={`${M_PANEL} ${TARJETA} lg:p-6`}>
            <div className="flex items-start justify-between gap-3">
              <span className="flex min-w-0 items-center gap-3">
                <BaldosaRed red="whatsapp" />
                <span className="min-w-0">
                  <span className={`block text-[14px] font-semibold text-[#151914] ${TITULO_TARJETA}`}>Línea {i + 1}</span>
                  <span className="block truncate text-[12px] text-[#7C8176]">{usuarioCuenta(l)}</span>
                </span>
              </span>
              <ChipCuenta cuenta={l} corto />
            </div>
            <p className="mt-4 text-[12.5px] text-[#7C8176]">
              {porLinea
                ? `${numero.format(porLinea.recibidos)} recibidos · ${numero.format(porLinea.enviados)} enviados · ${numero.format(porLinea.personas)} personas`
                : 'Los mensajes de esta línea se van a contar acá apenas lleguen por Zernio.'}
            </p>
          </div>
        );
      })}
      {Array.from({ length: huecos }, (_, i) => (
        <div key={`hueco-${i}`} className="flex flex-col justify-between gap-4 rounded-[19px] border border-dashed border-[#D9DCD2] bg-white/60 p-[17px] lg:rounded-[20px] lg:p-6">
          <div className="flex items-start justify-between gap-3">
            <span className="flex min-w-0 items-center gap-3">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#F1F2EC] text-[#7C8176] lg:h-11 lg:w-11 lg:rounded-2xl">
                <PlugZap className="h-5 w-5" aria-hidden />
              </span>
              <span className="min-w-0">
                <span className="block text-[14px] font-semibold text-[#151914] lg:text-[15px]">Línea {lineas.length + i + 1}</span>
                <span className="block text-[12px] text-[#7C8176]">Sin conectar en Zernio</span>
              </span>
            </span>
            <ChipCuenta cuenta={null} corto />
          </div>
          <p className="text-[12.5px] leading-relaxed text-[#7C8176]">
            {i === 0
              ? 'Cuando se conecte, sus mensajes llegan a la Bandeja y el asistente puede contestarlos. Mientras tanto, abajo están los mensajes de WhatsApp que ya tiene el CRM.'
              : 'La segunda línea se conecta igual, desde Conexiones.'}
          </p>
          <Link href="/conexiones" className={`${BOTON_CLARO} self-start`}>
            Ir a Conexiones
          </Link>
        </div>
      ))}
    </section>
  );
}

function MensajesCanal({ red, m, esperan, nuevos, dias }: { red: CanalRed; m: { recibidos: number; enviados: number; personas: number; bot: number }; esperan: number; nuevos: number; dias: number }) {
  const nombre = red === 'facebook' ? 'Messenger' : red === 'instagram' ? 'mensajes directos' : 'WhatsApp';
  const filas: { etiqueta: string; valor: number; icono: typeof Users; alerta?: boolean }[] = [
    { etiqueta: 'Personas que escribieron', valor: m.personas, icono: Users },
    { etiqueta: 'Mensajes recibidos', valor: m.recibidos, icono: MessageCircle },
    { etiqueta: 'Mensajes enviados', valor: m.enviados, icono: Send },
    { etiqueta: 'Esperan respuesta', valor: esperan, icono: Inbox, alerta: esperan > 0 },
    { etiqueta: 'Respondió el asistente', valor: m.bot, icono: Bot },
    { etiqueta: 'Contactos nuevos', valor: nuevos, icono: UserPlus },
  ];
  return (
    <Seccion titulo={`Conversaciones por ${nombre}`} accion={<span className="text-[11.5px] text-[#7C8176] lg:text-[12px]">{etiquetaPeriodo(dias)}</span>} cuerpo="p-3 lg:p-5">
      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {filas.map((f) => (
          <div key={f.etiqueta} className="rounded-xl bg-[#F6F7F2] px-3 py-2.5 lg:px-4 lg:py-3">
            <dt className="flex items-center gap-1.5 text-[11px] text-[#7C8176] lg:text-[12px]">
              <f.icono className="h-3.5 w-3.5 shrink-0" aria-hidden />
              <span className="truncate">{f.etiqueta}</span>
            </dt>
            <dd className={`mt-1 text-[20px] font-semibold tabular-nums tracking-[-0.02em] lg:text-[22px] ${f.alerta ? 'text-[#C2410C]' : 'text-[#141613]'}`}>{numero.format(f.valor)}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-3 px-1 text-[11.5px] leading-snug text-[#A3A79C] lg:text-[12px]">
        Del CRM: los mensajes que llegan por Zernio y el historial importado de GHL. “Esperan respuesta” mira los últimos 30 días.
      </p>
    </Seccion>
  );
}

function Publicaciones({ d, red }: { d: DatosRedes; red: 'instagram' | 'facebook' }) {
  const propias = d.posts.filter((p) => p.plataforma === red);
  const mejores = mejoresPosts(propias, 4);
  const ultimas = ultimosPosts(propias, 4);
  const vacio = <p className="px-3 py-10 text-center text-[13px] text-[#7C8176]">{d.estadoPosts?.error && !d.posts.length ? 'No se pudieron leer las publicaciones de Zernio.' : 'No hay publicaciones en este periodo.'}</p>;
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-3 lg:grid-cols-2 lg:gap-5">
      <Seccion titulo="Mejores publicaciones" accion={<span className="text-[11.5px] text-[#7C8176] lg:text-[12px]">{numero.format(propias.length)} en el periodo</span>} cuerpo="p-2 lg:p-4">
        {mejores.length ? (
          <div className="grid grid-cols-2 gap-1">
            {mejores.map((p, i) => (
              <TarjetaPost key={p.id} post={p} destacada={i === 0 && p.metricas.interaccion > 0} />
            ))}
          </div>
        ) : (
          vacio
        )}
      </Seccion>
      <Seccion titulo="Últimas publicaciones" accion={<EnlaceSeccion href="/publicaciones">Calendario</EnlaceSeccion>} cuerpo="p-2 lg:p-4">
        {ultimas.length ? (
          <div className="grid grid-cols-2 gap-1">
            {ultimas.map((p) => (
              <TarjetaPost key={p.id} post={p} />
            ))}
          </div>
        ) : (
          vacio
        )}
      </Seccion>
    </div>
  );
}

function Comentarios({ red, comentarios, total }: { red: 'instagram' | 'facebook'; comentarios: ComentarioReciente[]; total: number }) {
  return (
    <Seccion
      titulo={`Comentarios en ${RED_INFO[red].label}`}
      accion={<EnlaceSeccion href="/comentarios">Comenta y recibe</EnlaceSeccion>}
      cuerpo=""
    >
      {comentarios.length ? (
        <>
          <ul className="divide-y divide-[#E9ECE3] lg:divide-[#EEEFE8]">
            {comentarios.map((c) => (
              <li key={c.id} className="px-[17px] py-3.5 lg:px-6 lg:py-4">
                <div className="flex items-start justify-between gap-2">
                  <Link href={`/contactos/${c.contactoId}`} className="min-w-0 truncate text-[13.5px] font-semibold text-[#151914] hover:underline lg:text-[14px] lg:font-medium">
                    {c.usuario ? `@${c.usuario}` : 'Contacto'}
                  </Link>
                  <span className="shrink-0 text-[11px] text-[#6F7568] lg:text-[12px] lg:text-[#A3A79C]">{fechaRelativa(c.ocurrioAt)}</span>
                </div>
                <p className="mt-1 whitespace-pre-line break-words text-[13px] leading-relaxed text-[#3D4238]">{c.texto || '(sin texto)'}</p>
                {c.enlace ? (
                  <a href={c.enlace} target="_blank" rel="noreferrer" className="mt-1 inline-flex min-h-10 items-center gap-1 text-[12px] font-medium text-[#4D6E16] hover:underline lg:min-h-0 lg:text-[#4A6B17]">
                    Ver publicación <ExternalLink className="h-3 w-3" aria-hidden />
                  </a>
                ) : null}
              </li>
            ))}
          </ul>
          <p className="border-t border-[#E9ECE3] px-[17px] py-3 text-[11.5px] text-[#7C8176] lg:px-6 lg:text-[12px]">
            {total ? `${numero.format(total)} comentarios en el periodo.` : 'Ninguno en este periodo: estos son los últimos que llegaron.'}
          </p>
        </>
      ) : (
        <p className="flex flex-col items-center gap-2 px-4 py-10 text-center text-[13px] text-[#7C8176]">
          <MessageSquareText className="h-5 w-5 text-[#A3A79C]" aria-hidden />
          Todavía no llegaron comentarios. Van a aparecer acá apenas alguien comente una publicación.
        </p>
      )}
    </Seccion>
  );
}
