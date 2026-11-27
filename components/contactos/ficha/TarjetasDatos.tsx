'use client';

import { useState, type FormEvent, type ReactNode } from 'react';
import { Loader2, Pencil } from 'lucide-react';
import { CLASE_BOTON_PRIMARIO, CLASE_BOTON_SECUNDARIO, CLASE_INPUT, Campo, ChipTipo, api, dinero, fechaCorta, formatoTelefono, mensajeError } from '@/components/panel/comun';
import { LG_BOTON_CLARO, LG_BOTON_OSCURO, LG_CAMPO } from '@/components/panel/disenio';
import { TIPOS_CONTACTO, type CampoPersonalizado, type Contacto, type TipoContacto } from '@/lib/crm/tipos';
import { IDIOMAS } from '@/lib/contactos/cambios';
import type { PersonaFicha } from '@/lib/contactos/ficha';
import { AvatarPersona, BotonTarjeta, Fila, Tarjeta, TextoLargo } from '../piezas';

const CAMPO = `${CLASE_INPUT} ${LG_CAMPO}`;

export function idiomaLabel(i: string | null): string | null {
  if (!i) return null;
  return IDIOMAS.find((x) => x.id === i)?.label ?? i;
}

type FormDatos = {
  nombre: string;
  apellidos: string;
  email: string;
  telefono: string;
  empresa: string;
  tipo: TipoContacto;
  idioma: string;
  pais: string;
  ciudad: string;
  responsable_id: string;
  dnd: boolean;
};

function formDesde(c: Contacto): FormDatos {
  return {
    nombre: c.nombre ?? '',
    apellidos: c.apellidos ?? '',
    email: c.email ?? '',
    telefono: c.telefono ?? '',
    empresa: c.empresa ?? '',
    tipo: c.tipo,
    idioma: c.idioma ?? '',
    pais: c.pais ?? '',
    ciudad: c.ciudad ?? '',
    responsable_id: c.responsable_id ?? '',
    dnd: c.dnd,
  };
}

/** Solo lo que cambió: el servidor no recibe datos que nadie tocó. */
function cambiosDe(c: Contacto, f: FormDatos): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const txt = (s: string) => s.trim() || null;
  for (const k of ['nombre', 'apellidos', 'empresa', 'pais', 'ciudad', 'idioma'] as const) {
    if (txt(f[k]) !== (c[k] ?? null)) out[k] = txt(f[k]);
  }
  // Correo y teléfono se comparan con lo que se escribió (el servidor los normaliza).
  if (txt(f.email) !== (c.email ?? null)) out.email = txt(f.email);
  if (txt(f.telefono) !== (c.telefono ?? null)) out.telefono = txt(f.telefono);
  if (f.tipo !== c.tipo) out.tipo = f.tipo;
  if ((f.responsable_id || null) !== (c.responsable_id ?? null)) out.responsable_id = f.responsable_id || null;
  if (f.dnd !== c.dnd) out.dnd = f.dnd;
  return out;
}

