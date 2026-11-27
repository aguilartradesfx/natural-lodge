'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, Loader2, RotateCcw, Search, Send, Settings2, UserRound, Users, Wrench, X } from 'lucide-react';
import { api, CLASE_INPUT, Campo, ChipTipo, ErrorCaja, mensajeError } from '@/components/panel/comun';
import {
  BOTON_CLARO,
  ChipEstado,
  EncabezadoEscritorio,
  EncabezadoMovil,
  ETIQUETA,
  M_BOTON_ICONO,
  M_ETIQUETA,
  M_TITULO,
  SEGMENTO_CONTENEDOR,
  segmento,
  SegmentoMovil,
  TARJETA,
  TITULO_TARJETA,
} from '@/components/panel/disenio';
import type { TipoContacto } from '@/lib/crm/tipos';
import type { PromptAgente } from './tipos';

type Canal = 'whatsapp' | 'instagram' | 'messenger';
type Modo = 'flujo' | 'aislado';

interface Herramienta {
  nombre: string;
  entrada: Record<string, unknown>;
}

const POR_QUE_CALLA: Record<string, string> = {
  cierre: 'el mensaje solo cierra la conversación (agradece o se despide).',
  conversacion_del_equipo: 'sigue algo que coordina con una persona del equipo. Avisaría en la campana.',
  no_es_para_el_lodge: 'no es un tema del lodge (trabajo, proveedor, algo personal). Avisaría en la campana.',
  sin_contenido: 'no hay nada que contestar.',
  otro: 'decidió que no hacía falta.',
};

function textoNoResponde(n: { motivo: string; nota: string }): string {
  return `El asistente no contestaría: ${POR_QUE_CALLA[n.motivo] ?? POR_QUE_CALLA.otro}${n.nota ? ` «${n.nota}»` : ''}`;
}

interface Resultado {
  silencio?: 'solo_reaccion';
  noResponde?: { motivo: string; nota: string } | null;
  agente?: string;
  respuesta?: string;
  traspaso?: { motivo: string; resumen: string; urgente: boolean; via: string } | null;
  pausaria?: boolean;
  consulta?: { fechas: string; personas: string; interes: string } | null;
  herramientas?: Herramienta[];
  idioma?: 'es' | 'en' | null;
  reserva?: boolean;
  contexto?: string;
  uso?: { entrada: number; cache_leidos: number; cache_escritos: number; salida: number; vueltas: number } | null;
  error?: string | null;
}

interface Burbuja {
  rol: 'user' | 'assistant' | 'nota';
  texto: string;
  resultado?: Resultado;
}

interface ContactoReal {
  id: string;
  nombre: string | null;
  apellidos: string | null;
  telefono: string | null;
  email: string | null;
  empresa: string | null;
  tipo: TipoContacto;
}

const NOMBRE_AGENTE: Record<string, string> = { escalamiento: 'Pasa al equipo', soporte: 'Soporte', ventas: 'Ventas', bigday: 'Evento' };
const NOMBRE_CANAL: Record<Canal, string> = { whatsapp: 'WhatsApp', instagram: 'Instagram', messenger: 'Messenger' };
const TIPOS: { id: TipoContacto; label: string }[] = [
  { id: 'prospecto', label: 'Prospecto' },
  { id: 'huesped', label: 'Huésped' },
  { id: 'agencia', label: 'Agencia' },
];

function nombreDe(c: ContactoReal): string {
  return [c.nombre, c.apellidos].filter(Boolean).join(' ') || c.empresa || c.telefono || c.email || 'Sin nombre';
}

/**
 * Conversación de prueba con el asistente. Usa el mismo núcleo que el bot real (ruteo,
 * contexto del CRM, herramientas) pero no envía nada ni escribe en la base: lo que el bot
 * haría (pasar al equipo, registrar una consulta) se muestra al lado.
 */
