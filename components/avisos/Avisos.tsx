'use client';

import { useState, type FormEvent, type ReactNode } from 'react';
import Link from 'next/link';
import { ArrowRight, Loader2, Phone, Plus, Send, Trash2 } from 'lucide-react';
import { AvisoFlotante, CLASE_INPUT, api, fechaRelativa, formatoTelefono, mensajeError, useAviso, type DatosAviso } from '@/components/panel/comun';
import { EncabezadoEscritorio, EncabezadoMovil, ETIQUETA, TARJETA, TITULO_TARJETA } from '@/components/panel/disenio';
import { AvatarPersona } from '@/components/contactos/piezas';
import { Interruptor } from '@/components/bot/Interruptor';
import type { NumeroAviso } from '@/lib/bot/avisos';

// Sistema → Avisos: a qué teléfonos les llega el WhatsApp cuando el asistente pasa una
// conversación al equipo. Dos fuentes: las personas de Usuarios (su interruptor es
// equipo.recibe_avisos, el mismo de la pantalla Usuarios) y números sueltos con un nombre
// (Recepción, un celular de guardia…) en el ajuste avisos_equipo.numeros.

export interface PersonaAvisos {
  id: string;
  nombre: string;
  telefono: string | null;
  email: string | null;
  color: string | null;
  recibe_avisos: boolean;
}

export interface AvisoReciente {
  id: string;
  fecha: string;
  contactoId: string | null;
  nombre: string;
  motivo: string | null;
  urgente: boolean;
  /** Teléfonos a los que salió el WhatsApp; null en los traspasos de antes de los avisos. */
  avisados: string[] | null;
  omitido: string | null;
}

const PLANTILLA: Record<string, { texto: string; clase: string }> = {
  APPROVED: { texto: 'Plantilla aprobada por Meta: los avisos salen.', clase: 'bg-[#EEF6E4] text-[#2F5A14]' },
  PENDING: { texto: 'Meta está revisando la plantilla del aviso. Hasta que la apruebe, el aviso queda solo en la campana del panel.', clase: 'bg-[#FFF6DD] text-[#7A5A00]' },
  REJECTED: { texto: 'Meta rechazó la plantilla del aviso: hay que crear otra. Mientras tanto, el aviso queda solo en la campana.', clase: 'bg-[#FDECEC] text-[#8A1F1F]' },
  PAUSED: { texto: 'Meta pausó la plantilla del aviso. Mientras tanto, el aviso queda solo en la campana.', clase: 'bg-[#FDECEC] text-[#8A1F1F]' },
};

/** Mismo número con o sin +506, espacios o guiones (para comparar en pantalla; el servidor normaliza). */
const clave = (t: string | null | undefined) => (t ?? '').replace(/\D/g, '').slice(-8);

const TARJETA_AVISOS = `rounded-[19px] border border-[#E9ECE3] bg-white p-[17px] lg:p-6 ${TARJETA}`;
const BOTON_FILA =
  'inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full px-3 text-[12.5px] font-medium text-[#3D4238] ring-1 ring-inset ring-black/[0.08] transition hover:bg-[#F6F7F2] disabled:opacity-50 max-lg:h-11';

function textoOmitido(r: AvisoReciente): string {
  if (r.avisados === null && !r.omitido) return 'Solo en la campana (antes de los avisos por WhatsApp).';
  switch (r.omitido) {
    case 'ya_avisado':
      return 'No se repitió: ya se había avisado por esta persona.';
    case 'sin_numeros':
      return 'No le llegó a nadie: no había números encendidos.';
    case 'plantilla_pending':
      return 'No salió: la plantilla estaba en revisión de Meta.';
    default:
      return 'No salió el WhatsApp.';
  }
}

