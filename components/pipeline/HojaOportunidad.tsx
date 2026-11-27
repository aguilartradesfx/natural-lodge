'use client';

import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import { ExternalLink, Loader2, Trash2 } from 'lucide-react';
import { CLASE_BOTON_PRIMARIO, CLASE_BOTON_SECUNDARIO, CLASE_INPUT, Campo, ErrorCaja, Hoja, api, fechaCorta, mensajeError, nombreCompleto } from '@/components/panel/comun';
import { LG_BOTON_CLARO, LG_BOTON_OSCURO, LG_CAMPO } from '@/components/panel/disenio';
import { MONEDAS, type PersonaEquipo, type PipelineTablero, type TarjetaOportunidad } from '@/lib/pipeline/tipos';
import { BuscadorContacto } from './BuscadorContacto';
import { nombresEquipo } from './equipo';

// Hoja para crear o editar una oportunidad. Cambiar la etapa acá cuenta como moverla
// (queda en el historial del contacto); si la etapa nueva es de "perdida", se puede
// anotar el motivo.

export function HojaOportunidad({
  abierta,
  oportunidad,
  pipeline,
  equipo,
  etapaInicial,
  onCerrar,
  onGuardada,
  onBorrada,
}: {
  abierta: boolean;
  /** null = nueva. */
  oportunidad: TarjetaOportunidad | null;
  pipeline: PipelineTablero;
  equipo: PersonaEquipo[];
  etapaInicial?: string;
  onCerrar: () => void;
  onGuardada: (t: TarjetaOportunidad, nueva: boolean) => void;
  onBorrada: (id: string) => void;
}) {
  const o = oportunidad;
  const primeraAbierta = pipeline.etapas.find((e) => e.tipo === 'abierta')?.id ?? pipeline.etapas[0]?.id ?? '';
  const [contacto, setContacto] = useState(o?.contacto ?? null);
  const [nombre, setNombre] = useState(o?.nombre ?? '');
  const [valor, setValor] = useState(o?.valor !== null && o?.valor !== undefined ? String(o.valor) : '');
  const [moneda, setMoneda] = useState(o?.moneda ?? 'USD');
  const [etapa, setEtapa] = useState(o?.etapa_id ?? etapaInicial ?? primeraAbierta);
  const [responsable, setResponsable] = useState(o?.responsable_id ?? '');
  const [cierre, setCierre] = useState(o?.cierre_estimado ?? '');
  const [notas, setNotas] = useState(o?.notas ?? '');
  const [motivo, setMotivo] = useState(o?.motivo_perdida ?? '');
  const [guardando, setGuardando] = useState(false);
  const [borrando, setBorrando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const nombres = nombresEquipo(equipo);
  const etapaElegida = pipeline.etapas.find((e) => e.id === etapa);
  const pidePerdida = etapaElegida?.tipo === 'perdida';

  function elegirContacto(c: typeof contacto) {
    setContacto(c);
    // Sin nombre todavía: la oportunidad se llama como la empresa o la persona.
    if (c && !nombre.trim()) setNombre(c.empresa || nombreCompleto(c));
  }

  async function guardar(e: FormEvent) {
    e.preventDefault();
    if (guardando || !nombre.trim()) return;
    setGuardando(true);
    setError(null);
    const cuerpo = {
      contacto_id: contacto?.id ?? null,
      nombre: nombre.trim(),
      valor: valor.trim() === '' ? null : valor,
      moneda,
      etapa_id: etapa,
      responsable_id: responsable || null,
      cierre_estimado: cierre || null,
      notas: notas.trim() || null,
      ...(pidePerdida ? { motivo_perdida: motivo.trim() || null } : {}),
    };
    try {
      const r = o
        ? await api<{ tarjeta: TarjetaOportunidad }>(`/api/pipeline/oportunidades/${o.id}`, { method: 'PATCH', body: cuerpo })
        : await api<{ tarjeta: TarjetaOportunidad }>('/api/pipeline/oportunidades', { method: 'POST', body: cuerpo });
      onGuardada(r.tarjeta, !o);
    } catch (err) {
      setError(mensajeError(err, 'No se pudo guardar la oportunidad.'));
    } finally {
      setGuardando(false);
    }
  }

  async function borrar() {
    if (!o || borrando) return;
    if (!window.confirm(`¿Borrar la oportunidad «${o.nombre}»? El contacto no se borra.`)) return;
    setBorrando(true);
    setError(null);
    try {
      await api(`/api/pipeline/oportunidades/${o.id}`, { method: 'DELETE' });
      onBorrada(o.id);
    } catch (err) {
      setError(mensajeError(err, 'No se pudo borrar la oportunidad.'));
    } finally {
      setBorrando(false);
    }
  }

  return (
    <Hoja
      abierta={abierta}
      onCerrar={onCerrar}
      titulo={o ? 'Oportunidad' : 'Nueva oportunidad'}
      descripcion={o ? `Editar ${o.nombre}` : `Nueva oportunidad en ${pipeline.nombre}`}
      ancho="sm:max-w-lg"
      pie={
        <div className="flex items-center gap-2">
          {o ? (
            <button
              type="button"
              onClick={borrar}
              disabled={borrando || guardando}
              aria-label="Borrar la oportunidad"
              title="Borrar la oportunidad"
              className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-[#C2410C] ring-1 ring-inset ring-[#C2410C]/25 transition hover:bg-[#FDF3EE] disabled:opacity-50 max-lg:h-11 max-lg:w-11"
            >
              {borrando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
            </button>
          ) : null}
          <button type="button" onClick={onCerrar} className={`${CLASE_BOTON_SECUNDARIO} ${LG_BOTON_CLARO} ml-auto`}>
            Cancelar
          </button>
          <button type="submit" form="form-oportunidad" disabled={guardando || !nombre.trim() || !etapa} className={`${CLASE_BOTON_PRIMARIO} ${LG_BOTON_OSCURO} flex-1 sm:flex-none`}>
            {guardando ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            {guardando ? 'Guardando…' : o ? 'Guardar' : 'Crear oportunidad'}
          </button>
        </div>
      }
    >
      <form id="form-oportunidad" onSubmit={guardar} className="space-y-4">
        <div>
          <BuscadorContacto valor={contacto} onCambiar={elegirContacto} ayuda={contacto ? undefined : 'Opcional, pero sin contacto no queda en ningún historial.'} />
          {contacto ? (
            <Link href={`/contactos/${contacto.id}`} className="mt-1.5 inline-flex min-h-8 items-center gap-1 text-[12.5px] font-medium text-[#4A6B17] hover:underline">
              Ver la ficha del contacto <ExternalLink className="h-3.5 w-3.5" aria-hidden />
            </Link>
          ) : null}
        </div>

        <Campo label="Nombre de la oportunidad">
          <input
            className={`${CLASE_INPUT} ${LG_CAMPO}`}
            value={nombre}
            onChange={(e) => setNombre(e.target.value)}
            required
            maxLength={160}
            placeholder="Grupo de observadores de aves, marzo"
          />
        </Campo>

        <div className="grid grid-cols-[minmax(0,1fr)_110px] gap-3">
          <Campo label="Valor estimado (opcional)">
            <input className={`${CLASE_INPUT} ${LG_CAMPO} tabular-nums`} inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)} placeholder="0" />
          </Campo>
          <Campo label="Moneda">
            <select className={`${CLASE_INPUT} ${LG_CAMPO}`} value={moneda} onChange={(e) => setMoneda(e.target.value)}>
              {MONEDAS.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </Campo>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <Campo label="Etapa">
            <select className={`${CLASE_INPUT} ${LG_CAMPO}`} value={etapa} onChange={(e) => setEtapa(e.target.value)}>
              {pipeline.etapas.map((et) => (
                <option key={et.id} value={et.id}>
                  {et.nombre}
                  {o && et.id === o.etapa_id ? ' (actual)' : ''}
                </option>
              ))}
            </select>
          </Campo>
          <Campo label="Responsable">
            <select className={`${CLASE_INPUT} ${LG_CAMPO}`} value={responsable} onChange={(e) => setResponsable(e.target.value)}>
              <option value="">Sin asignar</option>
              {equipo.map((p) => (
                <option key={p.id} value={p.id}>
                  {nombres.get(p.id)}
                </option>
              ))}
            </select>
          </Campo>
        </div>

        {pidePerdida ? (
          <Campo label="¿Por qué se perdió? (opcional)" ayuda="Queda en la oportunidad y en el historial del contacto.">
            <input className={`${CLASE_INPUT} ${LG_CAMPO}`} value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={500} placeholder="Ya trabajan con otro lodge en la zona" />
          </Campo>
        ) : null}

        <Campo label="Cierre estimado (opcional)">
          <input type="date" className={`${CLASE_INPUT} ${LG_CAMPO} min-h-[42px]`} value={cierre} onChange={(e) => setCierre(e.target.value)} />
        </Campo>

        <Campo label="Notas (opcional)">
          <textarea className={`${CLASE_INPUT} ${LG_CAMPO} min-h-[90px]`} rows={3} value={notas} onChange={(e) => setNotas(e.target.value)} maxLength={4000} placeholder="Qué se habló, qué falta, fechas que les interesan…" />
        </Campo>

        {o ? (
          <p className="text-[11.5px] text-[#A3A79C]">
            Creada el {fechaCorta(o.created_at)} · en la etapa actual desde el {fechaCorta(o.etapa_cambiada_at)}
          </p>
        ) : null}

        {error ? <ErrorCaja mensaje={error} /> : null}
      </form>
    </Hoja>
  );
}