export function Probador({ prompts }: { prompts: PromptAgente[] }) {
  const [modo, setModo] = useState<Modo>('flujo');
  const [agente, setAgente] = useState(prompts.find((p) => p.agent_key === 'ventas')?.agent_key ?? prompts[0]?.agent_key ?? 'ventas');
  const [canal, setCanal] = useState<Canal>('whatsapp');
  const [nombre, setNombre] = useState('Huésped de prueba');
  const [tipo, setTipo] = useState<TipoContacto>('prospecto');
  const [conReserva, setConReserva] = useState(false);
  const [real, setReal] = useState<ContactoReal | null>(null);
  const [burbujas, setBurbujas] = useState<Burbuja[]>([]);
  const [entrada, setEntrada] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ajustesMovil, setAjustesMovil] = useState(false);
  const fin = useRef<HTMLDivElement>(null);

  useEffect(() => {
    fin.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [burbujas.length, enviando]);

  const ultimo = [...burbujas].reverse().find((b) => b.resultado)?.resultado ?? null;

  async function enviar() {
    const texto = entrada.trim();
    if (!texto || enviando) return;
    setError(null);
    const nuevas: Burbuja[] = [...burbujas, { rol: 'user', texto }];
    setBurbujas(nuevas);
    setEntrada('');
    setEnviando(true);
    try {
      const mensajes = nuevas.filter((b) => b.rol !== 'nota').map((b) => ({ role: b.rol as 'user' | 'assistant', content: b.texto }));
      const r = await api<Resultado>('/api/bot/probar', {
        method: 'POST',
        body: {
          modo,
          agentKey: modo === 'aislado' ? agente : undefined,
          mensajes,
          contactoId: real?.id ?? null,
          simulado: { nombre, tipo, canal, conReserva },
        },
      });
      if (r.silencio) {
        setBurbujas((b) => [...b, { rol: 'nota', texto: 'El asistente no contestaría: es solo una reacción a algo que no era una pregunta.', resultado: r }]);
      } else if (r.noResponde) {
        setBurbujas((b) => [...b, { rol: 'nota', texto: textoNoResponde(r.noResponde!), resultado: r }]);
      } else {
        setBurbujas((b) => [...b, { rol: 'assistant', texto: r.respuesta || '(sin texto)', resultado: r }]);
      }
    } catch (e) {
      setError(mensajeError(e, 'No se pudo probar el mensaje.'));
      setBurbujas((b) => b.slice(0, -1));
      setEntrada(texto);
    } finally {
      setEnviando(false);
    }
  }

  const ajustes = (
    <Ajustes
      prompts={prompts}
      modo={modo}
      setModo={setModo}
      agente={agente}
      setAgente={setAgente}
      canal={canal}
      setCanal={setCanal}
      nombre={nombre}
      setNombre={setNombre}
      tipo={tipo}
      setTipo={setTipo}
      conReserva={conReserva}
      setConReserva={setConReserva}
      real={real}
      setReal={setReal}
    />
  );

  return (
    <>
      <EncabezadoMovil
        sobretitulo="Asistente IA"
        titulo="Probar"
        bajada="Nada de esto se envía a nadie."
        accion={
          <button type="button" onClick={() => setAjustesMovil((v) => !v)} aria-expanded={ajustesMovil} aria-label="Ajustes de la simulación" className={M_BOTON_ICONO}>
            <Settings2 className="h-[18px] w-[18px]" aria-hidden />
          </button>
        }
      />
      <EncabezadoEscritorio
        sobretitulo="Asistente IA"
        titulo="Probar."
        bajada="Conversá con el asistente como si fueras un huésped. No se envía nada ni se guarda nada."
        acciones={
          <Link href="/bot" className={BOTON_CLARO}>
            <ArrowLeft className="h-4 w-4" aria-hidden />
            Agentes
          </Link>
        }
      />

      {ajustesMovil ? <div className="mb-3 lg:hidden">{ajustes}</div> : null}

      <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_380px] lg:items-start lg:gap-5">
        {/* Conversación */}
        <section aria-label="Conversación de prueba" className={`flex flex-col overflow-hidden rounded-[19px] border border-[#E9ECE3] bg-white ${TARJETA}`}>
          <header className="flex items-center gap-3 border-b border-[#E6E7E0] px-4 py-3 lg:px-5">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[#123A2A] text-[12px] font-semibold text-[#C6F36B]">NL</span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[14px] font-semibold text-[#141613]">{real ? nombreDe(real) : nombre || 'Huésped de prueba'}</p>
              <p className="truncate text-[11.5px] text-[#7C8176]">
                {enviando ? 'El asistente está escribiendo…' : `${NOMBRE_CANAL[canal]} · ${modo === 'flujo' ? 'ruteo automático' : `solo ${prompts.find((p) => p.agent_key === agente)?.display_name ?? agente}`}`}
              </p>
            </div>
            <button type="button" onClick={() => setBurbujas([])} disabled={!burbujas.length || enviando} aria-label="Empezar de nuevo" className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-full px-3 text-[12.5px] font-medium text-[#3D4238] ring-1 ring-inset ring-black/[0.08] hover:bg-[#F6F7F2] disabled:opacity-40 max-lg:min-h-11 max-sm:w-11 max-sm:px-0">
              <RotateCcw className="h-3.5 w-3.5" aria-hidden />
              <span className="max-sm:sr-only">Empezar de nuevo</span>
            </button>
          </header>

          <div className="min-h-[360px] flex-1 space-y-2.5 overflow-y-auto bg-[#F4F5EF] px-3.5 py-4 lg:h-[calc(100dvh-340px)] lg:min-h-[460px] lg:px-5" aria-live="polite">
            {burbujas.length === 0 ? (
              <div className="grid h-full min-h-[300px] place-items-center text-center">
                <div className="max-w-xs">
                  <span className="mx-auto mb-3 grid h-10 w-10 place-items-center rounded-xl bg-white text-[#7C8176]">
                    <Send className="h-4 w-4" aria-hidden />
                  </span>
                  <p className="text-[14px] font-semibold text-[#141613]">Escribí como si fueras un huésped</p>
                  <p className="mt-1 text-[12.5px] leading-relaxed text-[#7C8176]">
                    Probá en inglés, mandá un 👍, pedí hablar con una persona o elegí un contacto real para ver cómo lo atendería.
                  </p>
                </div>
              </div>
            ) : (
              burbujas.map((b, i) => <BurbujaChat key={i} b={b} />)
            )}
            {enviando ? (
              <div className="flex justify-start">
                <span className="inline-flex items-center gap-1 rounded-2xl rounded-bl-md bg-white px-3.5 py-3 shadow-[0_1px_1px_rgba(0,0,0,0.04)]">
                  {[0, 1, 2].map((n) => (
                    <span key={n} className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#A3A79C]" style={{ animationDelay: `${n * 0.15}s` }} />
                  ))}
                </span>
              </div>
            ) : null}
            <div ref={fin} />
          </div>

          {error ? (
            <div className="px-3.5 pt-3 lg:px-5">
              <ErrorCaja mensaje={error} />
            </div>
          ) : null}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              enviar();
            }}
            className="flex items-end gap-2 border-t border-[#E6E7E0] p-3 lg:px-5"
          >
            <label htmlFor="mensaje-prueba" className="sr-only">
              Mensaje del huésped
            </label>
            <textarea
              id="mensaje-prueba"
              value={entrada}
              onChange={(e) => setEntrada(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  enviar();
                }
              }}
              rows={1}
              placeholder="Mensaje del huésped…"
              className={`${CLASE_INPUT} max-h-32 min-h-11 resize-none`}
            />
            <button type="submit" disabled={!entrada.trim() || enviando} aria-label="Enviar mensaje de prueba" className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-[#141613] text-white transition hover:bg-black disabled:opacity-40">
              {enviando ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Send className="h-4 w-4" aria-hidden />}
            </button>
          </form>
        </section>

        <aside className="mt-3 space-y-3 lg:mt-0 lg:space-y-5">
          <div className="hidden lg:block">{ajustes}</div>
          <QueHizo r={ultimo} />
        </aside>
      </div>
    </>
  );
}

