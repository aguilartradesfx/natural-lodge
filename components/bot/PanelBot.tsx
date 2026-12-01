'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowRight, BookOpen, Bot, Camera, FlaskConical, MessageCircle, MessagesSquare, SlidersHorizontal, Sparkles, Users } from 'lucide-react';
import { api, AvisoFlotante, Hoja, fechaHora, mensajeError, useAviso, type DatosAviso } from '@/components/panel/comun';
import {
  BOTON_CLARO,
  BOTON_LIMA,
  COLOR,
  EncabezadoEscritorio,
  EncabezadoMovil,
  ETIQUETA,
  M_BOTON_ICONO,
  M_BOTON_LIMA,
  M_ETIQUETA,
  M_TITULO,
  NUMERO_GRANDE,
  Sparkline,
  TARJETA,
  TARJETA_OSCURA,
  TITULO_TARJETA,
} from '@/components/panel/disenio';
import type { AjustesBotCanales, AjustesBotConfig } from '@/lib/ajustes';
import type { PromptVersion } from '@/lib/prompt-versions';
import type { Estadisticas } from '@/lib/bot/estadisticas';
import { Interruptor } from './Interruptor';
import { EditorAgentes } from './EditorAgentes';
import { AsistentePrompts } from './AsistentePrompts';
import { AjustesBot } from './AjustesBot';
import type { DatosAvisosEquipo, PromptAgente } from './tipos';

type Canal = keyof AjustesBotCanales;

const CANALES: { id: Canal; nombre: string; icono: typeof Camera }[] = [
  { id: 'whatsapp', nombre: 'WhatsApp', icono: MessageCircle },
  { id: 'instagram', nombre: 'Instagram', icono: Camera },
  { id: 'messenger', nombre: 'Messenger', icono: MessagesSquare },
];

export interface EstadoBot {
  is_enabled: boolean;
  updated_at: string | null;
  updated_by: string | null;
}

/** Cuentas de Zernio por canal; null si no se pudo consultar Zernio. */
export type Conexiones = Record<Canal, number> | null;