export default function Avisos({
  equipo,
  numeros,
  correoEncendido,
  plantilla,
  correo,
  recientes,
}: {
  equipo: PersonaAvisos[];
  numeros: NumeroAviso[];
  correoEncendido: boolean;
  plantilla: string | null;
  /** Desde dónde saldría un correo; null si no hay ninguno configurado. */
  correo: string | null;
  recientes: AvisoReciente[];
}) {
  const { crear } = useAviso();
  const [aviso, setAviso] = useState<DatosAviso | null>(null);
  const [personas, setPersonas] = useState(equipo);
  const [lista, setLista] = useState(numeros);
  const [correoOn, setCorreoOn] = useState(correoEncendido);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [probando, setProbando] = useState<string | null>(null);
  const [nuevo, setNuevo] = useState({ nombre: '', telefono: '' });
  const [errorNuevo, setErrorNuevo] = useState<string | null>(null);

  const conTelefono = personas.filter((p) => p.telefono);
  const sinTelefono = personas.filter((p) => !p.telefono);
  const encendidos = conTelefono.filter((p) => p.recibe_avisos).length + lista.filter((n) => n.activo).length;
  const correosAviso = personas.filter((p) => p.recibe_avisos && p.email).map((p) => p.email as string);
  const bajada = encendidos
    ? `A ${encendidos} ${encendidos === 1 ? 'número le llega' : 'números les llega'} un WhatsApp cuando el asistente pasa una conversación al equipo.`
    : 'Hoy no le llega el WhatsApp a nadie: encendé al menos un número.';
  const estado = plantilla ? PLANTILLA[plantilla] : null;

  const nombrePorTelefono = new Map<string, string>([...lista.map((n) => [clave(n.telefono), n.nombre] as const), ...conTelefono.map((p) => [clave(p.telefono), p.nombre.split(' ')[0]] as const)]);

  const mostrar = (texto: string, error = false) => setAviso(crear(texto, error ? { tono: 'error' } : {}));

  async function alternarPersona(p: PersonaAvisos, v: boolean) {
    setOcupado(p.id);
    try {
      await api(`/api/equipo/${p.id}`, { method: 'PATCH', body: { recibe_avisos: v } });
      setPersonas((xs) => xs.map((x) => (x.id === p.id ? { ...x, recibe_avisos: v } : x)));
      mostrar(v ? `A ${p.nombre} le van a llegar los avisos.` : `${p.nombre} ya no recibe los avisos.`);
    } catch (e) {
      mostrar(mensajeError(e, 'No se pudo guardar.'), true);
    } finally {
      setOcupado(null);
    }
  }

  async function guardarNumeros(nueva: NumeroAviso[], texto: string, id: string): Promise<boolean> {
    setOcupado(id);
    try {
      const r = await api<{ numeros: NumeroAviso[] }>('/api/bot/avisos', { method: 'PUT', body: { numeros: nueva } });
      setLista(r.numeros);
      mostrar(texto);
      return true;
    } catch (e) {
      mostrar(mensajeError(e, 'No se pudo guardar.'), true);
      return false;
    } finally {
      setOcupado(null);
    }
  }

  async function agregar(e: FormEvent) {
    e.preventDefault();
    setErrorNuevo(null);
    const nombre = nuevo.nombre.trim();
    const telefono = nuevo.telefono.trim();
    if (!nombre || !telefono) {
      setErrorNuevo('Escribí un nombre y un teléfono.');
      return;
    }
    const k = clave(telefono);
    const persona = conTelefono.find((p) => clave(p.telefono) === k);
    if (persona) {
      setErrorNuevo(`Ese número es de ${persona.nombre}: encendé su interruptor arriba.`);
      return;
    }
    if (lista.some((n) => clave(n.telefono) === k)) {
      setErrorNuevo('Ese número ya está en la lista.');
      return;
    }
    const ok = await guardarNumeros([...lista, { id: '', nombre, telefono, activo: true }], `Listo: a ${nombre} le van a llegar los avisos.`, 'nuevo');
    if (ok) setNuevo({ nombre: '', telefono: '' });
  }

  async function probar(telefono: string, nombre: string) {
    setProbando(telefono);
    try {
      await api('/api/bot/avisos/prueba', { method: 'POST', body: { telefono } });
      mostrar(`Aviso de prueba enviado a ${nombre}. Tiene que llegar en menos de un minuto.`);
    } catch (e) {
      mostrar(mensajeError(e, 'No se pudo enviar la prueba.'), true);
    } finally {
      setProbando(null);
    }
  }

  async function alternarCorreo(v: boolean) {
    setOcupado('correo');
    try {
      await api('/api/bot/config', { method: 'PATCH', body: { avisos_por_correo: v } });
      setCorreoOn(v);
      mostrar(v ? 'El aviso también sale por correo.' : 'El aviso ya no sale por correo.');
    } catch (e) {
      mostrar(mensajeError(e, 'No se pudo guardar.'), true);
    } finally {
      setOcupado(null);
    }
  }

  const botonProbar = (telefono: string, nombre: string, encendido: boolean) => (
    <button
      type="button"
      onClick={() => probar(telefono, nombre)}
      disabled={!!probando || !encendido}
      title={encendido ? 'Manda un aviso de prueba a este número' : 'Encendelo para poder probar'}
      className={BOTON_FILA}
    >
      {probando === telefono ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <Send className="h-3.5 w-3.5" aria-hidden />}
      Probar
    </button>
  );

  return (
    <div className="space-y-4 lg:space-y-5 lg:pb-8">
      <EncabezadoEscritorio sobretitulo="Sistema · Asistente IA" titulo="Avisos" bajada={bajada} />
      <EncabezadoMovil sobretitulo="Sistema" titulo="Avisos" bajada={bajada} className="!mb-4" />

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start lg:gap-5">
        <section aria-labelledby="titulo-whatsapp" className={TARJETA_AVISOS}>
          <p className={`text-[10px] font-semibold uppercase tracking-[0.14em] text-[#6F7568] ${ETIQUETA}`}>WhatsApp</p>
          <h2 id="titulo-whatsapp" className={`mt-1 text-[16px] font-semibold tracking-[-0.02em] text-[#151914] ${TITULO_TARJETA}`}>
            A quién le llega el aviso
          </h2>
          <p className="mt-1.5 text-[12.5px] leading-relaxed text-[#6F7568] lg:text-[13px]">
            Cuando el asistente le dice a alguien que el equipo lo va a contactar, sale un WhatsApp desde la línea del lodge a cada número encendido: quién es, por qué canal escribió, el
            motivo y el enlace a la conversación. Llega una sola vez por tema.
          </p>
          {estado ? (
            <p className={`mt-3 rounded-[12px] px-3 py-2 text-[12px] leading-snug ${estado.clase}`}>{estado.texto}</p>
          ) : (
            <p className="mt-3 rounded-[12px] bg-[#F4F5F0] px-3 py-2 text-[12px] leading-snug text-[#5A5F55]">
              No se pudo revisar la plantilla del aviso en este momento. Si no está aprobada, el aviso queda solo en la campana del panel.
            </p>
          )}

          <Grupo titulo="Personas de Usuarios">
            {conTelefono.map((p) => (
              <Fila
                key={p.id}
                icono={<AvatarPersona nombre={p.nombre} color={p.color} tam={36} />}
                titulo={p.nombre}
                detalle={formatoTelefono(p.telefono)}
                acciones={
                  <>
                    {botonProbar(p.telefono as string, p.nombre, p.recibe_avisos)}
                    <Interruptor encendido={p.recibe_avisos} ocupado={ocupado === p.id} etiqueta={`Avisarle a ${p.nombre}`} onCambiar={(v) => alternarPersona(p, v)} />
                  </>
                }
              />
            ))}
          </Grupo>
          {sinTelefono.length ? (
            <p className="mt-2 text-[12px] leading-snug text-[#7C8176]">
              Sin teléfono: {sinTelefono.map((p) => p.nombre).join(', ')}. Para poder avisarles, agregales el teléfono en{' '}
              <Link href="/usuarios" className="font-medium text-[#4D6E16] hover:underline">
                Usuarios
              </Link>
              .
            </p>
          ) : null}

          <Grupo titulo="Otros números">
            {lista.length ? (
              lista.map((n) => (
                <Fila
                  key={n.id}
                  icono={
                    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[#F4F5EF] text-[#4D6E16]">
                      <Phone className="h-4 w-4" aria-hidden />
                    </span>
                  }
                  titulo={n.nombre}
                  detalle={formatoTelefono(n.telefono)}
                  acciones={
                    <>
                      {botonProbar(n.telefono, n.nombre, n.activo)}
                      <Interruptor
                        encendido={n.activo}
                        ocupado={ocupado === n.id}
                        etiqueta={`Avisarle a ${n.nombre}`}
                        onCambiar={(v) =>
                          guardarNumeros(
                            lista.map((x) => (x.id === n.id ? { ...x, activo: v } : x)),
                            v ? `A ${n.nombre} le van a llegar los avisos.` : `${n.nombre} ya no recibe los avisos.`,
                            n.id,
                          )
                        }
                      />
                      <button
                        type="button"
                        onClick={() => guardarNumeros(lista.filter((x) => x.id !== n.id), `Se quitó ${n.nombre} de la lista.`, n.id)}
                        disabled={ocupado === n.id}
                        aria-label={`Quitar ${n.nombre}`}
                        title="Quitar de la lista"
                        className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-[#7C8176] transition hover:bg-[#FDECEC] hover:text-[#8A1F1F] disabled:opacity-50 max-lg:h-11 max-lg:w-11"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden />
                      </button>
                    </>
                  }
                />
              ))
            ) : (
              <li className="py-3 text-[12.5px] text-[#7C8176]">Todavía no hay. Sumá el teléfono de Recepción o un celular de guardia.</li>
            )}
          </Grupo>

          <form onSubmit={agregar} className="mt-4 rounded-[14px] bg-[#F6F7F2] p-3 lg:p-4" noValidate>
            <p className="text-[13px] font-medium text-[#141613]">Agregar un número</p>
            <div className="mt-2 grid gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]">
              <label className="block min-w-0">
                <span className="sr-only">Nombre</span>
                <input
                  value={nuevo.nombre}
                  onChange={(e) => setNuevo((x) => ({ ...x, nombre: e.target.value }))}
                  placeholder="Nombre (por ejemplo, Recepción)"
                  maxLength={60}
                  autoComplete="off"
                  className={CLASE_INPUT}
                />
              </label>
              <label className="block min-w-0">
                <span className="sr-only">Teléfono</span>
                <input
                  value={nuevo.telefono}
                  onChange={(e) => setNuevo((x) => ({ ...x, telefono: e.target.value }))}
                  placeholder="Teléfono (+506 8888 8888)"
                  type="tel"
                  inputMode="tel"
                  autoComplete="off"
                  className={CLASE_INPUT}
                />
              </label>
              <button
                type="submit"
                disabled={ocupado === 'nuevo'}
                className="inline-flex h-10 items-center justify-center gap-1.5 rounded-full bg-[#141613] px-4 text-sm font-medium text-white transition hover:bg-black disabled:opacity-50 max-lg:min-h-11"
              >
                {ocupado === 'nuevo' ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Plus className="h-4 w-4" aria-hidden />}
                Agregar
              </button>
            </div>
            {errorNuevo ? (
              <p role="alert" className="mt-2 text-[12px] text-[#8A1F1F]">
                {errorNuevo}
              </p>
            ) : (
              <p className="mt-2 text-[11.5px] text-[#7C8176]">Si es de Costa Rica, alcanzan los 8 dígitos. Queda encendido: probalo con «Probar».</p>
            )}
          </form>
        </section>

        <div className="space-y-4 lg:space-y-5">
          <section aria-labelledby="titulo-correo" className={TARJETA_AVISOS}>
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className={`text-[10px] font-semibold uppercase tracking-[0.14em] text-[#6F7568] ${ETIQUETA}`}>Correo</p>
                <h2 id="titulo-correo" className={`mt-1 text-[15px] font-semibold tracking-[-0.01em] text-[#151914] ${TITULO_TARJETA}`}>
                  Avisar también por correo
                </h2>
              </div>
              <Interruptor encendido={correoOn} ocupado={ocupado === 'correo'} etiqueta="Avisar también por correo" onCambiar={alternarCorreo} />
            </div>
            <p className="mt-2 text-[12.5px] leading-relaxed text-[#6F7568]">
              {correosAviso.length
                ? `Le llega a quien tiene el aviso encendido y correo en Usuarios: ${correosAviso.join(', ')}.`
                : 'Le llega a quien tiene el aviso encendido y correo en Usuarios. Hoy nadie cumple las dos cosas.'}
            </p>
            {correo ? (
              <p className="mt-2 text-[12px] text-[#7C8176]">Sale desde {correo}.</p>
            ) : (
              <p className="mt-2 rounded-[12px] bg-[#FFF6DD] px-3 py-2 text-[12px] leading-snug text-[#7A5A00]">
                Todavía no hay un correo configurado para enviar: aunque esté encendido, el aviso por correo no sale.
              </p>
            )}
          </section>

          <section aria-labelledby="titulo-recientes" className={TARJETA_AVISOS}>
            <p className={`text-[10px] font-semibold uppercase tracking-[0.14em] text-[#6F7568] ${ETIQUETA}`}>Historial</p>
            <h2 id="titulo-recientes" className={`mt-1 text-[15px] font-semibold tracking-[-0.01em] text-[#151914] ${TITULO_TARJETA}`}>
              Últimos avisos
            </h2>
            {recientes.length ? (
              <ul className="mt-2 divide-y divide-[#E9ECE3]">
                {recientes.map((r) => (
                  <li key={r.id} className="py-2.5">
                    <div className="flex items-baseline justify-between gap-2">
                      {r.contactoId ? (
                        <Link href={`/bandeja/${r.contactoId}`} className="min-w-0 truncate text-[13px] font-medium text-[#141613] hover:underline">
                          {r.nombre}
                        </Link>
                      ) : (
                        <span className="min-w-0 truncate text-[13px] font-medium text-[#141613]">{r.nombre}</span>
                      )}
                      <span className="shrink-0 text-[11.5px] text-[#A3A79C]">{fechaRelativa(r.fecha)}</span>
                    </div>
                    {r.motivo ? (
                      <p className="mt-0.5 text-[12px] text-[#6F7568]">
                        {r.urgente ? 'Urgente · ' : ''}
                        {r.motivo.charAt(0).toUpperCase() + r.motivo.slice(1)}
                      </p>
                    ) : null}
                    {r.avisados?.length ? (
                      <p className="mt-0.5 text-[12px] text-[#2F5A14]">WhatsApp a {r.avisados.map((t) => nombrePorTelefono.get(clave(t)) ?? formatoTelefono(t)).join(', ')}</p>
                    ) : (
                      <p className="mt-0.5 text-[12px] text-[#A3A79C]">{textoOmitido(r)}</p>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-2 text-[12.5px] text-[#7C8176]">Todavía no hubo conversaciones pasadas al equipo.</p>
            )}
            <Link href="/bot" className="mt-2 inline-flex min-h-10 items-center gap-1 text-[12.5px] font-medium text-[#4D6E16] hover:underline">
              Ajustes del asistente
              <ArrowRight className="h-3.5 w-3.5" aria-hidden />
            </Link>
          </section>
        </div>
      </div>

      <AvisoFlotante aviso={aviso} onCerrar={() => setAviso(null)} />
    </div>
  );
}

function Grupo({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <div className="mt-5">
      <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#7C8176]">{titulo}</p>
      <ul className="mt-1 divide-y divide-[#E9ECE3]">{children}</ul>
    </div>
  );
}

function Fila({ icono, titulo, detalle, acciones }: { icono: ReactNode; titulo: string; detalle: string; acciones: ReactNode }) {
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3">
      <div className="flex min-w-0 flex-1 basis-48 items-center gap-3">
        {icono}
        <div className="min-w-0">
          <p className="truncate text-[13.5px] font-medium text-[#141613]">{titulo}</p>
          <p className="truncate text-[12px] tabular-nums text-[#7C8176]">{detalle}</p>
        </div>
      </div>
      <div className="ml-auto flex shrink-0 items-center gap-1.5">{acciones}</div>
    </li>
  );
}