function BurbujaChat({ b }: { b: Burbuja }) {
  if (b.rol === 'nota') {
    return (
      <p className="mx-auto max-w-[85%] rounded-xl bg-white/70 px-3 py-2 text-center text-[12px] text-[#7C8176]">{b.texto}</p>
    );
  }
  const huesped = b.rol === 'user';
  const r = b.resultado;
  return (
    <div className={`flex ${huesped ? 'justify-end' : 'justify-start'}`}>
      <div
        className={`max-w-[85%] whitespace-pre-wrap break-words px-3.5 py-2.5 text-[14px] leading-snug shadow-[0_1px_1px_rgba(0,0,0,0.04)] lg:text-[13.5px] ${
          huesped ? 'rounded-2xl rounded-br-md bg-[#141613] text-white' : 'rounded-2xl rounded-bl-md bg-white text-[#141613]'
        }`}
      >
        {!huesped && r?.agente ? (
          <span className="mb-1 flex flex-wrap gap-1">
            <ChipEstado tono={r.agente === 'escalamiento' ? 'ambar' : 'gris'} className="h-5 px-2 text-[10.5px]">
              {NOMBRE_AGENTE[r.agente] ?? r.agente}
            </ChipEstado>
            {r.traspaso && r.agente !== 'escalamiento' ? (
              <ChipEstado tono="ambar" className="h-5 px-2 text-[10.5px]">
                Pasa al equipo
              </ChipEstado>
            ) : null}
          </span>
        ) : null}
        {b.texto}
      </div>
    </div>
  );
}

