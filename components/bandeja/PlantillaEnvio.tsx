'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { ChevronLeft, FileText, Loader2, Send } from 'lucide-react';
import { api, Cargando, CLASE_INPUT, ErrorCaja, Hoja, mensajeError } from '@/components/panel/comun';
import type { LineaWhatsapp, MensajeVista } from '@/lib/bandeja/tipos';
import type { PlantillaWhatsapp } from '@/lib/zernio/plantillas-whatsapp';

// "Enviar plantilla" desde el chat: la única forma de escribirle por WhatsApp a quien nunca
// escribió o cuyo último mensaje tiene más de 24 horas. Se elige la línea (si hay dos), una
// plantilla aprobada por Meta, se llenan sus datos ({{1}}, {{2}}…) mirando cómo queda, y se
// envía. Portada de PlantillaEnvio.tsx de EcoViva.

const VARIABLE = /\{\{\s*(\d+)\s*\}\}/g;

/** Lo que va justo antes de cada variable ("Hola {{1}}," → "…Hola ___"), para saber qué poner. */
function pistas(p: PlantillaWhatsapp): string[] {
  const texto = [p.encabezado, p.cuerpo].filter(Boolean).join('\n');
  const out: string[] = [];
  for (const m of texto.matchAll(VARIABLE)) {
    const desde = Math.max(0, (m.index ?? 0) - 32);
    let antes = texto.slice(desde, m.index).replace(VARIABLE, '___').replace(/\s+/g, ' ').trim();
    if (desde > 0) antes = antes.replace(/^\S*\s/, '');
    out[Number(m[1]) - 1] = antes ? `…${antes} ___` : '';
  }
  return out;
}

function llenar(texto: string, datos: string[], desde = 0) {
  return texto.split(VARIABLE).map((parte, i) => {
    if (i % 2 === 0) return parte;
    const valor = datos[desde + Number(parte) - 1]?.trim();
    return (
      <mark key={i} className={`rounded px-0.5 ${valor ? 'bg-[#EEF8D6] text-[#3F5E12]' : 'bg-amber-100 text-amber-800'}`}>
        {valor || `dato ${parte}`}
      </mark>
    );
  });
}

function Vista({ p, datos }: { p: PlantillaWhatsapp; datos: string[] }) {
  const nh = p.encabezado ? [...p.encabezado.matchAll(VARIABLE)].length : 0;
  return (
    <div className="rounded-2xl bg-[#E9F3E1] p-3">
      <div className="ml-auto max-w-[92%] rounded-2xl rounded-tr-md bg-white px-3 py-2 text-[13.5px] leading-[1.4] text-[#141613] shadow-sm">
        {p.encabezado ? <p className="mb-1 font-semibold">{llenar(p.encabezado, datos)}</p> : null}
        <p className="whitespace-pre-wrap break-words">{llenar(p.cuerpo, datos, nh)}</p>
        {p.pie ? <p className="mt-1.5 text-[11.5px] text-[#7C8176]">{p.pie}</p> : null}
        {p.botones.length ? (
          <div className="mt-2 flex flex-col gap-1 border-t border-[#F0F1EC] pt-1.5">
            {p.botones.map((b) => (
              <span key={b} className="text-center text-[13px] font-medium text-sky-600">
                {b}
              </span>
            ))}
          </div>
        ) : null}
      </div>
    </div>
  );
}