export function PanelBot({
  estadoInicial,
  canalesIniciales,
  prompts,
  versiones,
  estadisticas,
  conexiones,
  configInicial,
  avisosEquipo,
}: {
  configInicial: AjustesBotConfig;
  avisosEquipo: DatosAvisosEquipo;
  estadoInicial: EstadoBot;
  canalesIniciales: AjustesBotCanales;
  prompts: PromptAgente[];
  versiones: Record<string, PromptVersion[]>;
  estadisticas: Estadisticas;
  conexiones: Conexiones;
}) {
  const router = useRouter();
  const avisos = useAviso();
  const [aviso, setAviso] = useState<DatosAviso | null>(null);
  const [estado, setEstado] = useState(estadoInicial);
  const [canales, setCanales] = useState(canalesIniciales);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [seleccion, setSeleccion] = useState(prompts.find((p) => p.agent_key === 'ventas')?.agent_key ?? prompts[0]?.agent_key ?? 'ventas');
  const [asistente, setAsistente] = useState(false);
  const [config, setConfig] = useState(configInicial);
  const [verAjustes, setVerAjustes] = useState(false);

  const avisar = (texto: string, tono: 'ok' | 'error' = 'ok') => setAviso(avisos.crear(texto, { tono }));

  async function cambiarEstado(v: boolean) {
    setOcupado('estado');
    try {
      const r = await api<{ estado: EstadoBot }>('/api/bot/estado', { method: 'PATCH', body: { encendido: v } });
      setEstado(r.estado);
      avisar(v ? 'Asistente encendido.' : 'Asistente apagado: no contesta a nadie.');
    } catch (e) {
      avisar(mensajeError(e, 'No se pudo cambiar el interruptor.'), 'error');
    } finally {
      setOcupado(null);
    }
  }

  async function cambiarCanal(c: Canal, v: boolean) {
    setOcupado(c);
    try {
      const r = await api<{ canales: AjustesBotCanales }>('/api/bot/canales', { method: 'PATCH', body: { [c]: v } });
      setCanales(r.canales);
      const nombre = CANALES.find((x) => x.id === c)?.nombre ?? c;
      avisar(v ? `El asistente contesta por ${nombre}.` : `El asistente ya no contesta por ${nombre}.`);
    } catch (e) {
      avisar(mensajeError(e, 'No se pudo cambiar el canal.'), 'error');
    } finally {
      setOcupado(null);
    }
  }

  const encendidos = CANALES.filter((c) => canales[c.id]);
  const resumenEstado = !estado.is_enabled
    ? 'Apagado: no contesta por ningún canal.'
    : encendidos.length === 0
      ? 'Encendido, pero con todos los canales apagados.'
      : `Contesta por ${encendidos.map((c) => c.nombre).join(', ')}.`;

  const acciones = (
    <>
      <Link href="/bot/probar" className={BOTON_CLARO}>
        <FlaskConical className="h-4 w-4" aria-hidden />
        Probar
      </Link>
      <button type="button" onClick={() => setAsistente(true)} className={BOTON_LIMA}>
        <Sparkles className="h-4 w-4" aria-hidden />
        Asistente de prompts
      </button>
    </>
  );

  return (
    <>
      <EncabezadoMovil
        sobretitulo="Asistente IA"
        titulo="Agentes"
        bajada={resumenEstado}
        accion={
          <Link href="/bot/probar" aria-label="Probar el asistente" className={M_BOTON_ICONO}>
            <FlaskConical className="h-[18px] w-[18px]" aria-hidden />
          </Link>
        }
      />
      <EncabezadoEscritorio sobretitulo="Asistente IA" titulo="Agentes." bajada={resumenEstado} acciones={acciones} />

      <div className="flex flex-col gap-3 lg:grid lg:grid-cols-[minmax(0,1fr)_360px] lg:items-start lg:gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="order-2 space-y-3 lg:order-1 lg:space-y-5">
          <EditorAgentes prompts={prompts} versiones={versiones} seleccion={seleccion} onSeleccion={setSeleccion} onAviso={avisar} />
          <button type="button" onClick={() => setAsistente(true)} className={`${M_BOTON_LIMA} w-full lg:hidden`}>
            <Sparkles className="h-4 w-4" aria-hidden />
            Asistente de prompts
          </button>
        </div>

        <aside className="order-1 space-y-3 lg:order-2 lg:space-y-5">
          {/* Estado y canales: la tarjeta verde bosque de la pantalla */}
          <section aria-labelledby="estado-bot" className={`rounded-[20px] bg-[#123C2D] p-[18px] text-white lg:p-6 ${TARJETA_OSCURA}`}>
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#C0D2C7] lg:text-[11px]">Estado del asistente</p>
                <h2 id="estado-bot" className="mt-1.5 text-[24px] font-semibold leading-none tracking-[-0.03em] lg:text-[28px]">
                  {estado.is_enabled ? 'Encendido' : 'Apagado'}
                </h2>
                <p className="mt-1.5 text-[12px] text-white/65">
                  {estado.updated_at ? `Cambió ${fechaHora(estado.updated_at)}${estado.updated_by ? ` · ${estado.updated_by}` : ''}` : 'Interruptor general'}
                </p>
              </div>
              <Interruptor
                encendido={estado.is_enabled}
                onCambiar={cambiarEstado}
                etiqueta={estado.is_enabled ? 'Apagar el asistente en todos los canales' : 'Encender el asistente'}
                ocupado={ocupado === 'estado'}
                tono="oscuro"
                tam="grande"
              />
            </div>

            <ul className="mt-4 divide-y divide-white/10 rounded-2xl bg-white/[0.06] px-3.5">
              {CANALES.map((c) => {
                const Icono = c.icono;
                const cuentas = conexiones?.[c.id] ?? null;
                return (
                  <li key={c.id} className="flex min-h-[56px] items-center gap-3 py-2">
                    <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-white/10">
                      <Icono className="h-4 w-4" aria-hidden />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-[13.5px] font-medium">{c.nombre}</p>
                      <p className="text-[11.5px] text-white/60">
                        {cuentas === null ? 'Conexión sin verificar' : cuentas > 0 ? `${cuentas} cuenta${cuentas === 1 ? '' : 's'} conectada${cuentas === 1 ? '' : 's'}` : 'Sin cuenta conectada en Zernio'}
                        {canales[c.id] && !estado.is_enabled ? ' · en pausa por el interruptor' : ''}
                      </p>
                    </div>
                    <Interruptor
                      encendido={canales[c.id]}
                      onCambiar={(v) => cambiarCanal(c.id, v)}
                      etiqueta={`${canales[c.id] ? 'Apagar' : 'Encender'} el asistente en ${c.nombre}`}
                      ocupado={ocupado === c.id}
                      tono="oscuro"
                    />
                  </li>
                );
              })}
            </ul>
            <p className="mt-3 text-[11.5px] leading-relaxed text-white/60">
              Cada canal arranca apagado. Si alguien del equipo escribe en una conversación, el asistente se pausa con esa persona; se reanuda desde la bandeja.
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-x-4">
              <button type="button" onClick={() => setVerAjustes(true)} className="inline-flex min-h-10 items-center gap-1.5 text-[12.5px] font-medium text-[#C6F36B] hover:underline">
                <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden />
                Ajustes ({config.espera_segundos} s de espera · pausa {config.pausa_horas_traspaso} h)
              </button>
              <Link href="/conexiones" className="inline-flex min-h-10 items-center gap-1 text-[12.5px] font-medium text-[#C6F36B] hover:underline">
                Ver conexiones
                <ArrowRight className="h-3.5 w-3.5" aria-hidden />
              </Link>
            </div>
          </section>

          <TarjetaNumeros e={estadisticas} />

          <section aria-labelledby="como-decide" className={`hidden border p-6 lg:block ${TARJETA}`}>
            <p className={ETIQUETA}>Cómo decide</p>
            <h2 id="como-decide" className={`mt-1 ${TITULO_TARJETA}`}>
              Quién contesta cada mensaje
            </h2>
            <ol className="mt-3 space-y-2.5 text-[13px] text-[#3D4238]">
              <PasoDecision n={1} titulo="Pide una persona" texto="Le avisa que el equipo lo contacta, se pausa y avisa en la campana." />
              <PasoDecision n={2} titulo="Menciona el evento" texto="Contesta el agente de evento, si está encendido." />
              <PasoDecision n={3} titulo="Tiene reserva activa" texto="Contesta Soporte." />
              <PasoDecision n={4} titulo="Todo lo demás" texto="Contesta Ventas." />
            </ol>
            <Link href="/guia#asistente" className="mt-4 inline-flex min-h-10 items-center gap-1.5 text-[13px] font-medium text-[#4D6E16] hover:underline">
              <BookOpen className="h-4 w-4" aria-hidden />
              Leer el manual
            </Link>
          </section>
        </aside>
      </div>

      <Hoja
        abierta={asistente}
        onCerrar={() => setAsistente(false)}
        titulo="Asistente de prompts"
        descripcion="Contá en palabras simples qué querés que el bot haga distinto. Claude lo redacta y lo integra en los agentes que elijas; nada cambia hasta que lo apruebes."
        mostrarDescripcion
        ancho="sm:max-w-3xl"
      >
        <AsistentePrompts
          prompts={prompts}
          inicial={[seleccion]}
          onAplicado={(k, v) => {
            const nombre = prompts.find((p) => p.agent_key === k)?.display_name ?? k;
            avisar(v ? `${nombre}: quedó la versión ${v}.` : `${nombre}: sin cambios.`);
            router.refresh();
          }}
        />
      </Hoja>

      <AjustesBot
        abierta={verAjustes}
        onCerrar={() => setVerAjustes(false)}
        inicial={config}
        avisosEquipo={avisosEquipo}
        onGuardado={(c) => {
          setConfig(c);
          setVerAjustes(false);
          avisar('Ajustes del asistente guardados.');
        }}
      />

      <AvisoFlotante aviso={aviso} onCerrar={() => setAviso(null)} />
    </>
  );
}