export function TarjetaDatos({
  contacto: c,
  equipo,
  onGuardado,
  className = '',
}: {
  contacto: Contacto;
  equipo: PersonaFicha[];
  onGuardado: (c: Contacto, texto: string) => void;
  className?: string;
}) {
  const [editando, setEditando] = useState(false);
  const [form, setForm] = useState<FormDatos>(() => formDesde(c));
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const responsable = c.responsable_id ? equipo.find((p) => p.id === c.responsable_id) : null;

  function campo<K extends keyof FormDatos>(k: K, v: FormDatos[K]) {
    setForm((f) => ({ ...f, [k]: v }));
  }

  async function guardar(e: FormEvent) {
    e.preventDefault();
    if (guardando) return;
    const datos = cambiosDe(c, form);
    if (!Object.keys(datos).length) {
      setEditando(false);
      return;
    }
    setGuardando(true);
    setError(null);
    try {
      const r = await api<{ contacto: Contacto }>(`/api/contactos/${c.id}`, { method: 'PATCH', body: { datos } });
      onGuardado(r.contacto, 'Datos guardados.');
      setEditando(false);
    } catch (err) {
      setError(mensajeError(err, 'No se pudieron guardar los cambios.'));
    } finally {
      setGuardando(false);
    }
  }

  return (
    <Tarjeta
      titulo="Datos"
      id="tarjeta-datos"
      className={className}
      accion={
        editando ? null : (
          <BotonTarjeta
            icono={Pencil}
            onClick={() => {
              setForm(formDesde(c));
              setError(null);
              setEditando(true);
            }}
          >
            Editar
          </BotonTarjeta>
        )
      }
    >
      {editando ? (
        <form onSubmit={guardar} className="space-y-4 px-[17px] pb-[17px] pt-1 lg:space-y-3 lg:px-5 lg:pb-5">
          <div className="grid grid-cols-2 gap-3">
            <Campo label="Nombre">
              <input className={CAMPO} value={form.nombre} onChange={(e) => campo('nombre', e.target.value)} autoComplete="off" autoCapitalize="words" />
            </Campo>
            <Campo label="Apellidos">
              <input className={CAMPO} value={form.apellidos} onChange={(e) => campo('apellidos', e.target.value)} autoComplete="off" autoCapitalize="words" />
            </Campo>
            <Campo label="Correo" className="col-span-2">
              <input type="email" inputMode="email" autoCapitalize="none" spellCheck={false} className={CAMPO} value={form.email} onChange={(e) => campo('email', e.target.value)} autoComplete="off" />
            </Campo>
            <Campo label="Teléfono" ayuda="8 dígitos o con código de país (+1 305…)." className="col-span-2">
              <input type="tel" inputMode="tel" className={CAMPO} value={form.telefono} onChange={(e) => campo('telefono', e.target.value)} autoComplete="off" />
            </Campo>
            <Campo label="Empresa o agencia" className="col-span-2">
              <input className={CAMPO} value={form.empresa} onChange={(e) => campo('empresa', e.target.value)} autoComplete="off" />
            </Campo>
            <Campo label="Tipo">
              <select className={CAMPO} value={form.tipo} onChange={(e) => campo('tipo', e.target.value as TipoContacto)}>
                {TIPOS_CONTACTO.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.label}
                  </option>
                ))}
              </select>
            </Campo>
            <Campo label="Idioma">
              <select className={CAMPO} value={form.idioma} onChange={(e) => campo('idioma', e.target.value)}>
                <option value="">Sin definir</option>
                {IDIOMAS.map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.label}
                  </option>
                ))}
                {form.idioma && !IDIOMAS.some((i) => i.id === form.idioma) ? <option value={form.idioma}>{form.idioma}</option> : null}
              </select>
            </Campo>
            <Campo label="País">
              <input className={CAMPO} value={form.pais} onChange={(e) => campo('pais', e.target.value)} autoComplete="off" />
            </Campo>
            <Campo label="Ciudad">
              <input className={CAMPO} value={form.ciudad} onChange={(e) => campo('ciudad', e.target.value)} autoComplete="off" />
            </Campo>
            <Campo label="Responsable" className="col-span-2">
              <select className={CAMPO} value={form.responsable_id} onChange={(e) => campo('responsable_id', e.target.value)}>
                <option value="">Sin asignar</option>
                {equipo
                  .filter((p) => p.activo || p.id === form.responsable_id)
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.nombre}
                    </option>
                  ))}
              </select>
            </Campo>
            <label className="col-span-2 flex min-h-11 cursor-pointer items-start gap-3 rounded-xl border border-[#E6E7E0] px-3 py-2.5">
              <input type="checkbox" checked={form.dnd} onChange={(e) => campo('dnd', e.target.checked)} className="mt-0.5 h-[18px] w-[18px] shrink-0 accent-[#141613]" />
              <span>
                <span className="block text-[14px] font-medium text-[#141613]">No contactar</span>
                <span className="block text-[12px] text-[#7C8176]">No le llegan correos ni mensajes automáticos. Se le puede contestar a mano.</span>
              </span>
            </label>
          </div>
          {error ? (
            <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-[12.5px] text-red-700">
              {error}
            </p>
          ) : null}
          <div className="flex justify-end gap-2 max-lg:[&>button]:flex-1">
            <button type="button" onClick={() => setEditando(false)} disabled={guardando} className={`${CLASE_BOTON_SECUNDARIO} ${LG_BOTON_CLARO}`}>
              Cancelar
            </button>
            <button type="submit" disabled={guardando} className={`${CLASE_BOTON_PRIMARIO} ${LG_BOTON_OSCURO}`}>
              {guardando ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
              {guardando ? 'Guardando…' : 'Guardar'}
            </button>
          </div>
        </form>
      ) : (
        // En el teléfono, teléfono, correo, tipo y responsable ya están en el resumen de arriba.
        <dl className="px-[17px] pb-1 lg:grid lg:grid-cols-[7.5rem_minmax(0,1fr)] lg:items-baseline lg:gap-x-3 lg:gap-y-3 lg:px-5 lg:pb-5 lg:pt-1">
          <Fila label="Nombre">{c.nombre}</Fila>
          <Fila label="Apellidos">{c.apellidos}</Fila>
          <Fila label="Correo" ocultarMovil>
            {c.email}
          </Fila>
          <Fila label="Teléfono" ocultarMovil>
            {c.telefono ? <span className="tabular-nums">{formatoTelefono(c.telefono)}</span> : null}
          </Fila>
          <Fila label="Empresa">{c.empresa}</Fila>
          <Fila label="Tipo" ocultarMovil>
            <ChipTipo tipo={c.tipo} />
          </Fila>
          <Fila label="Idioma">{idiomaLabel(c.idioma)}</Fila>
          <Fila label="País">{c.pais}</Fila>
          <Fila label="Ciudad">{c.ciudad}</Fila>
          <Fila label="Responsable" ocultarMovil>
            {responsable ? (
              <span className="inline-flex items-center gap-2">
                <AvatarPersona nombre={responsable.nombre} color={responsable.color} tam={22} />
                {responsable.nombre}
              </span>
            ) : (
              <span className="text-[#A3A79C]">Sin asignar</span>
            )}
          </Fila>
          <Fila label="No contactar">{c.dnd ? <span className="font-medium text-[#C2410C]">Sí: sin mensajes automáticos</span> : 'No'}</Fila>
        </dl>
      )}
    </Tarjeta>
  );
}