function Fila({ etiqueta, children }: { etiqueta: string; children: React.ReactNode }) {
  return (
    <div className="flex gap-3 py-2">
      <dt className="w-24 shrink-0 text-[12px] text-[#7C8176]">{etiqueta}</dt>
      <dd className="min-w-0 flex-1 text-[13px] text-[#141613]">{children}</dd>
    </div>
  );
}

function QueHizo({ r }: { r: Resultado | null }) {
  return (
    <section aria-labelledby="que-hizo" className={`rounded-[19px] border border-[#E9ECE3] bg-white p-[17px] lg:p-6 ${TARJETA}`}>
      <p className={`${M_ETIQUETA} ${ETIQUETA}`}>Último mensaje</p>
      <h2 id="que-hizo" className={`mt-1 ${M_TITULO} ${TITULO_TARJETA}`}>
        Qué haría el asistente
      </h2>
      {!r ? (
        <p className="mt-3 text-[12.5px] leading-relaxed text-[#7C8176]">Mandá un mensaje y acá vas a ver qué agente contestó, en qué idioma, y si pasaría la conversación al equipo.</p>
      ) : r.silencio ? (
        <p className="mt-3 text-[13px] text-[#3D4238]">No contestaría: es solo una reacción (un emoji o sticker) a un mensaje que no era una pregunta.</p>
      ) : r.noResponde ? (
        <p className="mt-3 text-[13px] text-[#3D4238]">{textoNoResponde(r.noResponde)}</p>
      ) : (
        <>
          <dl className="mt-2 divide-y divide-[#E6E7E0]">
            <Fila etiqueta="Agente">{NOMBRE_AGENTE[r.agente ?? ''] ?? r.agente}</Fila>
            <Fila etiqueta="Idioma">{r.idioma === 'en' ? 'Inglés' : r.idioma === 'es' ? 'Español' : 'Sin detectar (el del mensaje)'}</Fila>
            <Fila etiqueta="Reserva">{r.reserva ? 'Tiene reserva activa' : 'Sin reserva activa'}</Fila>
            <Fila etiqueta="Al equipo">
              {r.traspaso ? (
                <span className="space-y-1">
                  <span className="block font-medium">
                    Sí{r.traspaso.via === 'promesa' ? ' (lo prometió en la respuesta)' : r.traspaso.via === 'escalamiento' ? ' (pidió una persona)' : ''}
                  </span>
                  <span className="block text-[12px] text-[#7C8176]">
                    Avisaría en la campana y dejaría una tarea{r.pausaria ? '; el asistente se pausaría con esta persona.' : '; seguiría conversando.'}
                  </span>
                  {r.traspaso.resumen ? <span className="block text-[12px] text-[#3D4238]">«{r.traspaso.resumen}»</span> : null}
                </span>
              ) : (
                'No'
              )}
            </Fila>
            <Fila etiqueta="Consulta">
              {r.consulta ? `La registraría en Ventas directas: ${[r.consulta.interes, r.consulta.fechas, r.consulta.personas].filter(Boolean).join(' · ')}` : 'No'}
            </Fila>
            {r.uso ? (
              <Fila etiqueta="Tokens">
                <span className="tabular-nums">
                  {r.uso.entrada.toLocaleString('es-CR')} nuevos · {r.uso.cache_leidos.toLocaleString('es-CR')} de caché · {r.uso.salida.toLocaleString('es-CR')} de salida
                </span>
              </Fila>
            ) : null}
          </dl>
          {r.herramientas?.length ? (
            <div className="mt-3 rounded-2xl bg-[#F4F5EF] p-3">
              <p className="mb-1.5 flex items-center gap-1.5 text-[12px] font-medium text-[#3D4238]">
                <Wrench className="h-3.5 w-3.5" aria-hidden />
                Herramientas que usó
              </p>
              {r.herramientas.map((h, i) => (
                <pre key={i} className="whitespace-pre-wrap break-words font-mono text-[11px] leading-relaxed text-[#3D4238]">
                  {h.nombre}({JSON.stringify(h.entrada, null, 1)})
                </pre>
              ))}
            </div>
          ) : null}
          {r.error ? <p className="mt-3 text-[12px] text-[#B03A0B]">Claude falló: {r.error}</p> : null}
          {r.contexto ? (
            <details className="mt-3">
              <summary className="cursor-pointer select-none text-[12.5px] font-medium text-[#4D6E16]">Ver el contexto del CRM que recibió</summary>
              <pre className="mt-2 max-h-72 overflow-y-auto whitespace-pre-wrap break-words rounded-xl bg-[#F4F5EF] p-3 font-mono text-[11px] leading-relaxed text-[#3D4238]">{r.contexto}</pre>
            </details>
          ) : null}
        </>
      )}
    </section>
  );
}

