'use client';

import { useState, useTransition, type FormEvent, type ReactNode } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Bell, Loader2, Mail, Pencil, Send, UserPlus } from 'lucide-react';
import { AvisoFlotante, CLASE_BOTON_PRIMARIO, CLASE_BOTON_SECUNDARIO, CLASE_INPUT, Campo, Hoja, api, fechaRelativa, formatoTelefono, mensajeError, useAviso, type DatosAviso } from '@/components/panel/comun';
import {
  BOTON_OSCURO,
  ChipEstado,
  ETIQUETA,
  EncabezadoEscritorio,
  EncabezadoMovil,
  LG_BOTON_FILA,
  M_BOTON_ICONO,
  M_ETIQUETA,
  M_NOTA,
  M_PANEL,
  TARJETA,
  type Tono,
} from '@/components/panel/disenio';
import type { Equipo } from '@/lib/crm/tipos';
import type { PersonaUsuarios } from '@/lib/contactos/equipo';
import { AvatarPersona } from '@/components/contactos/piezas';

// Usuarios: el equipo del lodge (tabla equipo). Cada persona puede tener o no usuario
// del panel; las que vinieron de GHL aparecen igual como responsables y autores del
// historial. "Invitar al panel" manda un correo real de Supabase y SOLO sale del botón
// (con confirmación). Portado de UsersManager de EcoViva.

const ROLES: { id: Equipo['rol']; label: string; ayuda: string }[] = [
  { id: 'admin', label: 'Admin', ayuda: 'Ve y cambia todo, incluido el equipo.' },
  { id: 'agente', label: 'Agente', ayuda: 'Atiende la bandeja y los contactos.' },
  { id: 'solo_lectura', label: 'Solo lectura', ayuda: 'Ve el panel sin cambiar nada.' },
];
const ROL_LABEL = Object.fromEntries(ROLES.map((r) => [r.id, r.label])) as Record<Equipo['rol'], string>;

const COLORES = ['#C6F36B', '#E7F0F6', '#FDF1DC', '#FCEAE2', '#F3E8FD', '#E3F4EF', '#E8EEFC', '#F0F1EC'];

function acceso(p: PersonaUsuarios): { texto: string; tono: Tono; detalle: string } {
  if (!p.activo) return { texto: 'Inactiva', tono: 'gris', detalle: 'No aparece para asignar' };
  if (p.auth_user_id) {
    return p.ultimo_ingreso
      ? { texto: 'Con acceso', tono: 'lima', detalle: `Entró ${fechaRelativa(p.ultimo_ingreso)}` }
      : { texto: 'Invitada', tono: 'ambar', detalle: 'Todavía no entró' };
  }
  if (p.cuenta_sin_enlazar) return { texto: 'Cuenta sin enlazar', tono: 'cielo', detalle: 'Ya tiene usuario con ese correo' };
  return { texto: 'Sin acceso', tono: 'gris', detalle: p.email ? 'Se puede invitar' : 'Falta el correo' };
}

const numero = new Intl.NumberFormat('es-CR');