function PasoDecision({ n, titulo, texto }: { n: number; titulo: string; texto: string }) {
  return (
    <li className="flex gap-2.5">
      <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-[#F0F1EC] text-[11px] font-semibold text-[#3D4238]">{n}</span>
      <span>
        <b className="font-semibold text-[#141613]">{titulo}.</b> {texto}
      </span>
    </li>
  );
}

function TarjetaNumeros({ e }: { e: Estadisticas }) {
  const datos = [
    { etiqueta: 'Respuestas', valor: e.respuestas, icono: Bot },
    { etiqueta: 'Al equipo', valor: e.alEquipo, icono: Users },
    { etiqueta: 'Personas', valor: e.personas, icono: MessageCircle },
  ];
  return (
    <section aria-labelledby="numeros-bot" className={`rounded-[19px] border border-[#E9ECE3] bg-white p-[17px] lg:p-6 ${TARJETA}`}>
      <div className="flex items-end justify-between gap-3">
        <div>
          <p className={`${M_ETIQUETA} ${ETIQUETA}`}>Últimos 7 días</p>
          <h2 id="numeros-bot" className={`mt-1 ${M_TITULO} ${TITULO_TARJETA}`}>
            Lo que hizo el asistente
          </h2>
        </div>
        <Sparkline valores={e.porDia} color={COLOR.bosqueClaro} ancho={96} alto={32} />
      </div>
      <dl className="mt-4 grid grid-cols-3 gap-2">
        {datos.map((d) => (
          <div key={d.etiqueta} className="rounded-2xl bg-[#F4F5EF] p-3">
            <dt className="flex items-center gap-1.5 text-[11.5px] text-[#7C8176]">
              <d.icono className="h-3.5 w-3.5" aria-hidden />
              {d.etiqueta}
            </dt>
            <dd className={`mt-1.5 text-[24px] font-semibold leading-none tracking-[-0.03em] tabular-nums text-[#141613] ${NUMERO_GRANDE}`}>{d.valor}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-3 text-[11.5px] leading-relaxed text-[#A3A79C]">
        {e.respuestas === 0 ? 'Sin respuestas en la última semana.' : '«Al equipo»: pidió una persona o el asistente pasó la consulta al Departamento de Ventas y Reservaciones.'}
        {e.sinEnviar > 0 ? ` ${e.sinEnviar} respuesta${e.sinEnviar === 1 ? '' : 's'} no se pudo enviar.` : ''}
      </p>
      <Link href="/revision" className="mt-1 inline-flex min-h-10 items-center gap-1 text-[12.5px] font-medium text-[#4D6E16] hover:underline">
        Revisar conversaciones
        <ArrowRight className="h-3.5 w-3.5" aria-hidden />
      </Link>
    </section>
  );
}
