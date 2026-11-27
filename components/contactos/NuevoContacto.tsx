'use client';

import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowRight, Loader2 } from 'lucide-react';
import { CLASE_BOTON_PRIMARIO, CLASE_BOTON_SECUNDARIO, CLASE_INPUT, Campo, Hoja, api, mensajeError, nombreCompleto } from '@/components/panel/comun';
import { LG_CAMPO } from '@/components/panel/disenio';
import { TIPOS_CONTACTO, type Contacto, type TipoContacto } from '@/lib/crm/tipos';

// Alta manual (alguien que llamó, que escribió por otro lado o que llegó al lodge).
// El servidor normaliza el teléfono y, si ya hay alguien con ese correo o teléfono, no
// duplica: completa sus datos vacíos y acá se avisa con el enlace a su ficha.

const CAMPO = `${CLASE_INPUT} ${LG_CAMPO}`;

const VACIO = { nombre: '', apellidos: '', telefono: '', email: '', empresa: '', tipo: 'prospecto' as TipoContacto, pais: '', nota: '' };

interface Respuesta {
  contacto: Contacto;
  nuevo: boolean;
  completados: string[];
  coincide: 'correo' | 'telefono' | null;
}

export default function NuevoContacto({ abierta, onCerrar }: { abierta: boolean; onCerrar: () => void }) {
  const router = useRouter();
  // El borrador sobrevive si la hoja se cierra sin querer: solo se limpia al crear.
  const [form, setForm] = useState(VACIO);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [existente, setExistente] = useState<Respuesta | null>(null);

  function campo<K extends keyof typeof VACIO>(k: K, v: (typeof VACIO)[K]) {
    setForm((f) => ({ ...f, [k]: v }));
    setExistente(null);
  }

  function cerrar() {
    setExistente(null);
    setError(null);
    onCerrar();
  }

  async function guardar(e: FormEvent) {
    e.preventDefault();
    if (guardando) return;
    if (!form.nombre.trim() && !form.telefono.trim() && !form.email.trim() && !form.empresa.trim()) {
      setError('Escribí al menos el nombre, el teléfono, el correo o la empresa.');
      return;
    }
    setGuardando(true);
    setError(null);
    try {
      const r = await api<Respuesta>('/api/contactos', { method: 'POST', body: form });
      if (r.nuevo) {
        setForm(VACIO);
        onCerrar();
        router.push(`/contactos/${r.contacto.id}`);
        return;
      }
      setExistente(r);
      router.refresh();
    } catch (err) {
      setError(mensajeError(err, 'No se pudo crear el contacto.'));
    } finally {
      setGuardando(false);
    }
  }

  return (
    <Hoja
      abierta={abierta}
      onCerrar={cerrar}
      titulo="Nuevo contacto"
      descripcion="Solo hace falta el nombre, el teléfono, el correo o la empresa."
      mostrarDescripcion
      ancho="sm:max-w-md lg:max-w-[500px]"
      pie={
        <div className="space-y-2">
          {error ? (
            <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-[12.5px] text-red-700">
              {error}
            </p>
          ) : null}
          {existente ? (
            <div role="status" className="rounded-2xl bg-[#FDF1DC] px-3.5 py-3 text-[13px] text-[#5C3B00]">
              <p>
                Ya existe <strong className="font-semibold">{nombreCompleto(existente.contacto)}</strong> con ese {existente.coincide === 'correo' ? 'correo' : 'teléfono'}. No se creó otro.
                {existente.completados.length ? ` Se le completó: ${existente.completados.join(', ')}.` : ''}
              </p>
              <Link
                href={`/contactos/${existente.contacto.id}`}
                onClick={() => {
                  setForm(VACIO);
                  cerrar();
                }}
                className="mt-2 inline-flex min-h-9 items-center gap-1 font-semibold text-[#141613] underline-offset-2 hover:underline"
              >
                Abrir su ficha <ArrowRight className="h-4 w-4" aria-hidden />
              </Link>
            </div>
          ) : null}
          <div className="flex gap-2">
            <button type="button" onClick={cerrar} className={`${CLASE_BOTON_SECUNDARIO} max-lg:hidden`}>
              Cancelar
            </button>
            <button type="submit" form="nuevo-contacto" disabled={guardando} className={`${CLASE_BOTON_PRIMARIO} flex-1`}>
              {guardando ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
              {guardando ? 'Creando…' : 'Crear contacto'}
            </button>
          </div>
        </div>
      }
    >
      <form id="nuevo-contacto" onSubmit={guardar} className="space-y-4 lg:space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <Campo label="Nombre">
            <input className={CAMPO} value={form.nombre} onChange={(e) => campo('nombre', e.target.value)} autoComplete="off" autoCapitalize="words" autoFocus />
          </Campo>
          <Campo label="Apellidos">
            <input className={CAMPO} value={form.apellidos} onChange={(e) => campo('apellidos', e.target.value)} autoComplete="off" autoCapitalize="words" />
          </Campo>
        </div>
        <Campo label="Teléfono" ayuda="8 dígitos para Costa Rica o con el código de país (+1 305…).">
          <input type="tel" inputMode="tel" className={CAMPO} value={form.telefono} onChange={(e) => campo('telefono', e.target.value)} autoComplete="off" />
        </Campo>
        <Campo label="Correo">
          <input
            type="email"
            inputMode="email"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            className={CAMPO}
            value={form.email}
            onChange={(e) => campo('email', e.target.value)}
            autoComplete="off"
          />
        </Campo>
        <Campo label="Empresa o agencia (opcional)">
          <input className={CAMPO} value={form.empresa} onChange={(e) => campo('empresa', e.target.value)} autoComplete="off" />
        </Campo>
        <div className="grid grid-cols-2 gap-3">
          <Campo label="Tipo">
            <select className={CAMPO} value={form.tipo} onChange={(e) => campo('tipo', e.target.value as TipoContacto)}>
              {TIPOS_CONTACTO.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.label}
                </option>
              ))}
            </select>
          </Campo>
          <Campo label="País (opcional)">
            <input className={CAMPO} value={form.pais} onChange={(e) => campo('pais', e.target.value)} autoComplete="off" />
          </Campo>
        </div>
        <Campo label="Nota (opcional)">
          <textarea className={`${CAMPO} min-h-[84px] resize-y`} rows={3} value={form.nota} onChange={(e) => campo('nota', e.target.value)} placeholder="Qué busca, cómo llegó, fechas que mencionó…" />
        </Campo>
      </form>
    </Hoja>
  );
}