export default function Usuarios({ personas, yoId, yoEmail }: { personas: PersonaUsuarios[]; yoId: string; yoEmail: string }) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const { crear } = useAviso();
  const [aviso, setAviso] = useState<DatosAviso | null>(null);
  const [editando, setEditando] = useState<PersonaUsuarios | 'nueva' | null>(null);
  const [invitando, setInvitando] = useState<PersonaUsuarios | null>(null);
  const [ocupados, setOcupados] = useState<ReadonlySet<string>>(() => new Set());

  const conAcceso = personas.filter((p) => p.auth_user_id).length;
  const avisos = personas.filter((p) => p.recibe_avisos && p.activo).length;
  const activas = personas.filter((p) => p.activo).length;
  const bajada = `${numero.format(activas)} ${activas === 1 ? 'persona activa' : 'personas activas'} · ${numero.format(conAcceso)} con acceso al panel · ${
    avisos ? `${numero.format(avisos)} ${avisos === 1 ? 'recibe' : 'reciben'} los avisos del bot` : 'nadie recibe los avisos del bot'
  }`;
  const esYo = (p: PersonaUsuarios) => p.auth_user_id === yoId || (!!p.email && p.email.toLowerCase() === yoEmail.toLowerCase());

  function refrescar(texto: string) {
    setAviso(crear(texto));
    startTransition(() => router.refresh());
  }

  async function alternar(p: PersonaUsuarios, campo: 'recibe_avisos' | 'activo') {
    if (ocupados.has(p.id)) return;
    setOcupados((s) => new Set(s).add(p.id));
    try {
      await api(`/api/equipo/${p.id}`, { method: 'PATCH', body: { [campo]: !p[campo] } });
      refrescar(
        campo === 'recibe_avisos'
          ? !p.recibe_avisos
            ? `${p.nombre} recibe los avisos del bot.`
            : `${p.nombre} ya no recibe los avisos del bot.`
          : !p.activo
            ? `${p.nombre} está activa otra vez.`
            : `${p.nombre} quedó inactiva.`,
      );
    } catch (e) {
      setAviso(crear(mensajeError(e, 'No se pudo guardar.'), { tono: 'error' }));
    } finally {
      setOcupados((s) => {
        const n = new Set(s);
        n.delete(p.id);
        return n;
      });
    }
  }

  return (
    <div className="space-y-4 lg:space-y-5 lg:pb-8">
      <EncabezadoEscritorio
        sobretitulo="Sistema · Accesos"
        titulo="Usuarios"
        bajada={bajada}
        acciones={
          <button type="button" onClick={() => setEditando('nueva')} className={BOTON_OSCURO}>
            <UserPlus className="h-4 w-4" aria-hidden />
            Agregar persona
          </button>
        }
      />
      <EncabezadoMovil
        sobretitulo="Sistema"
        titulo="Usuarios"
        bajada={bajada}
        accion={
          <button type="button" onClick={() => setEditando('nueva')} aria-label="Agregar persona" className={M_BOTON_ICONO}>
            <UserPlus className="h-[19px] w-[19px]" strokeWidth={1.7} aria-hidden />
          </button>
        }
        className="!mb-4"
      />

      {/* ── Escritorio: tabla ── */}
      <section aria-label="Equipo" className={`hidden overflow-hidden border lg:block ${TARJETA}`}>
        <table className="w-full text-left text-[13px]">
          <thead className="border-b border-[#EEEFE9]">
            <tr>
              <th className={`px-5 py-3.5 font-medium ${ETIQUETA}`}>Persona</th>
              <th className={`px-3 py-3.5 font-medium ${ETIQUETA}`}>Rol</th>
              <th className={`px-3 py-3.5 font-medium ${ETIQUETA}`}>Acceso al panel</th>
              <th className={`hidden px-3 py-3.5 font-medium xl:table-cell ${ETIQUETA}`}>Contactos</th>
              <th className={`px-3 py-3.5 font-medium ${ETIQUETA}`}>Avisos del bot</th>
              <th className={`px-3 py-3.5 font-medium ${ETIQUETA}`}>Activa</th>
              <th className={`px-5 py-3.5 text-right font-medium ${ETIQUETA}`}>Acciones</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#F0F1EC]">
            {personas.map((p) => {
              const a = acceso(p);
              const ocupado = ocupados.has(p.id);
              return (
                <tr key={p.id} className={`hover:bg-[#FAFBF7] ${p.activo ? '' : 'opacity-60'}`}>
                  <td className="px-5 py-3.5">
                    <div className="flex items-center gap-3">
                      <AvatarPersona nombre={p.nombre} color={p.color} tam={40} />
                      <div className="min-w-0">
                        <p className="flex items-center gap-2 font-medium text-[#141613]">
                          <span className="truncate">{p.nombre}</span>
                          {esYo(p) ? <span className="rounded-full bg-[#141613] px-2 py-0.5 text-[10.5px] font-semibold text-white">Vos</span> : null}
                        </p>
                        <p className="truncate text-[12.5px] text-[#7C8176]">{[p.email, formatoTelefono(p.telefono)].filter(Boolean).join(' · ') || 'Sin correo ni teléfono'}</p>
                      </div>
                    </div>
                  </td>
                  <td className="px-3 py-3.5 text-[#3D4238]">{ROL_LABEL[p.rol]}</td>
                  <td className="px-3 py-3.5">
                    <ChipEstado tono={a.tono}>{a.texto}</ChipEstado>
                    <p className="mt-1 text-[12px] text-[#A3A79C]">{a.detalle}</p>
                  </td>
                  <td className="hidden px-3 py-3.5 tabular-nums text-[#3D4238] xl:table-cell">{p.contactos_asignados ? numero.format(p.contactos_asignados) : <span className="text-[#A3A79C]">—</span>}</td>
                  <td className="px-3 py-3.5">
                    <Interruptor activo={p.recibe_avisos} ocupado={ocupado} etiqueta={`${p.nombre} recibe los avisos del bot`} onCambiar={() => alternar(p, 'recibe_avisos')} />
                  </td>
                  <td className="px-3 py-3.5">
                    <Interruptor activo={p.activo} ocupado={ocupado} etiqueta={`${p.nombre} está activa`} onCambiar={() => alternar(p, 'activo')} />
                  </td>
                  <td className="px-5 py-3.5">
                    <div className="flex justify-end gap-2">
                      {!p.auth_user_id && p.activo && p.email ? (
                        <button type="button" onClick={() => setInvitando(p)} className={`${LG_BOTON_FILA} inline-flex items-center gap-1.5 whitespace-nowrap`}>
                          <Send className="h-3.5 w-3.5" aria-hidden />
                          {p.cuenta_sin_enlazar ? 'Enlazar cuenta' : 'Invitar al panel'}
                        </button>
                      ) : null}
                      <button type="button" onClick={() => setEditando(p)} className={`${LG_BOTON_FILA} inline-flex items-center gap-1.5`}>
                        <Pencil className="h-3.5 w-3.5" aria-hidden />
                        Editar
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>
      <p className="hidden px-1 text-[12.5px] text-[#A3A79C] lg:block">
        Quien no tiene acceso igual aparece como responsable y como autor en el historial (vienen de GHL). Los mensajes que llegan desde el teléfono de alguien del equipo no se tratan como de un cliente.
        «Avisos del bot» manda un WhatsApp a esa persona cuando el asistente pasa una conversación; para sumar un número que no es de una persona (Recepción), andá a{' '}
        <Link href="/avisos" className="font-medium text-[#4D6E16] hover:underline">
          Avisos
        </Link>
        .
      </p>

      {/* ── Teléfono: una tarjeta por persona ── */}
      <ul className="space-y-2.5 lg:hidden" aria-label="Equipo">
        {personas.map((p) => {
          const a = acceso(p);
          const ocupado = ocupados.has(p.id);
          return (
            <li key={p.id} className={`${M_PANEL} ${p.activo ? '' : 'opacity-70'}`}>
              <div className="flex items-start gap-3">
                <AvatarPersona nombre={p.nombre} color={p.color} tam={40} />
                <div className="min-w-0 flex-1">
                  <p className="flex min-w-0 items-center gap-1.5">
                    <span className="min-w-0 text-[14px] font-semibold leading-snug tracking-[-0.01em] text-[#151914] [overflow-wrap:anywhere]">{p.nombre}</span>
                    {esYo(p) ? <span className="shrink-0 rounded-md bg-[#141813] px-1.5 py-0.5 text-[10px] font-semibold leading-none text-white">Vos</span> : null}
                  </p>
                  <p className="mt-0.5 text-[12px] text-[#6F7568] [overflow-wrap:anywhere]">{p.email ?? 'Sin correo'}</p>
                </div>
                <ChipEstado tono={a.tono} className="!h-[22px] !px-2 !text-[11px]">
                  {a.texto}
                </ChipEstado>
              </div>
              <dl className="mt-3.5 grid grid-cols-2 gap-x-3 gap-y-1 border-t border-[#E9ECE3] pt-3 text-[12px]">
                <div className="min-w-0">
                  <dt className="text-[#6F7568]">Rol</dt>
                  <dd className="mt-0.5 font-medium text-[#151914]">{ROL_LABEL[p.rol]}</dd>
                </div>
                <div className="min-w-0">
                  <dt className="text-[#6F7568]">Acceso</dt>
                  <dd className="mt-0.5 font-medium text-[#151914]">{a.detalle}</dd>
                </div>
              </dl>
              <div className="mt-3 flex items-center justify-between gap-3 border-t border-[#E9ECE3] pt-2">
                <span className="flex items-center gap-2 text-[12.5px] text-[#3D4238]">
                  <Bell className="h-4 w-4 text-[#6F7568]" aria-hidden />
                  Avisos del bot
                </span>
                <Interruptor activo={p.recibe_avisos} ocupado={ocupado} etiqueta={`${p.nombre} recibe los avisos del bot`} onCambiar={() => alternar(p, 'recibe_avisos')} />
              </div>
              <div className="mt-2 flex gap-2">
                <button type="button" onClick={() => setEditando(p)} className={M_ACCION}>
                  <Pencil className="h-4 w-4" aria-hidden />
                  Editar
                </button>
                {!p.auth_user_id && p.activo && p.email ? (
                  <button type="button" onClick={() => setInvitando(p)} className={M_ACCION}>
                    <Send className="h-4 w-4" aria-hidden />
                    {p.cuenta_sin_enlazar ? 'Enlazar' : 'Invitar'}
                  </button>
                ) : null}
              </div>
            </li>
          );
        })}
      </ul>
      <p className={`px-1 lg:hidden ${M_NOTA}`}>Quien no tiene acceso igual aparece como responsable y autor en el historial.</p>

      <HojaPersona
        persona={editando}
        onCerrar={() => setEditando(null)}
        onGuardada={(texto) => {
          setEditando(null);
          refrescar(texto);
        }}
      />
      <HojaInvitar
        persona={invitando}
        onCerrar={() => setInvitando(null)}
        onHecho={(texto) => {
          setInvitando(null);
          refrescar(texto);
        }}
      />
      <AvisoFlotante aviso={aviso} onCerrar={() => setAviso(null)} />
    </div>
  );
}

const M_ACCION =
  'inline-flex min-h-11 min-w-0 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-[13px] border border-[#E9ECE3] bg-[#F4F5EF] px-2.5 text-[12.5px] font-medium text-[#151914] transition active:bg-[#ECEEE6] disabled:opacity-40';

function Interruptor({ activo, ocupado, etiqueta, onCambiar }: { activo: boolean; ocupado: boolean; etiqueta: string; onCambiar: () => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={activo}
      aria-label={etiqueta}
      onClick={onCambiar}
      disabled={ocupado}
      className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition disabled:opacity-60 max-lg:my-1 ${activo ? 'bg-[#141613]' : 'bg-[#DADDD2]'}`}
    >
      <span className={`inline-block h-5 w-5 rounded-full shadow transition ${activo ? 'translate-x-6 bg-[#C6F36B]' : 'translate-x-1 bg-white'}`} />
    </button>
  );
}

type FormPersona = { nombre: string; email: string; telefono: string; rol: Equipo['rol']; color: string; recibe_avisos: boolean; activo: boolean };

function formDe(p: PersonaUsuarios | 'nueva' | null): FormPersona {
  if (!p || p === 'nueva') return { nombre: '', email: '', telefono: '', rol: 'agente', color: COLORES[0], recibe_avisos: false, activo: true };
  return { nombre: p.nombre, email: p.email ?? '', telefono: p.telefono ?? '', rol: p.rol, color: p.color ?? '', recibe_avisos: p.recibe_avisos, activo: p.activo };
}

function HojaPersona({ persona, onCerrar, onGuardada }: { persona: PersonaUsuarios | 'nueva' | null; onCerrar: () => void; onGuardada: (texto: string) => void }) {
  const nueva = persona === 'nueva';
  const [form, setForm] = useState<FormPersona>(() => formDe(persona));
  const [clave, setClave] = useState<PersonaUsuarios | 'nueva' | null>(persona);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Al abrir otra persona, el formulario arranca con sus datos.
  if (clave !== persona) {
    setClave(persona);
    setForm(formDe(persona));
    setError(null);
  }
  const campo = <K extends keyof FormPersona>(k: K, v: FormPersona[K]) => setForm((f) => ({ ...f, [k]: v }));

  async function guardar(e: FormEvent) {
    e.preventDefault();
    if (guardando || !persona) return;
    if (!form.nombre.trim()) {
      setError('Escribí el nombre.');
      return;
    }
    setGuardando(true);
    setError(null);
    try {
      const body = { ...form, color: form.color || null };
      if (nueva) await api('/api/equipo', { method: 'POST', body });
      else await api(`/api/equipo/${persona.id}`, { method: 'PATCH', body });
      onGuardada(nueva ? `${form.nombre.trim()} se agregó al equipo.` : 'Cambios guardados.');
    } catch (err) {
      setError(mensajeError(err, 'No se pudo guardar.'));
    } finally {
      setGuardando(false);
    }
  }

  const tieneCuenta = !nueva && persona && !!persona.auth_user_id;

  return (
    <Hoja
      abierta={!!persona}
      onCerrar={() => !guardando && onCerrar()}
      titulo={persona === 'nueva' ? 'Agregar persona' : `Editar a ${persona?.nombre ?? ''}`}
      descripcion={nueva ? 'Queda en el equipo para asignarle contactos y avisos. Para que entre al panel, después tocá "Invitar al panel".' : 'Datos de la persona en el equipo.'}
      mostrarDescripcion
      pie={
        <div className="space-y-2">
          {error ? (
            <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-[12.5px] text-red-700">
              {error}
            </p>
          ) : null}
          <div className="flex gap-2">
            <button type="button" onClick={onCerrar} disabled={guardando} className={`${CLASE_BOTON_SECUNDARIO} max-lg:hidden`}>
              Cancelar
            </button>
            <button type="submit" form="form-persona" disabled={guardando} className={`${CLASE_BOTON_PRIMARIO} flex-1`}>
              {guardando ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
              {nueva ? 'Agregar' : 'Guardar'}
            </button>
          </div>
        </div>
      }
    >
      <form id="form-persona" onSubmit={guardar} className="space-y-4 lg:space-y-3">
        <Campo label="Nombre">
          <input className={CLASE_INPUT} value={form.nombre} onChange={(e) => campo('nombre', e.target.value)} autoComplete="off" autoCapitalize="words" autoFocus={nueva} />
        </Campo>
        <Campo label="Correo" ayuda={tieneCuenta ? 'Cambiarlo acá no cambia el correo con el que entra al panel.' : 'Con este correo se le invita al panel.'}>
          <input type="email" inputMode="email" autoCapitalize="none" spellCheck={false} className={CLASE_INPUT} value={form.email} onChange={(e) => campo('email', e.target.value)} autoComplete="off" />
        </Campo>
        <Campo label="Teléfono" ayuda="Los mensajes que llegan desde este número se reconocen como del equipo, no de un cliente.">
          <input type="tel" inputMode="tel" className={CLASE_INPUT} value={form.telefono} onChange={(e) => campo('telefono', e.target.value)} autoComplete="off" />
        </Campo>
        <Campo label="Rol" ayuda={ROLES.find((r) => r.id === form.rol)?.ayuda}>
          <select className={CLASE_INPUT} value={form.rol} onChange={(e) => campo('rol', e.target.value as Equipo['rol'])}>
            {ROLES.map((r) => (
              <option key={r.id} value={r.id}>
                {r.label}
              </option>
            ))}
          </select>
        </Campo>
        <fieldset>
          <legend className="mb-1.5 block text-[12px] font-medium text-[#7C8176]">Color</legend>
          <div className="flex flex-wrap gap-2">
            {COLORES.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => campo('color', c)}
                aria-label={`Color ${c}`}
                aria-pressed={form.color.toUpperCase() === c}
                className={`h-9 w-9 rounded-full ring-1 ring-inset ring-black/10 transition ${form.color.toUpperCase() === c ? 'outline outline-2 outline-offset-2 outline-[#141613]' : ''}`}
                style={{ background: c }}
              />
            ))}
          </div>
        </fieldset>
        <Opcion
          activo={form.recibe_avisos}
          onCambiar={(v) => campo('recibe_avisos', v)}
          titulo="Recibe los avisos del bot"
          texto="Le llega un WhatsApp (necesita teléfono) cuando el asistente pasa una conversación al equipo. Los números que no son de una persona, como Recepción, se agregan en Sistema → Avisos."
        />
        {!nueva ? <Opcion activo={form.activo} onCambiar={(v) => campo('activo', v)} titulo="Activa" texto="Inactiva no aparece para asignar contactos ni tareas." /> : null}
      </form>
    </Hoja>
  );
}

function Opcion({ activo, onCambiar, titulo, texto }: { activo: boolean; onCambiar: (v: boolean) => void; titulo: string; texto: ReactNode }) {
  return (
    <label className="flex min-h-11 cursor-pointer items-start gap-3 rounded-xl border border-[#E6E7E0] px-3 py-2.5">
      <input type="checkbox" checked={activo} onChange={(e) => onCambiar(e.target.checked)} className="mt-0.5 h-[18px] w-[18px] shrink-0 accent-[#141613]" />
      <span>
        <span className="block text-[14px] font-medium text-[#141613]">{titulo}</span>
        <span className="block text-[12px] text-[#7C8176]">{texto}</span>
      </span>
    </label>
  );
}

/** Confirmación explícita antes de mandar la invitación (es un correo real). */
function HojaInvitar({ persona, onCerrar, onHecho }: { persona: PersonaUsuarios | null; onCerrar: () => void; onHecho: (texto: string) => void }) {
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const enlazar = !!persona?.cuenta_sin_enlazar;

  async function invitar() {
    if (!persona || enviando) return;
    setEnviando(true);
    setError(null);
    try {
      const r = await api<{ enviado: boolean }>(`/api/equipo/${persona.id}/invitar`, { method: 'POST' });
      onHecho(r.enviado ? `Invitación enviada a ${persona.email}.` : `Cuenta de ${persona.nombre} enlazada: ya puede entrar con su contraseña.`);
    } catch (e) {
      setError(mensajeError(e, 'No se pudo invitar.'));
    } finally {
      setEnviando(false);
    }
  }

  return (
    <Hoja
      abierta={!!persona}
      onCerrar={() => {
        if (enviando) return;
        setError(null);
        onCerrar();
      }}
      titulo={enlazar ? 'Enlazar su cuenta' : 'Invitar al panel'}
      descripcion={
        enlazar
          ? `Ya hay un usuario del panel con ${persona?.email}. Se enlaza con ${persona?.nombre} y no se manda ningún correo.`
          : `Le llega un correo a ${persona?.email ?? ''} con un enlace para entrar y crear su contraseña.`
      }
      mostrarDescripcion
      ancho="sm:max-w-sm"
      pie={
        <div className="space-y-2">
          {error ? (
            <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-[12.5px] text-red-700">
              {error}
            </p>
          ) : null}
          <div className="flex gap-2">
            <button type="button" onClick={onCerrar} disabled={enviando} className={`${CLASE_BOTON_SECUNDARIO} flex-1`}>
              Cancelar
            </button>
            <button type="button" onClick={invitar} disabled={enviando} className={`${CLASE_BOTON_PRIMARIO} flex-1`}>
              {enviando ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : enlazar ? null : <Mail className="h-4 w-4" aria-hidden />}
              {enlazar ? 'Enlazar' : 'Mandar invitación'}
            </button>
          </div>
        </div>
      }
    >
      {!enlazar ? <p className={`${M_ETIQUETA} !normal-case !tracking-normal !text-[12px]`}>Entra con el rol «{persona ? ROL_LABEL[persona.rol] : ''}».</p> : null}
    </Hoja>
  );
}