export function HojaPlantilla({
  abierta,
  onCerrar,
  contactoId,
  primerNombre,
  lineas,
  lineaInicial,
  onEnviada,
}: {
  abierta: boolean;
  onCerrar: () => void;
  contactoId: string;
  /** Para llenar de una vez el primer dato (casi siempre es el nombre). */
  primerNombre: string | null;
  lineas: LineaWhatsapp[];
  lineaInicial: string | null;
  onEnviada: (mensajes: MensajeVista[]) => void;
}) {
  const [linea, setLinea] = useState<string | null>(lineaInicial ?? lineas[0]?.id ?? null);
  const [lista, setLista] = useState<PlantillaWhatsapp[] | null>(lineas.length ? null : []);
  const [error, setError] = useState<string | null>(lineas.length ? null : 'WhatsApp todavía no está conectado en Zernio.');
  const [elegida, setElegida] = useState<PlantillaWhatsapp | null>(null);
  const [datos, setDatos] = useState<string[]>([]);
  const [enviando, setEnviando] = useState(false);
  const [errorEnvio, setErrorEnvio] = useState<string | null>(null);
  const pedido = useRef(0);

  // Se monta cada vez que se abre (Conversacion la dibuja solo abierta): arranca de cero.
  const cargar = useCallback(() => {
    if (!lineas.length) return;
    const n = ++pedido.current;
    api<{ plantillas: PlantillaWhatsapp[] }>(`/api/bandeja/plantillas${linea ? `?cuentaId=${encodeURIComponent(linea)}` : ''}`, { cache: 'no-store' })
      .then((r) => {
        if (n !== pedido.current) return;
        setError(null);
        setLista(r.plantillas);
      })
      .catch((e) => {
        if (n === pedido.current) setError(mensajeError(e, 'No se pudieron cargar las plantillas.'));
      });
  }, [linea, lineas.length]);

  useEffect(() => {
    cargar();
  }, [cargar]);

  function reintentar() {
    setError(null);
    setLista(null);
    cargar();
  }

  const aprobadas = useMemo(() => (lista ?? []).filter((p) => p.estado === 'APPROVED'), [lista]);
  const enRevision = (lista ?? []).filter((p) => p.estado === 'PENDING' || p.estado === 'IN_APPEAL').length;

  function elegir(p: PlantillaWhatsapp) {
    setElegida(p);
    setErrorEnvio(null);
    setDatos(Array.from({ length: p.variables }, (_, i) => (i === 0 && primerNombre ? primerNombre : '')));
  }

  const completos = elegida ? datos.length >= elegida.variables && datos.every((d) => d.trim()) : false;

  async function enviar() {
    if (!elegida || !completos || enviando) return;
    setEnviando(true);
    setErrorEnvio(null);
    try {
      const r = await api<{ mensajes: MensajeVista[] }>(`/api/bandeja/${contactoId}/plantilla`, {
        method: 'POST',
        body: { nombre: elegida.nombre, idioma: elegida.idioma, parametros: datos.map((d) => d.trim()), cuentaId: linea },
      });
      onEnviada(r.mensajes);
    } catch (e) {
      setErrorEnvio(mensajeError(e, 'No se pudo enviar la plantilla.'));
    } finally {
      setEnviando(false);
    }
  }

  const ayuda = elegida ? pistas(elegida) : [];

  return (
    <Hoja
      abierta={abierta}
      onCerrar={onCerrar}
      ancho="sm:max-w-lg"
      titulo={
        elegida ? (
          <span className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setElegida(null)}
              aria-label="Elegir otra plantilla"
              className="-ml-2 grid h-9 w-9 place-items-center rounded-lg text-[#7C8176] transition hover:bg-[#F6F7F2] hover:text-[#141613]"
            >
              <ChevronLeft className="h-5 w-5" aria-hidden />
            </button>
            Enviar plantilla
          </span>
        ) : (
          'Enviar plantilla de WhatsApp'
        )
      }
      descripcion="Elegí una plantilla aprobada por Meta para escribirle por WhatsApp."
      mostrarDescripcion={!elegida}
      pie={
        elegida ? (
          <div>
            {errorEnvio ? (
              <p role="alert" className="mb-2 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">
                {errorEnvio}
              </p>
            ) : null}
            <button
              type="button"
              onClick={() => void enviar()}
              disabled={!completos || enviando}
              className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-full bg-[#141613] px-4 text-sm font-semibold text-white transition hover:bg-black disabled:opacity-50"
            >
              {enviando ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Send className="h-4 w-4" aria-hidden />}
              {enviando ? 'Enviando…' : 'Enviar por WhatsApp'}
            </button>
            <p className="mt-2 text-center text-[11px] leading-snug text-[#A3A79C]">Meta cobra cada plantilla entregada. El asistente se pausa 12 h con esta persona al enviarla.</p>
          </div>
        ) : undefined
      }
    >
      {lineas.length > 1 && !elegida ? (
        <div role="group" aria-label="Línea de WhatsApp" className="mb-3 flex flex-wrap gap-1.5">
          {lineas.map((l) => (
            <button
              key={l.id}
              type="button"
              aria-pressed={l.id === linea}
              onClick={() => {
                if (l.id === linea) return;
                setLista(null);
                setError(null);
                setLinea(l.id);
              }}
              className={`inline-flex h-9 items-center rounded-full px-3.5 text-[13px] font-medium transition ${
                l.id === linea ? 'bg-[#141613] text-white' : 'bg-white text-[#3D4238] ring-1 ring-inset ring-black/[0.08]'
              }`}
            >
              Desde {l.etiqueta}
            </button>
          ))}
        </div>
      ) : null}
      {elegida ? (
        <div className="space-y-4">
          <Vista p={elegida} datos={datos} />
          {elegida.variables ? (
            <div className="space-y-3">
              {datos.map((d, i) => (
                <label key={i} className="block">
                  <span className="text-[12px] font-medium text-[#7C8176]">
                    Dato {i + 1}
                    {ayuda[i] ? <span className="font-normal text-[#A3A79C]"> · {ayuda[i]}</span> : null}
                  </span>
                  <input
                    value={d}
                    onChange={(e) => setDatos((prev) => prev.map((x, j) => (j === i ? e.target.value : x)))}
                    maxLength={300}
                    autoFocus={i === (primerNombre ? 1 : 0)}
                    className={`${CLASE_INPUT} mt-1`}
                    placeholder={i === 0 ? 'Nombre de la persona' : 'Escribí el dato'}
                  />
                </label>
              ))}
            </div>
          ) : (
            <p className="text-xs text-[#7C8176]">Esta plantilla no lleva datos: sale tal cual.</p>
          )}
        </div>
      ) : lista === null && !error ? (
        <Cargando texto="Cargando plantillas…" />
      ) : error && !lista?.length ? (
        <ErrorCaja mensaje={error} onReintentar={lineas.length ? reintentar : undefined} />
      ) : aprobadas.length === 0 ? (
        <div className="py-4 text-center">
          <FileText className="mx-auto h-8 w-8 text-[#D2D4CC]" aria-hidden />
          <p className="mt-2 text-sm font-medium text-[#141613]">Todavía no hay plantillas aprobadas</p>
          <p className="mx-auto mt-1 max-w-xs text-xs leading-snug text-[#7C8176]">
            {enRevision ? `Hay ${enRevision} en revisión. Meta tarda hasta 24 horas en aprobarlas.` : 'Creá una y mandala a revisión de Meta (tarda hasta 24 horas).'}
          </p>
          <Link href="/plantillas" onClick={onCerrar} className="mt-3 inline-flex h-10 items-center rounded-lg px-3 text-sm font-medium text-[#4A6B17] underline underline-offset-2">
            Ver plantillas
          </Link>
        </div>
      ) : (
        <div>
          <ul className="space-y-2">
            {aprobadas.map((p) => (
              <li key={`${p.nombre}-${p.idioma}`}>
                <button
                  type="button"
                  onClick={() => elegir(p)}
                  className="w-full rounded-[17px] border border-[#E9ECE3] bg-white px-[15px] py-3 text-left transition hover:border-[#C6F36B] hover:bg-[#F8FBEF] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4D6E16]/50"
                >
                  <span className="flex items-center justify-between gap-2">
                    <span className="truncate text-[13px] font-semibold text-[#141613]">{p.nombre.replace(/_/g, ' ')}</span>
                    <span className="shrink-0 text-[11px] font-medium uppercase text-[#A3A79C]">{p.idioma}</span>
                  </span>
                  <span className="mt-0.5 line-clamp-2 block text-[12.5px] leading-snug text-[#3D4238]">{p.cuerpo}</span>
                </button>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-center text-[11.5px] text-[#7C8176]">
            {enRevision ? `${enRevision} más en revisión de Meta · ` : ''}
            <Link href="/plantillas" onClick={onCerrar} className="font-medium text-[#4A6B17] underline underline-offset-2">
              Administrar plantillas
            </Link>
          </p>
        </div>
      )}
    </Hoja>
  );
}