/** Valor de un campo personalizado para mostrar, según su tipo. */
function mostrarValor(def: CampoPersonalizado, v: unknown): ReactNode {
  if (v === null || v === undefined || v === '') return null;
  const s = typeof v === 'string' ? v : typeof v === 'number' ? String(v) : JSON.stringify(v);
  if (def.tipo === 'fecha' && /^\d{4}-\d{2}-\d{2}/.test(s)) return fechaCorta(`${s.slice(0, 10)}T12:00:00Z`);
  if (def.tipo === 'moneda' && typeof v === 'number') return dinero(v);
  if ((def.tipo === 'url' || /^https?:\/\//i.test(s)) && /^https?:\/\/\S+$/i.test(s)) {
    return (
      <a href={s} target="_blank" rel="noreferrer" className="break-all text-[#4A6B17] underline-offset-2 hover:underline">
        {s.replace(/^https?:\/\/(www\.)?/, '').slice(0, 60)}
      </a>
    );
  }
  if (def.tipo === 'texto_largo' || s.length > 120) return <TextoLargo texto={s} lineas={4} />;
  return s;
}

function valorInicial(def: CampoPersonalizado, v: unknown): string {
  if (v === null || v === undefined) return '';
  const s = typeof v === 'string' ? v : String(v);
  return def.tipo === 'fecha' ? s.slice(0, 10) : s;
}

export function TarjetaCampos({
  contacto: c,
  campos,
  onGuardado,
  className = '',
}: {
  contacto: Contacto;
  campos: CampoPersonalizado[];
  onGuardado: (c: Contacto, texto: string) => void;
  className?: string;
}) {
  const [editando, setEditando] = useState(false);
  const [valores, setValores] = useState<Record<string, string>>({});
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [verVacios, setVerVacios] = useState(false);

  const conValor = campos.filter((d) => mostrarValor(d, c.campos?.[d.clave]) !== null);
  const vacios = campos.length - conValor.length;
  const visibles = verVacios ? campos : conValor;

  function empezar() {
    setValores(Object.fromEntries(campos.map((d) => [d.clave, valorInicial(d, c.campos?.[d.clave])])));
    setError(null);
    setEditando(true);
  }

  async function guardar(e: FormEvent) {
    e.preventDefault();
    if (guardando) return;
    const cambios = Object.fromEntries(campos.filter((d) => (valores[d.clave] ?? '') !== valorInicial(d, c.campos?.[d.clave])).map((d) => [d.clave, valores[d.clave] ?? '']));
    if (!Object.keys(cambios).length) {
      setEditando(false);
      return;
    }
    setGuardando(true);
    setError(null);
    try {
      const r = await api<{ contacto: Contacto }>(`/api/contactos/${c.id}`, { method: 'PATCH', body: { campos: cambios } });
      onGuardado(r.contacto, 'Campos guardados.');
      setEditando(false);
    } catch (err) {
      setError(mensajeError(err, 'No se pudieron guardar los campos.'));
    } finally {
      setGuardando(false);
    }
  }

  if (!campos.length) return null;

  return (
    <Tarjeta
      titulo="Campos personalizados"
      id="tarjeta-campos"
      className={className}
      accion={
        editando ? null : (
          <BotonTarjeta icono={Pencil} onClick={empezar}>
            Editar
          </BotonTarjeta>
        )
      }
    >
      {editando ? (
        <form onSubmit={guardar} className="space-y-3 px-[17px] pb-[17px] pt-1 lg:px-5 lg:pb-5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {campos.map((d) => {
              const v = valores[d.clave] ?? '';
              const set = (x: string) => setValores((s) => ({ ...s, [d.clave]: x }));
              const ancho = d.tipo === 'texto_largo' ? 'sm:col-span-2' : '';
              return (
                <Campo key={d.clave} label={d.nombre} className={ancho}>
                  {d.tipo === 'texto_largo' ? (
                    <textarea className={`${CAMPO} min-h-[72px] resize-y`} rows={3} value={v} onChange={(e) => set(e.target.value)} />
                  ) : d.tipo === 'lista' && d.opciones.length ? (
                    <select className={CAMPO} value={v} onChange={(e) => set(e.target.value)}>
                      <option value="">Sin definir</option>
                      {d.opciones.map((o) => (
                        <option key={o} value={o}>
                          {o}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      className={CAMPO}
                      value={v}
                      onChange={(e) => set(e.target.value)}
                      type={d.tipo === 'fecha' ? 'date' : d.tipo === 'url' ? 'url' : 'text'}
                      inputMode={d.tipo === 'numero' || d.tipo === 'moneda' ? 'decimal' : undefined}
                      autoComplete="off"
                    />
                  )}
                </Campo>
              );
            })}
          </div>
          {error ? (
            <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-[12.5px] text-red-700">
              {error}
            </p>
          ) : null}
          <div className="flex justify-end gap-2 max-lg:[&>button]:flex-1">
            <button type="button" onClick={() => setEditando(false)} disabled={guardando} className={`${CLASE_BOTON_SECUNDARIO} ${LG_BOTON_CLARO}`}>
              Cancelar
            </button>
            <button type="submit" disabled={guardando} className={`${CLASE_BOTON_PRIMARIO} ${LG_BOTON_OSCURO}`}>
              {guardando ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
              {guardando ? 'Guardando…' : 'Guardar'}
            </button>
          </div>
        </form>
      ) : (
        <div className="px-[17px] pb-3 lg:px-5 lg:pb-5">
          {visibles.length ? (
            <dl className="lg:grid lg:grid-cols-[9rem_minmax(0,1fr)] lg:items-baseline lg:gap-x-3 lg:gap-y-3 lg:pt-1">
              {visibles.map((d) => (
                <Fila key={d.clave} label={d.nombre}>
                  {mostrarValor(d, c.campos?.[d.clave])}
                </Fila>
              ))}
            </dl>
          ) : (
            <p className="pb-1 text-[13px] text-[#7C8176]">Ningún campo tiene dato todavía.</p>
          )}
          {vacios > 0 ? (
            <button type="button" onClick={() => setVerVacios((x) => !x)} aria-expanded={verVacios} className="mt-2 inline-flex min-h-9 items-center text-[12.5px] font-medium text-[#4A6B17] hover:underline">
              {verVacios ? 'Ocultar los vacíos' : `Ver ${vacios} ${vacios === 1 ? 'campo vacío' : 'campos vacíos'}`}
            </button>
          ) : null}
        </div>
      )}
    </Tarjeta>
  );
}