function Ajustes(p: {
  prompts: PromptAgente[];
  modo: Modo;
  setModo: (m: Modo) => void;
  agente: string;
  setAgente: (a: string) => void;
  canal: Canal;
  setCanal: (c: Canal) => void;
  nombre: string;
  setNombre: (n: string) => void;
  tipo: TipoContacto;
  setTipo: (t: TipoContacto) => void;
  conReserva: boolean;
  setConReserva: (v: boolean) => void;
  real: ContactoReal | null;
  setReal: (c: ContactoReal | null) => void;
}) {
  const [usarReal, setUsarReal] = useState(!!p.real);
  return (
    <section aria-labelledby="ajustes-prueba" className={`rounded-[19px] border border-[#E9ECE3] bg-white p-[17px] lg:p-6 ${TARJETA}`}>
      <p className={`${M_ETIQUETA} ${ETIQUETA}`}>Simulación</p>
      <h2 id="ajustes-prueba" className={`mt-1 ${M_TITULO} ${TITULO_TARJETA}`}>
        Quién escribe y quién contesta
      </h2>

      <p className="mb-1.5 mt-4 text-[12px] font-medium text-[#7C8176]">Quién contesta</p>
      <SegmentoMovil
        etiqueta="Quién contesta"
        opciones={[
          { id: 'flujo', label: 'Como el bot real' },
          { id: 'aislado', label: 'Un agente' },
        ]}
        valor={p.modo}
        onCambiar={(v) => p.setModo(v as Modo)}
      />
      {p.modo === 'aislado' ? (
        <div role="group" aria-label="Agente" className={`mt-2 flex w-full flex-wrap ${SEGMENTO_CONTENEDOR}`}>
          {p.prompts.map((a) => (
            <button key={a.agent_key} type="button" aria-pressed={p.agente === a.agent_key} onClick={() => p.setAgente(a.agent_key)} className={`${segmento(p.agente === a.agent_key)} max-lg:min-h-10`}>
              {a.display_name}
            </button>
          ))}
        </div>
      ) : (
        <p className="mt-1.5 text-[11.5px] leading-snug text-[#A3A79C]">Pidió una persona → equipo; evento → agente de evento; reserva activa → Soporte; si no, Ventas.</p>
      )}

      <p className="mb-1.5 mt-4 text-[12px] font-medium text-[#7C8176]">Canal</p>
      <SegmentoMovil
        etiqueta="Canal"
        opciones={(Object.keys(NOMBRE_CANAL) as Canal[]).map((c) => ({ id: c, label: NOMBRE_CANAL[c] }))}
        valor={p.canal}
        onCambiar={(v) => p.setCanal(v as Canal)}
      />

      <p className="mb-1.5 mt-4 text-[12px] font-medium text-[#7C8176]">Quién escribe</p>
      <SegmentoMovil
        etiqueta="Quién escribe"
        opciones={[
          { id: 'inventado', label: 'Inventado' },
          { id: 'real', label: 'Un contacto real' },
        ]}
        valor={usarReal ? 'real' : 'inventado'}
        onCambiar={(v) => {
          setUsarReal(v === 'real');
          if (v !== 'real') p.setReal(null);
        }}
      />

      {usarReal ? (
        <BuscarContacto real={p.real} setReal={p.setReal} />
      ) : (
        <div className="mt-3 space-y-3">
          <Campo label="Nombre">
            <input value={p.nombre} onChange={(e) => p.setNombre(e.target.value)} className={CLASE_INPUT} />
          </Campo>
          <div>
            <p className="mb-1.5 text-[12px] font-medium text-[#7C8176]">Tipo</p>
            <div className="flex flex-wrap gap-1.5">
              {TIPOS.map((t) => (
                <button key={t.id} type="button" aria-pressed={p.tipo === t.id} onClick={() => p.setTipo(t.id)} className={`inline-flex min-h-9 items-center rounded-full px-3 text-[12.5px] font-medium transition max-lg:min-h-10 ${p.tipo === t.id ? 'bg-[#141613] text-white' : 'bg-white text-[#3D4238] ring-1 ring-inset ring-black/[0.08]'}`}>
                  {t.label}
                </button>
              ))}
            </div>
          </div>
          <label className="flex min-h-10 cursor-pointer items-center gap-2.5 text-[13px] text-[#141613]">
            <input type="checkbox" checked={p.conReserva} onChange={(e) => p.setConReserva(e.target.checked)} className="h-4 w-4 accent-[#141613]" />
            Tiene una reserva activa (está hospedado)
          </label>
        </div>
      )}
      <p className="mt-3 flex items-start gap-2 text-[11.5px] leading-snug text-[#A3A79C]">
        <Users className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
        Con un contacto real se usa su ficha, su reserva, su consulta abierta y las notas del equipo; la conversación es solo la de esta pantalla.
      </p>
    </section>
  );
}

