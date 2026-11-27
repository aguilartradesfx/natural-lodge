'use client';

import { forwardRef, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { ArrowUpRight, Bot, FileText, Image as IconoImagen, Loader2, Mic, Paperclip, Phone, StickyNote, Video } from 'lucide-react';
import { CLASE_BOTON_PRIMARIO, CLASE_BOTON_SECUNDARIO, CLASE_INPUT, ErrorCaja, TIPO_ACTIVIDAD_LABEL, api, horaCorta, mensajeError } from '@/components/panel/comun';
import { ETIQUETA, LG_BOTON_CLARO, LG_BOTON_OSCURO, LG_CAMPO, TARJETA } from '@/components/panel/disenio';
import type { Actividad } from '@/lib/crm/tipos';
import { FILTROS_HISTORIAL, TIPOS_BURBUJA, adjuntosDe, autorDe, cursorDe, type ClaseAdjunto, type FiltroHistorial } from '@/lib/contactos/historial';
import type { PersonaFicha } from '@/lib/contactos/ficha';
import { ICONO_ACTIVIDAD, TextoLargo, diaCR } from '../piezas';

// Historial de la ficha: todo lo que le pasó al contacto, de lo más nuevo a lo más viejo,
// agrupado por día de Costa Rica. Mensajes como burbujas (lo que entra a la izquierda, lo
// que sale a la derecha, con canal y quién lo escribió); notas, llamadas y eventos como
// filas. Arriba, "Agregar nota" / "Registrar llamada". Abajo, "Ver más".

export type TipoRegistro = 'nota' | 'llamada';

const BURBUJA = new Set(TIPOS_BURBUJA);
const ms = (iso: string) => Date.parse(iso);

function ordenar(xs: Actividad[]): Actividad[] {
  const vistos = new Set<string>();
  return xs
    .filter((a) => (vistos.has(a.id) ? false : (vistos.add(a.id), true)))
    .sort((a, b) => ms(b.ocurrio_at) - ms(a.ocurrio_at) || (a.id < b.id ? 1 : -1));
}

/** "Hoy", "Ayer", "lun 3 nov", "3 nov 2025". */
function etiquetaDia(clave: string, hoy: string, ayer: string): string {
  if (clave === hoy) return 'Hoy';
  if (clave === ayer) return 'Ayer';
  const fecha = new Date(`${clave}T12:00:00Z`);
  const mismoAnio = clave.slice(0, 4) === hoy.slice(0, 4);
  return new Intl.DateTimeFormat('es-CR', { timeZone: 'UTC', day: 'numeric', month: 'short', ...(mismoAnio ? { weekday: 'short' } : { year: 'numeric' }) })
    .format(fecha)
    .replace(/[.,]/g, '');
}

interface Estado {
  filtro: FiltroHistorial;
  items: Actividad[];
  hayMas: boolean;
  total: number | null;
}

export const Historial = forwardRef<
  HTMLTextAreaElement,
  {
    contactoId: string;
    inicial: { actividades: Actividad[]; hayMas: boolean; total: number };
    equipo: PersonaFicha[];
    tipo: TipoRegistro;
    onTipo: (t: TipoRegistro) => void;
    onGuardada: () => void;
    className?: string;
  }
>(function Historial({ contactoId, inicial, equipo, tipo, onTipo, onGuardada, className = '' }, compositor) {
  const [estado, setEstado] = useState<Estado>({ filtro: 'todo', items: ordenar(inicial.actividades), hayMas: inicial.hayMas, total: inicial.total });
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [texto, setTexto] = useState('');
  const [guardando, setGuardando] = useState(false);
  const [errorGuardar, setErrorGuardar] = useState<string | null>(null);
  const pedido = useRef(0);

  // Cuando la ficha se recarga (router.refresh), la primera página nueva se junta con lo
  // más viejo que ya se había traído con "Ver más". Con otro filtro, se pide de nuevo.
  const filtroRef = useRef(estado.filtro);
  filtroRef.current = estado.filtro;
  useEffect(() => {
    if (filtroRef.current === 'todo') {
      setEstado((e) => {
        if (e.filtro !== 'todo') return e;
        const nuevas = inicial.actividades;
        const corte = nuevas.length ? ms(nuevas[nuevas.length - 1].ocurrio_at) : Infinity;
        const viejas = inicial.hayMas ? e.items.filter((a) => ms(a.ocurrio_at) < corte) : [];
        return { ...e, items: ordenar([...nuevas, ...viejas]), hayMas: viejas.length ? e.hayMas : inicial.hayMas, total: inicial.total };
      });
    } else {
      void pedir(filtroRef.current, null, true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inicial]);

  async function pedir(filtro: FiltroHistorial, antes: string | null, reemplazar: boolean) {
    const n = ++pedido.current;
    setCargando(true);
    setError(null);
    try {
      const q = new URLSearchParams({ filtro });
      if (antes) q.set('antes', antes);
      const r = await api<{ actividades: Actividad[]; hayMas: boolean; total: number | null }>(`/api/contactos/${contactoId}/actividades?${q.toString()}`);
      if (n !== pedido.current) return;
      setEstado((e) => ({
        filtro,
        items: reemplazar ? ordenar(r.actividades) : ordenar([...e.items, ...r.actividades]),
        hayMas: r.hayMas,
        total: r.total ?? e.total,
      }));
    } catch (err) {
      if (n === pedido.current) setError(mensajeError(err, 'No se pudo cargar el historial.'));
    } finally {
      if (n === pedido.current) setCargando(false);
    }
  }

  function cambiarFiltro(f: FiltroHistorial) {
    if (f === estado.filtro) return;
    setEstado((e) => ({ ...e, filtro: f, items: f === 'todo' ? ordenar(inicial.actividades) : [], hayMas: f === 'todo' ? inicial.hayMas : false, total: f === 'todo' ? inicial.total : null }));
    if (f !== 'todo') void pedir(f, null, true);
  }

  function verMas() {
    const ultima = estado.items[estado.items.length - 1];
    if (!ultima || cargando) return;
    void pedir(estado.filtro, cursorDe(ultima), false);
  }

  async function guardar(e?: FormEvent) {
    e?.preventDefault();
    const contenido = texto.trim();
    if (!contenido || guardando) return;
    setGuardando(true);
    setErrorGuardar(null);
    try {
      const r = await api<{ actividad: Actividad }>(`/api/contactos/${contactoId}/actividades`, { method: 'POST', body: { tipo, contenido } });
      setTexto('');
      setEstado((x) => (x.filtro === 'todo' || x.filtro === 'notas' ? { ...x, items: ordenar([r.actividad, ...x.items]), total: x.total !== null ? x.total + 1 : null } : x));
      onGuardada();
    } catch (err) {
      setErrorGuardar(mensajeError(err, 'No se pudo guardar.'));
    } finally {
      setGuardando(false);
    }
  }

  const hoy = diaCR();
  const ayer = diaCR(new Date(Date.now() - 86_400_000));
  const grupos = useMemo(() => {
    const out: { clave: string; items: Actividad[] }[] = [];
    for (const a of estado.items) {
      const k = diaCR(a.ocurrio_at);
      const ult = out[out.length - 1];
      if (ult && ult.clave === k) ult.items.push(a);
      else out.push({ clave: k, items: [a] });
    }
    return out;
  }, [estado.items]);

  return (
    <section
      aria-labelledby="historial-titulo"
      className={`min-w-0 rounded-[19px] border border-[#E9ECE3] bg-white ${TARJETA} xl:sticky xl:top-[88px] xl:flex xl:max-h-[calc(100dvh-104px)] xl:flex-col xl:overflow-hidden ${className}`}
    >
      <header className="flex min-h-[52px] flex-wrap items-center justify-between gap-x-2 gap-y-1 px-[17px] pt-1 max-sm:pb-2 lg:min-h-[56px] lg:shrink-0 lg:flex-nowrap lg:px-5 lg:pt-0">
        <h2 id="historial-titulo" className={`text-[16px]/5 font-semibold tracking-[-0.02em] text-[#151914] ${ETIQUETA}`}>
          Historial
          {estado.total ? <span className="ml-2 font-normal normal-case tracking-normal text-[#A3A79C] tabular-nums">{new Intl.NumberFormat('es-CR').format(estado.total)}</span> : null}
        </h2>
        <div role="group" aria-label="Qué mostrar" className="flex gap-0.5 rounded-full bg-[#F3F4EF] p-1 max-sm:w-full max-sm:[&>button]:flex-1">
          {FILTROS_HISTORIAL.map((f) => (
            <button
              key={f.id}
              type="button"
              aria-pressed={estado.filtro === f.id}
              onClick={() => cambiarFiltro(f.id)}
              className={`h-8 rounded-full px-2.5 text-[12px] font-medium transition max-lg:min-h-9 lg:px-3 lg:text-[12.5px] ${
                estado.filtro === f.id ? 'bg-[#141613] text-white' : 'text-[#7C8176] hover:text-[#141613]'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </header>

      <form onSubmit={guardar} className="space-y-2.5 border-b border-[#E9ECE3] px-[17px] pb-4 pt-1 lg:shrink-0 lg:space-y-2 lg:border-[#E6E7E0] lg:px-5">
        <div role="group" aria-label="Qué anotar" className="inline-flex rounded-[13px] border border-[#E9ECE3] bg-[#F4F5EF] p-1 lg:rounded-full lg:border-0 lg:bg-[#EFF0EA]">
          {(
            [
              { id: 'nota', label: 'Agregar nota', icono: StickyNote },
              { id: 'llamada', label: 'Registrar llamada', icono: Phone },
            ] as const
          ).map((o) => (
            <button
              key={o.id}
              type="button"
              aria-pressed={tipo === o.id}
              onClick={() => onTipo(o.id)}
              className={`inline-flex h-10 items-center gap-1.5 rounded-[10px] px-3 text-[12px] font-medium transition lg:h-8 lg:rounded-full lg:px-3.5 lg:text-[13px] ${
                tipo === o.id ? 'bg-[#141613] text-white' : 'text-[#6F7568] hover:text-[#141613]'
              }`}
            >
              <o.icono className="h-3.5 w-3.5" aria-hidden />
              {o.label}
            </button>
          ))}
        </div>
        <textarea
          ref={compositor}
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
              e.preventDefault();
              void guardar();
            }
          }}
          rows={3}
          placeholder={tipo === 'nota' ? 'Escribí una nota para el equipo…' : '¿Qué se habló en la llamada?'}
          aria-label={tipo === 'nota' ? 'Nota' : 'Resumen de la llamada'}
          className={`${CLASE_INPUT} min-h-[84px] resize-y ${LG_CAMPO} lg:rounded-2xl lg:bg-[#FAFAF7] lg:px-4 lg:py-3 lg:focus:bg-white`}
        />
        {errorGuardar ? (
          <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-[12.5px] text-red-700">
            {errorGuardar}
          </p>
        ) : null}
        <div className="flex justify-end max-lg:[&>button]:w-full lg:items-center lg:justify-between">
          <span className="hidden text-[12px] text-[#A3A79C] lg:inline">Solo la ve el equipo · ⌘ + Enter para guardar</span>
          <button type="submit" disabled={!texto.trim() || guardando} className={`${CLASE_BOTON_PRIMARIO} ${LG_BOTON_OSCURO}`}>
            {guardando ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
            {tipo === 'nota' ? 'Guardar nota' : 'Guardar llamada'}
          </button>
        </div>
      </form>

      <div className="px-3.5 pb-3.5 pt-1 lg:px-5 lg:pb-5 xl:min-h-0 xl:flex-1 xl:overflow-y-auto xl:overscroll-contain">
        {error ? (
          <div className="pt-3">
            <ErrorCaja mensaje={error} onReintentar={() => pedir(estado.filtro, null, true)} />
          </div>
        ) : null}
        {estado.items.length === 0 ? (
          cargando ? (
            <p className="flex items-center justify-center gap-2 py-10 text-[13px] text-[#A3A79C]">
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Cargando…
            </p>
          ) : (
            <p className="py-10 text-center text-[13px] text-[#A3A79C]">
              {estado.filtro === 'todo' ? 'Todavía no hay historial.' : estado.filtro === 'mensajes' ? 'Sin mensajes con esta persona.' : estado.filtro === 'notas' ? 'Sin notas ni llamadas.' : 'Sin eventos del sistema.'}
            </p>
          )
        ) : (
          <ol aria-label="Actividades" aria-busy={cargando}>
            {grupos.map((g) => (
              <li key={g.clave}>
                <div className="flex items-center gap-2 py-2.5 lg:py-3">
                  <span className="h-px flex-1 bg-[#E9ECE3]" aria-hidden />
                  <span className="text-[11px] font-medium text-[#A3A79C] first-letter:uppercase">{etiquetaDia(g.clave, hoy, ayer)}</span>
                  <span className="h-px flex-1 bg-[#E9ECE3]" aria-hidden />
                </div>
                <ol className="space-y-2">
                  {g.items.map((a) => (
                    <li key={a.id}>{BURBUJA.has(a.tipo) ? <Burbuja a={a} equipo={equipo} /> : <FilaActividad a={a} equipo={equipo} />}</li>
                  ))}
                </ol>
              </li>
            ))}
          </ol>
        )}
        {estado.hayMas ? (
          <button type="button" onClick={verMas} disabled={cargando} className={`${CLASE_BOTON_SECUNDARIO} ${LG_BOTON_CLARO} mt-3 w-full`}>
            {cargando ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
            {cargando ? 'Cargando…' : 'Ver más'}
          </button>
        ) : null}
      </div>
    </section>
  );
});

const CANAL_TITULO: Partial<Record<Actividad['tipo'], string>> = {
  whatsapp: 'WhatsApp',
  instagram: 'Instagram',
  messenger: 'Messenger',
  sms: 'SMS',
  correo: 'Correo',
  resena: 'Reseña',
};

function Insignia({ autor, equipo }: { autor: string | null; equipo: PersonaFicha[] }) {
  const a = autorDe(autor, equipo);
  if (!a) return null;
  if (a.clase === 'bot') {
    return (
      <span className="inline-flex h-[18px] shrink-0 items-center gap-1 rounded-full bg-[#141613] px-1.5 text-[10.5px] font-semibold text-[#C6F36B]">
        <Bot className="h-3 w-3" aria-hidden />
        {a.texto}
      </span>
    );
  }
  if (a.clase === 'equipo') return <span className="min-w-0 truncate font-medium text-[#3D4238]">{a.texto}</span>;
  return <span className="inline-flex h-[18px] shrink-0 items-center rounded-full bg-white px-1.5 text-[10.5px] font-medium text-[#7C8176] ring-1 ring-inset ring-black/[0.08]">{a.texto}</span>;
}

/** Mensaje de un canal: lo que entra a la izquierda, lo que sale a la derecha. */
function Burbuja({ a, equipo }: { a: Actividad; equipo: PersonaFicha[] }) {
  const sale = a.direccion === 'saliente';
  const Icono = ICONO_ACTIVIDAD[a.tipo];
  const asunto = typeof a.datos?.asunto === 'string' && a.datos.asunto.trim() ? a.datos.asunto.trim() : null;
  const enlace = typeof a.datos?.enlace === 'string' && /^https?:\/\//i.test(a.datos.enlace) ? a.datos.enlace : null;
  const plataforma = typeof a.datos?.plataforma === 'string' ? a.datos.plataforma : null;
  const usuario = typeof a.datos?.usuario === 'string' ? a.datos.usuario : null;
  const fallido = a.datos?.estado === 'failed' || a.datos?.estado === 'error';
  const adjuntos = adjuntosDe(a.datos);
  const titulo =
    a.tipo === 'comentario'
      ? `Comentario${plataforma ? ` en ${plataforma === 'instagram' ? 'Instagram' : plataforma === 'facebook' ? 'Facebook' : plataforma}` : ''}`
      : (CANAL_TITULO[a.tipo] ?? TIPO_ACTIVIDAD_LABEL[a.tipo]);
  return (
    <div className={`flex ${sale ? 'justify-end pl-8' : 'justify-start pr-8'}`}>
      <div
        className={`min-w-0 max-w-full rounded-2xl px-3 py-2 sm:max-w-[85%] lg:max-w-[80%] lg:rounded-[18px] lg:px-3.5 lg:py-2.5 ${
          sale ? 'rounded-br-md bg-[#EEF8D6] ring-1 ring-inset ring-[#DDEFB8]' : 'rounded-bl-md bg-[#F3F4EF]'
        }`}
      >
        <p className="mb-0.5 flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-[#7C8176]">
          <Icono className="h-3 w-3 shrink-0" aria-hidden />
          <span className="shrink-0 font-medium">{titulo}</span>
          {usuario && !sale ? <span className="min-w-0 truncate">· {plataforma === 'instagram' ? `@${usuario.replace(/^@/, '')}` : usuario}</span> : null}
          {sale ? <Insignia autor={a.autor} equipo={equipo} /> : null}
          <span className="shrink-0">· {horaCorta(a.ocurrio_at)}</span>
          {fallido ? <span className="shrink-0 font-medium text-[#C2410C]">· No se entregó</span> : null}
        </p>
        {asunto ? <p className="mb-0.5 text-[13px] font-semibold text-[#141613]">{asunto}</p> : null}
        {a.contenido ? <TextoLargo texto={a.contenido} lineas={a.tipo === 'correo' ? 4 : 6} /> : null}
        {adjuntos.length ? <Adjuntos adjuntos={adjuntos} /> : null}
        {!a.contenido && !adjuntos.length ? <p className="text-[12px] italic text-[#A3A79C]">Sin texto guardado</p> : null}
        {enlace ? (
          <a href={enlace} target="_blank" rel="noreferrer" className="mt-1 inline-flex min-h-8 items-center gap-1 text-[12px] font-medium text-[#4A6B17] hover:underline">
            Ver la publicación <ArrowUpRight className="h-3.5 w-3.5" aria-hidden />
          </a>
        ) : null}
      </div>
    </div>
  );
}

/** Notas, llamadas, reservas, cambios de etapa, tareas y eventos del sistema. */
function FilaActividad({ a, equipo }: { a: Actividad; equipo: PersonaFicha[] }) {
  const Icono = ICONO_ACTIVIDAD[a.tipo];
  const nota = a.tipo === 'nota' || a.tipo === 'llamada';
  const autor = autorDe(a.autor, equipo);
  const adjuntos = adjuntosDe(a.datos);
  return (
    <div className={`flex gap-2.5 rounded-xl px-2.5 py-2 ${nota ? 'bg-[#FDF6E8] ring-1 ring-inset ring-[#F5E6C8]' : ''}`}>
      <span className={`mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full lg:h-7 lg:w-7 ${nota ? 'bg-[#FDF1DC] text-[#8A5300]' : 'bg-[#EEF8D6] text-[#4A6B17]'}`}>
        <Icono className="h-3.5 w-3.5" aria-hidden />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-2">
          <p className="min-w-0 truncate text-[12px] text-[#7C8176]">
            <span className="font-medium text-[#3D4238]">{TIPO_ACTIVIDAD_LABEL[a.tipo] ?? a.tipo}</span>
            {autor ? ` · ${autor.texto}` : ''}
          </p>
          <span className="shrink-0 text-[11px] text-[#A3A79C]">{horaCorta(a.ocurrio_at)}</span>
        </div>
        {a.contenido ? <TextoLargo texto={a.contenido} lineas={4} className="mt-0.5" /> : null}
        {adjuntos.length ? <Adjuntos adjuntos={adjuntos} /> : null}
      </div>
    </div>
  );
}

const ICONO_ADJUNTO: Record<ClaseAdjunto, typeof Paperclip> = {
  imagen: IconoImagen,
  video: Video,
  audio: Mic,
  documento: FileText,
  archivo: Paperclip,
};

/** Adjuntos como enlaces (GHL los dejó como URLs; algunos pueden haber vencido). */
function Adjuntos({ adjuntos }: { adjuntos: { url: string; clase: ClaseAdjunto; nombre: string }[] }) {
  return (
    <ul className="mt-1.5 flex flex-wrap gap-1.5">
      {adjuntos.map((x) => {
        const I = ICONO_ADJUNTO[x.clase];
        return (
          <li key={x.url} className="min-w-0 max-w-full">
            <a
              href={x.url}
              target="_blank"
              rel="noreferrer"
              className="inline-flex min-h-8 max-w-full items-center gap-1.5 rounded-full bg-white px-2.5 text-[12px] font-medium text-[#3D4238] ring-1 ring-inset ring-black/[0.08] transition hover:text-[#141613]"
            >
              <I className="h-3.5 w-3.5 shrink-0 text-[#4A6B17]" aria-hidden />
              <span className="truncate">{x.nombre}</span>
              <ArrowUpRight className="h-3 w-3 shrink-0 text-[#A3A79C]" aria-hidden />
            </a>
          </li>
        );
      })}
    </ul>
  );
}
