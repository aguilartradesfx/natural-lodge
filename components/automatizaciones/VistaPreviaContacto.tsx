'use client';

import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Eye, Loader2, Search, X } from 'lucide-react';
import type { MensajePrevia, VistaPrevia } from '@/lib/automatizaciones/motor';
import { CLASE_INPUT, ErrorCaja, api, mensajeError, nombreCompleto } from '@/components/panel/comun';
import { LG_CAMPO } from '@/components/panel/disenio';
import { MarcoCorreo } from '@/components/plantillas/MarcoCorreo';

// "Vista previa con un contacto": buscás a alguien y ves exactamente lo que le llegaría
// (correo con su asunto y HTML, o la plantilla de WhatsApp con sus datos). No envía nada.

interface ContactoBusqueda {
  id: string;
  nombre: string | null;
  apellidos: string | null;
  empresa: string | null;
  email: string | null;
  telefono: string | null;
  tipo: string;
  dnd: boolean;
}

export function VistaPreviaContacto({ clave }: { clave: string }) {
  const [q, setQ] = useState('');
  const [resultados, setResultados] = useState<ContactoBusqueda[] | null>(null);
  const [buscando, setBuscando] = useState(false);
  const [elegido, setElegido] = useState<ContactoBusqueda | null>(null);
  const [vista, setVista] = useState<VistaPrevia | null>(null);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [indice, setIndice] = useState(0);
  const pedido = useRef(0);

  useEffect(() => {
    if (elegido) return;
    const n = ++pedido.current;
    const t = window.setTimeout(async () => {
      setBuscando(true);
      try {
        const r = await api<{ contactos: ContactoBusqueda[] }>(`/api/automatizaciones/contactos?q=${encodeURIComponent(q)}`);
        if (n === pedido.current) setResultados(r.contactos);
      } catch {
        if (n === pedido.current) setResultados([]);
      } finally {
        if (n === pedido.current) setBuscando(false);
      }
    }, q ? 300 : 0);
    return () => window.clearTimeout(t);
  }, [q, elegido]);

  async function elegir(c: ContactoBusqueda) {
    setElegido(c);
    setVista(null);
    setError(null);
    setIndice(0);
    setCargando(true);
    try {
      setVista(await api<VistaPrevia>(`/api/automatizaciones/${clave}/vista-previa`, { method: 'POST', body: { contactoId: c.id } }));
    } catch (e) {
      setError(mensajeError(e, 'No se pudo armar la vista previa.'));
    } finally {
      setCargando(false);
    }
  }

  function limpiar() {
    setElegido(null);
    setVista(null);
    setError(null);
  }

  const mensaje: MensajePrevia | undefined = vista?.mensajes[indice];

  return (
    <div>
      {!elegido ? (
        <>
          <label className="relative block">
            <span className="sr-only">Buscar un contacto</span>
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#A3A79C]" aria-hidden />
            <input
              className={`${CLASE_INPUT} ${LG_CAMPO} pl-9`}
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Buscá por nombre, agencia, correo o teléfono"
              autoComplete="off"
            />
          </label>
          <ul className="mt-2 max-h-72 divide-y divide-[#F0F1EC] overflow-y-auto rounded-[14px] border border-[#E6E7E0] bg-white">
            {buscando && !resultados ? (
              <li className="flex items-center gap-2 px-3 py-3 text-[13px] text-[#A3A79C]">
                <Loader2 className="h-4 w-4 animate-spin" /> Buscando…
              </li>
            ) : resultados && !resultados.length ? (
              <li className="px-3 py-3 text-[13px] text-[#7C8176]">Nadie coincide con «{q}».</li>
            ) : (
              (resultados ?? []).map((c) => (
                <li key={c.id}>
                  <button type="button" onClick={() => void elegir(c)} className="flex min-h-12 w-full items-center gap-3 px-3 py-2 text-left transition hover:bg-[#F6F7F2]">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13.5px] font-medium text-[#141613]">{nombreCompleto(c)}</span>
                      <span className="block truncate text-[12px] text-[#7C8176]">{[c.empresa, c.email ?? c.telefono].filter(Boolean).join(' · ') || 'Sin datos de contacto'}</span>
                    </span>
                    {c.dnd ? <span className="shrink-0 rounded-full bg-[#FCEAE2] px-2 py-0.5 text-[11px] font-medium text-[#B03A0B]">No contactar</span> : null}
                    <Eye className="h-4 w-4 shrink-0 text-[#A3A79C]" aria-hidden />
                  </button>
                </li>
              ))
            )}
          </ul>
          <p className="mt-2 text-[12px] text-[#A3A79C]">Solo muestra lo que se enviaría. No manda nada.</p>
        </>
      ) : (
        <div className="space-y-3">
          <div className="flex items-center gap-3 rounded-[14px] bg-[#F4F5EF] px-3 py-2.5">
            <div className="min-w-0 flex-1">
              <p className="truncate text-[13.5px] font-semibold text-[#141613]">{nombreCompleto(elegido)}</p>
              <p className="truncate text-[12px] text-[#7C8176]">
                {[elegido.email, elegido.telefono].filter(Boolean).join(' · ') || 'Sin correo ni teléfono'}
                {vista?.reserva ? ` · Reserva ${vista.reserva.id_reserva_principal}` : ''}
              </p>
            </div>
            <button type="button" onClick={limpiar} aria-label="Elegir otro contacto" className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-[#7C8176] ring-1 ring-inset ring-black/[0.06] hover:bg-white">
              <X className="h-4 w-4" />
            </button>
          </div>

          {cargando ? (
            <p className="flex items-center gap-2 py-6 text-[13px] text-[#A3A79C]">
              <Loader2 className="h-4 w-4 animate-spin" /> Armando la vista previa…
            </p>
          ) : error ? (
            <ErrorCaja mensaje={error} onReintentar={() => void elegir(elegido)} />
          ) : vista ? (
            <>
              {vista.avisos.map((a) => (
                <p key={a} className="flex gap-2 rounded-[12px] bg-[#FDF1DC] px-3 py-2 text-[12.5px] leading-snug text-[#8A5300]">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
                  {a}
                </p>
              ))}
              {vista.mensajes.length > 1 ? (
                <div role="tablist" aria-label="Mensajes" className="-mx-1 flex gap-1 overflow-x-auto px-1 [scrollbar-width:none]">
                  {vista.mensajes.map((m, i) => (
                    <button
                      key={`${m.etiqueta}-${i}`}
                      type="button"
                      role="tab"
                      aria-selected={i === indice}
                      onClick={() => setIndice(i)}
                      className={`inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-[13px] font-medium transition ${
                        i === indice ? 'bg-[#141613] text-white' : 'bg-white text-[#3D4238] ring-1 ring-inset ring-black/[0.06]'
                      }`}
                    >
                      <span className={`h-1.5 w-1.5 rounded-full ${m.seEnviaria ? 'bg-[#6FA82B]' : 'bg-[#E0A030]'}`} aria-hidden />
                      {m.etiqueta}
                    </button>
                  ))}
                </div>
              ) : null}
              {mensaje ? <Mensaje m={mensaje} /> : !vista.avisos.length ? <p className="text-[13px] text-[#7C8176]">Esta automatización no envía mensajes.</p> : null}
            </>
          ) : null}
        </div>
      )}
    </div>
  );
}

function Estado({ m }: { m: MensajePrevia }) {
  return m.seEnviaria ? (
    <p className="flex items-center gap-1.5 text-[12.5px] font-medium text-[#3A8A2E]">
      <CheckCircle2 className="h-4 w-4" aria-hidden /> Se enviaría así
    </p>
  ) : (
    <p className="flex items-start gap-1.5 text-[12.5px] font-medium text-[#8A5300]">
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /> No se enviaría: {m.motivo}
    </p>
  );
}

function Mensaje({ m }: { m: MensajePrevia }) {
  if (m.canal === 'whatsapp') {
    return (
      <div className="space-y-2.5">
        <Estado m={m} />
        <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-[13px]">
          <dt className="text-[#7C8176]">Para</dt>
          <dd className="truncate text-[#141613]">{m.para ?? 'Sin teléfono'}</dd>
          <dt className="text-[#7C8176]">Plantilla</dt>
          <dd className="truncate font-mono text-[12px] text-[#141613]">
            {m.plantilla} ({m.idioma})
          </dd>
        </dl>
        <div className="rounded-xl bg-[#EFEAE2] p-3">
          <p className="mb-1.5 text-[11.5px] text-[#667781]">Datos que llenan la plantilla aprobada:</p>
          {m.parametros.length ? (
            <ol className="space-y-1">
              {m.parametros.map((p, i) => (
                <li key={i} className="w-fit max-w-full rounded-lg bg-white px-2.5 py-1 text-[13px] text-[#111B21] shadow-[0_1px_0.5px_rgba(11,20,26,0.13)]">
                  <span className="font-mono text-[11px] text-[#667781]">{`{{${i + 1}}}`}</span> {p || <em className="text-[#B03A0B]">vacío</em>}
                </li>
              ))}
            </ol>
          ) : (
            <p className="text-[13px] text-[#111B21]">Sin datos variables.</p>
          )}
        </div>
        {m.faltantes.length ? <Faltantes lista={m.faltantes} /> : null}
      </div>
    );
  }
  return (
    <div className="space-y-2.5">
      <Estado m={m} />
      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-[13px]">
        <dt className="text-[#7C8176]">Para</dt>
        <dd className="truncate text-[#141613]">{m.para ?? 'Sin correo'}</dd>
        <dt className="text-[#7C8176]">Asunto</dt>
        <dd className={m.asunto ? 'text-[#141613]' : 'font-medium text-[#B03A0B]'}>{m.asunto || 'Sin asunto'}</dd>
        <dt className="text-[#7C8176]">Plantilla</dt>
        <dd className="truncate text-[#141613]">{m.plantilla}</dd>
      </dl>
      {m.faltantes.length ? <Faltantes lista={m.faltantes} /> : null}
      {m.pieAgregado ? <p className="text-[12px] text-[#7C8176]">Se agregó al final el pie con el enlace para darse de baja (la plantilla no lo traía).</p> : null}
      <MarcoCorreo html={m.html} titulo={`Vista previa: ${m.plantilla}`} alto={560} />
    </div>
  );
}

function Faltantes({ lista }: { lista: string[] }) {
  return (
    <p className="text-[12px] leading-relaxed text-[#8A5300]">
      Sin dato para este contacto (quedan vacías):{' '}
      {lista.map((f) => (
        <code key={f} className="mr-1 rounded bg-[#FDF1DC] px-1 py-px font-mono text-[11px]">
          {f.startsWith('#') ? f : `{{${f}}}`}
        </code>
      ))}
    </p>
  );
}
