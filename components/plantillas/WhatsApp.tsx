'use client';

import { useEffect, useMemo, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { MessageCircle, Plus, RefreshCw, Send, Loader2, PlugZap } from 'lucide-react';
import type { ListaWhatsApp, PlantillaWhatsApp } from '@/lib/plantillas/whatsapp';
import { cantidadDatos, nombreMeta, revisarPlantillaWhatsApp, MAX_CORTO_WA, MAX_CUERPO_WA, type BorradorWhatsApp } from '@/lib/plantillas/reglas';
import { BOTON_CLARO, BOTON_OSCURO, ChipEstado, M_LISTA, TARJETA, type Tono } from '@/components/panel/disenio';
import { CLASE_BOTON_PRIMARIO, CLASE_BOTON_SECUNDARIO, CLASE_INPUT, Cargando, ErrorCaja, Hoja, api, mensajeError } from '@/components/panel/comun';
import { LG_CAMPO, LG_ROTULO } from '@/components/panel/disenio';

// Plantillas de WhatsApp: viven en Meta y se leen en vivo por Zernio. Son la única forma de
// escribirle a alguien fuera de las 24 horas. Crear una la manda a revisión de Meta, y eso
// solo pasa con el botón "Enviar a revisión de Meta".

const ESTADOS: Record<string, { label: string; tono: Tono; nota: string }> = {
  APPROVED: { label: 'Aprobada', tono: 'lima', nota: 'Lista para usar en automatizaciones y en la bandeja.' },
  PENDING: { label: 'En revisión', tono: 'cielo', nota: 'Meta responde en hasta 24 h.' },
  IN_APPEAL: { label: 'En revisión', tono: 'cielo', nota: 'Apelada: Meta la revisa de nuevo.' },
  REJECTED: { label: 'Rechazada', tono: 'rojo', nota: 'Creá otra con el texto corregido.' },
  PAUSED: { label: 'Pausada', tono: 'ambar', nota: 'Meta la pausó por quejas. Vuelve sola en unas horas.' },
  DISABLED: { label: 'Desactivada', tono: 'gris', nota: 'Meta la desactivó: creá otra con otro texto.' },
};
const estadoDe = (e: string) => ESTADOS[e] ?? { label: e || 'Sin estado', tono: 'gris' as Tono, nota: '' };

function Burbuja({ encabezado, cuerpo, pie, ejemplos }: { encabezado?: string | null; cuerpo: string; pie?: string | null; ejemplos?: string[] }) {
  const partes = cuerpo.split(/(\{\{\s*\d+\s*\}\})/g);
  return (
    <div className="rounded-xl bg-[#EFEAE2] px-3 py-3" style={{ backgroundImage: 'radial-gradient(rgba(84,72,56,0.07) 1px, transparent 1px)', backgroundSize: '12px 12px' }}>
      <div className="w-fit max-w-[92%] rounded-lg rounded-tl-none bg-white px-2.5 pb-2 pt-1.5 shadow-[0_1px_0.5px_rgba(11,20,26,0.13)]">
        {encabezado?.trim() ? <p className="mb-0.5 text-[14.5px] font-bold text-[#111B21]">{encabezado}</p> : null}
        <p className={`whitespace-pre-wrap break-words text-[14px] leading-[1.4] ${cuerpo.trim() ? 'text-[#111B21]' : 'italic text-[#8696A0]'}`}>
          {cuerpo.trim()
            ? partes.map((p, i) => {
                const m = /\{\{\s*(\d+)\s*\}\}/.exec(p);
                if (!m) return p;
                const ej = ejemplos?.[Number(m[1]) - 1]?.trim();
                return (
                  <span key={i} className="rounded-md bg-[#E3F4BE] px-1 font-medium text-[#3F5E12]">
                    {ej || p}
                  </span>
                );
              })
            : 'Escribí el mensaje para verlo acá.'}
        </p>
        {pie?.trim() ? <p className="mt-1 text-[12.5px] text-[#667781]">{pie}</p> : null}
      </div>
    </div>
  );
}

export function PlantillasWhatsApp() {
  const [datos, setDatos] = useState<ListaWhatsApp | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cargando, setCargando] = useState(true);
  const [nueva, setNueva] = useState(false);
  const [vuelta, setVuelta] = useState(0);

  // Lectura en vivo de Meta (por Zernio). "Actualizar" pide otra vuelta.
  useEffect(() => {
    let vivo = true;
    api<ListaWhatsApp>('/api/plantillas/whatsapp')
      .then((r) => {
        if (!vivo) return;
        setDatos(r);
        setError(null);
      })
      .catch((e) => vivo && setError(mensajeError(e, 'No se pudieron leer las plantillas de WhatsApp.')))
      .finally(() => vivo && setCargando(false));
    return () => {
      vivo = false;
    };
  }, [vuelta]);

  const cargar = () => {
    setCargando(true);
    setVuelta((n) => n + 1);
  };

  if (error) return <ErrorCaja mensaje={error} onReintentar={cargar} />;
  if (!datos) return <Cargando texto="Leyendo las plantillas de Meta…" />;

  if (!datos.conectado) {
    return (
      <div className="rounded-[19px] border border-[#E9ECE3] bg-white px-5 py-10 text-center lg:rounded-[20px] lg:border-dashed lg:border-[#DCDED6] lg:bg-white/60 lg:py-16">
        <span className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-[#EEF8D6] text-[#4A6B17]">
          <MessageCircle className="h-5 w-5" aria-hidden />
        </span>
        <p className="mt-3 text-[15px] font-semibold text-[#141613]">WhatsApp todavía no está conectado</p>
        <p className="mx-auto mt-1 max-w-md text-[13px] leading-relaxed text-[#7C8176]">
          Las plantillas viven en la cuenta de WhatsApp Business de cada línea. Cuando conectés las líneas en Conexiones, acá vas a ver las que Meta
          aprobó y vas a poder crear nuevas para los recordatorios de reserva.
        </p>
        {datos.error ? <p className="mx-auto mt-2 max-w-md text-[12px] text-[#B03A0B]">{datos.error}</p> : null}
        <Link href="/conexiones" className={`mt-4 ${BOTON_OSCURO} max-lg:min-h-11`}>
          <PlugZap className="h-4 w-4" aria-hidden /> Ir a Conexiones
        </Link>
      </div>
    );
  }

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <p className="text-[13px] text-[#7C8176]">
          {datos.cuentas.map((c) => c.telefono ?? c.nombre).join(' · ')} · {datos.plantillas.length} {datos.plantillas.length === 1 ? 'plantilla' : 'plantillas'}
        </p>
        <div className="flex gap-2">
          <button type="button" onClick={cargar} disabled={cargando} className={BOTON_CLARO}>
            <RefreshCw className={`h-4 w-4 ${cargando ? 'animate-spin' : ''}`} aria-hidden /> Actualizar
          </button>
          <button type="button" onClick={() => setNueva(true)} className={BOTON_OSCURO}>
            <Plus className="h-4 w-4" aria-hidden /> Nueva
          </button>
        </div>
      </div>
      {datos.error ? <ErrorCaja mensaje={`Una de las líneas no respondió: ${datos.error}`} /> : null}
      {!datos.plantillas.length ? (
        <div className="rounded-[20px] border border-dashed border-[#DCDED6] bg-white/60 px-4 py-12 text-center text-[13px] text-[#7C8176]">
          Todavía no hay plantillas en Meta. Creá la primera, por ejemplo el recordatorio del día antes de la llegada.
        </div>
      ) : (
        <>
          <ul className={`lg:hidden ${M_LISTA}`}>
            {datos.plantillas.map((p) => (
              <li key={`${p.cuentaId}-${p.id}`} className="py-3">
                <div className="flex items-center gap-2">
                  <span className="min-w-0 flex-1 truncate text-[14px] font-semibold text-[#151914]">{p.nombre}</span>
                  <ChipEstado tono={estadoDe(p.estado).tono}>{estadoDe(p.estado).label}</ChipEstado>
                </div>
                <p className="mb-2 mt-0.5 text-[11.5px] text-[#6F7568]">
                  {p.idioma} · {p.cuenta}
                </p>
                <Burbuja encabezado={p.encabezado} cuerpo={p.cuerpo} pie={p.pie} />
              </li>
            ))}
          </ul>
          <ul className="hidden gap-5 lg:grid lg:grid-cols-2 2xl:grid-cols-3">
            {datos.plantillas.map((p) => (
              <TarjetaWhatsApp key={`${p.cuentaId}-${p.id}`} p={p} />
            ))}
          </ul>
        </>
      )}
      <HojaNuevaWhatsApp
        abierta={nueva}
        cuentas={datos.cuentas}
        existentes={datos.plantillas}
        onCerrar={() => setNueva(false)}
        onCreada={() => {
          setNueva(false);
          cargar();
        }}
      />
    </div>
  );
}