function BuscarContacto({ real, setReal }: { real: ContactoReal | null; setReal: (c: ContactoReal | null) => void }) {
  const [q, setQ] = useState('');
  const [lista, setLista] = useState<ContactoReal[]>([]);
  const [buscando, setBuscando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (q.trim().length < 2) return;
    const t = window.setTimeout(async () => {
      setBuscando(true);
      setError(null);
      try {
        const r = await api<{ contactos: ContactoReal[] }>(`/api/bot/contactos?q=${encodeURIComponent(q.trim())}`);
        setLista(r.contactos);
      } catch (e) {
        setError(mensajeError(e, 'No se pudo buscar.'));
      } finally {
        setBuscando(false);
      }
    }, 300);
    return () => window.clearTimeout(t);
  }, [q]);

  if (real) {
    return (
      <div className="mt-3 flex items-center gap-3 rounded-2xl bg-[#F4F5EF] p-3">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-white text-[#7C8176]">
          <UserRound className="h-4 w-4" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13.5px] font-semibold text-[#141613]">{nombreDe(real)}</p>
          <div className="mt-0.5">
            <ChipTipo tipo={real.tipo} />
          </div>
        </div>
        <button type="button" onClick={() => setReal(null)} aria-label="Quitar el contacto" className="grid h-10 w-10 place-items-center rounded-full text-[#7C8176] hover:bg-white">
          <X className="h-4 w-4" aria-hidden />
        </button>
      </div>
    );
  }

  return (
    <div className="mt-3">
      <label className="flex min-h-11 items-center gap-2 rounded-xl border border-[#E6E7E0] bg-white px-3 focus-within:border-[#141613]/40">
        <Search className="h-4 w-4 shrink-0 text-[#A3A79C]" aria-hidden />
        <span className="sr-only">Buscar contacto</span>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nombre, teléfono, correo o empresa" className="w-full bg-transparent py-2 text-base text-[#141613] placeholder:text-[#A3A79C] focus:outline-none lg:text-sm" />
        {buscando ? <Loader2 className="h-4 w-4 animate-spin text-[#A3A79C]" aria-hidden /> : null}
      </label>
      {error ? <p className="mt-2 text-[12px] text-[#B03A0B]">{error}</p> : null}
      {q.trim().length >= 2 && lista.length ? (
        <ul className="mt-2 divide-y divide-[#E6E7E0] rounded-xl border border-[#E6E7E0]">
          {lista.map((c) => (
            <li key={c.id}>
              <button type="button" onClick={() => setReal(c)} className="flex min-h-11 w-full items-center gap-2 px-3 py-2 text-left hover:bg-[#F6F7F2]">
                <span className="min-w-0 flex-1 truncate text-[13px] text-[#141613]">{nombreDe(c)}</span>
                <ChipTipo tipo={c.tipo} />
              </button>
            </li>
          ))}
        </ul>
      ) : q.trim().length >= 2 && !buscando ? (
        <p className="mt-2 text-[12px] text-[#A3A79C]">Sin resultados.</p>
      ) : null}
    </div>
  );
}