function TarjetaWhatsApp({ p }: { p: PlantillaWhatsApp }) {
  const e = estadoDe(p.estado);
  return (
    <li className={`flex flex-col border p-5 ${TARJETA}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="truncate font-mono text-[14px] font-semibold text-[#141613]">{p.nombre}</h3>
          <p className="mt-0.5 text-[12.5px] text-[#7C8176]">
            {p.categoria === 'UTILITY' ? 'Servicio' : p.categoria === 'MARKETING' ? 'Seguimiento / promoción' : p.categoria} · {p.idioma} · {p.cuenta}
          </p>
        </div>
        <ChipEstado tono={e.tono}>{e.label}</ChipEstado>
      </div>
      <div className="mt-4">
        <Burbuja encabezado={p.encabezado} cuerpo={p.cuerpo} pie={p.pie} />
      </div>
      {p.motivo ? <p className="mt-3 rounded-xl bg-[#FCEAE2] px-3 py-2 text-[12.5px] text-[#B03A0B]">Motivo de Meta: {p.motivo}</p> : null}
      <p className="mt-auto pt-3 text-[12.5px] text-[#7C8176]">{e.nota}</p>
    </li>
  );
}

const VACIA: BorradorWhatsApp = { nombre: '', categoria: 'UTILITY', idioma: 'es', encabezado: '', cuerpo: '', ejemplos: [], pie: '' };

function Campo({ label, error, ayuda, children }: { label: ReactNode; error?: string | null; ayuda?: ReactNode; children: ReactNode }) {
  return (
    <label className="block min-w-0">
      <span className={`mb-1.5 block text-[12px] font-medium text-[#7C8176] ${LG_ROTULO}`}>{label}</span>
      {children}
      {error ? <span className="mt-1 block text-[12px] font-medium text-[#C2410C]">{error}</span> : null}
      {ayuda ? <span className="mt-1 block text-[11.5px] text-[#A3A79C]">{ayuda}</span> : null}
    </label>
  );
}

function HojaNuevaWhatsApp({
  abierta,
  cuentas,
  existentes,
  onCerrar,
  onCreada,
}: {
  abierta: boolean;
  cuentas: ListaWhatsApp['cuentas'];
  existentes: PlantillaWhatsApp[];
  onCerrar: () => void;
  onCreada: () => void;
}) {
  const [b, setB] = useState<BorradorWhatsApp>(VACIA);
  const [cuentaId, setCuentaId] = useState(cuentas[0]?.id ?? '');
  const [intento, setIntento] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const r = useMemo(() => revisarPlantillaWhatsApp(b, existentes.filter((p) => p.cuentaId === cuentaId)), [b, existentes, cuentaId]);
  const n = cantidadDatos(b.cuerpo.trim());
  const poner = <K extends keyof BorradorWhatsApp>(k: K, v: BorradorWhatsApp[K]) => {
    setB((x) => ({ ...x, [k]: v }));
    setError(null);
  };
  const INPUT = `${CLASE_INPUT} ${LG_CAMPO}`;

  async function enviar() {
    setIntento(true);
    if (!r.valida || !cuentaId) return;
    setEnviando(true);
    setError(null);
    try {
      await api('/api/plantillas/whatsapp', { method: 'POST', body: { ...b, cuentaId } });
      setB(VACIA);
      setIntento(false);
      onCreada();
    } catch (e) {
      setError(mensajeError(e, 'No se pudo enviar a revisión.'));
    } finally {
      setEnviando(false);
    }
  }

  return (
    <Hoja
      abierta={abierta}
      onCerrar={() => !enviando && onCerrar()}
      titulo="Nueva plantilla de WhatsApp"
      descripcion="Meta la revisa antes de poder usarla (hasta 24 horas)."
      mostrarDescripcion
      ancho="sm:max-w-lg lg:max-w-[920px]"
      pie={
        <div className="space-y-2">
          {error ? <ErrorCaja mensaje={error} /> : null}
          <div className="flex items-center gap-2">
            <p className="mr-auto hidden text-[12.5px] text-[#7C8176] lg:block">Se envía a Meta solo con este botón.</p>
            <button type="button" onClick={onCerrar} disabled={enviando} className={CLASE_BOTON_SECUNDARIO}>
              Cancelar
            </button>
            <button type="button" onClick={() => void enviar()} disabled={enviando} className={`${CLASE_BOTON_PRIMARIO} max-lg:flex-1`}>
              {enviando ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Send className="h-4 w-4" aria-hidden />}
              Enviar a revisión de Meta
            </button>
          </div>
        </div>
      }
    >
      <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_320px] lg:gap-7">
        <div className="space-y-4">
          {cuentas.length > 1 ? (
            <Campo label="Línea de WhatsApp">
              <select className={INPUT} value={cuentaId} onChange={(e) => setCuentaId(e.target.value)}>
                {cuentas.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.telefono ?? c.nombre}
                  </option>
                ))}
              </select>
            </Campo>
          ) : null}
          <Campo label="Nombre" error={intento ? r.nombre : null} ayuda={nombreMeta(b.nombre) ? `Se guarda como ${nombreMeta(b.nombre)}` : 'Meta lo guarda en minúsculas con guiones bajos.'}>
            <input className={INPUT} value={b.nombre} onChange={(e) => poner('nombre', e.target.value)} placeholder="Recordatorio de llegada" maxLength={80} />
          </Campo>
          <div className="grid grid-cols-2 gap-3">
            <Campo label="Tipo">
              <select className={INPUT} value={b.categoria} onChange={(e) => poner('categoria', e.target.value as BorradorWhatsApp['categoria'])}>
                <option value="UTILITY">Servicio (reservas)</option>
                <option value="MARKETING">Seguimiento / promoción</option>
              </select>
            </Campo>
            <Campo label="Idioma">
              <select className={INPUT} value={b.idioma} onChange={(e) => poner('idioma', e.target.value)}>
                <option value="es">Español</option>
                <option value="en">English</option>
              </select>
            </Campo>
          </div>
          <Campo label="Título (opcional)" error={r.encabezado}>
            <input className={INPUT} value={b.encabezado} onChange={(e) => poner('encabezado', e.target.value)} maxLength={MAX_CORTO_WA} />
          </Campo>
          <Campo label={`Mensaje (${b.cuerpo.length}/${MAX_CUERPO_WA})`} error={intento ? r.cuerpo : null} ayuda="Los datos que cambian van como {{1}}, {{2}}… (por ejemplo el nombre).">
            <textarea className={`${INPUT} min-h-[140px] resize-y`} value={b.cuerpo} onChange={(e) => poner('cuerpo', e.target.value)} maxLength={MAX_CUERPO_WA} placeholder="Hola {{1}}, te esperamos mañana en Natural Lodge Caño Negro. El check-in es desde las 2:00 p. m." />
          </Campo>
          {n > 0 ? (
            <div className="space-y-3 rounded-2xl bg-[#F6F7F2] p-4">
              <p className="text-[12.5px] text-[#7C8176]">Meta pide un ejemplo de cada dato para revisarla.</p>
              {Array.from({ length: n }, (_, i) => (
                <Campo key={i} label={`Ejemplo para {{${i + 1}}}`} error={intento ? r.ejemplos[i] : null}>
                  <input className={INPUT} value={b.ejemplos[i] ?? ''} onChange={(e) => poner('ejemplos', Object.assign([...b.ejemplos], { [i]: e.target.value }))} placeholder={i === 0 ? 'Ana' : ''} />
                </Campo>
              ))}
            </div>
          ) : null}
          <Campo label="Pie (opcional)" error={r.pie}>
            <input className={INPUT} value={b.pie} onChange={(e) => poner('pie', e.target.value)} maxLength={MAX_CORTO_WA} placeholder="Natural Lodge Caño Negro" />
          </Campo>
        </div>
        <aside className="mt-6 lg:sticky lg:top-0 lg:mt-0 lg:self-start">
          <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#7C8176]">Así se verá</p>
          <Burbuja encabezado={b.encabezado} cuerpo={b.cuerpo} pie={b.pie} ejemplos={b.ejemplos} />
        </aside>
      </div>
    </Hoja>
  );
}
