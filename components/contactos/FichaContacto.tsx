'use client';

import { Fragment, useRef, useState, useTransition, type ReactNode } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import * as Menu from '@radix-ui/react-dropdown-menu';
import { Check, ChevronDown, ChevronLeft, ChevronRight, Combine, Ellipsis, Loader2, Mail, MessageCircle, Phone, Send, StickyNote, Trash2, UserRound, type LucideIcon } from 'lucide-react';
import {
  AvisoFlotante,
  CLASE_BOTON_PRIMARIO,
  CLASE_BOTON_SECUNDARIO,
  CLASE_INPUT,
  Campo,
  ChipTipo,
  Hoja,
  api,
  fechaRelativa,
  formatoTelefono,
  iniciales,
  mensajeError,
  nombreCompleto,
  origenLabel,
  telUrl,
  useAviso,
  whatsappUrl,
  type DatosAviso,
} from '@/components/panel/comun';
import { BOTON_OSCURO, M_BOTON_CLARO, M_BOTON_OSCURO, M_LISTA, M_TARJETA } from '@/components/panel/disenio';
import type { Contacto } from '@/lib/crm/tipos';
import type { DatosFicha, OportunidadFicha, PipelineFicha } from '@/lib/contactos/ficha';
import { AvatarContacto, AvatarPersona, ChipEtiqueta, mesAnio } from './piezas';
import { Historial, type TipoRegistro } from './ficha/Historial';
import { HojaBorrar, HojaUnir } from './ficha/HojasFicha';
import { TarjetaCampos, TarjetaDatos } from './ficha/TarjetasDatos';
import { TarjetaAsistente, TarjetaEtiquetas, TarjetaOportunidades, TarjetaReservas, TarjetaTareas } from './ficha/TarjetasNegocio';

// Ficha de un contacto. Escritorio (lg), como Brickline: migas y acciones arriba, el nombre
// en grande con una bajada en gris, chips, la barra verde bosque con la etapa de su
// oportunidad abierta y tarjetas en grilla con el historial fijo a la derecha (xl).
// Teléfono (diseño aprobado): "‹ Contactos", avatar centrado, nombre, Escribir y Nota,
// una tarjeta resumen (tipo, etapa, teléfono, correo…) con Llamar/WhatsApp/Correo, las
// tarjetas en una columna y el historial al final.

type AccionRapida = { href: string; label: string; icono: LucideIcon; externo?: boolean; onClick?: () => void };

function accionesRapidas(c: Contacto, onLlamar: () => void): AccionRapida[] {
  const a: AccionRapida[] = [];
  if (c.telefono) {
    a.push({ href: telUrl(c.telefono), label: 'Llamar', icono: Phone, onClick: onLlamar });
    a.push({ href: whatsappUrl(c.telefono), label: 'WhatsApp', icono: MessageCircle, externo: true });
  }
  if (c.email) a.push({ href: `mailto:${c.email}`, label: 'Correo', icono: Mail });
  return a;
}

/** "KS Nature Photography · Estados Unidos · contacto desde septiembre 2026" */
function bajadaFicha(c: Contacto): string {
  const desde = `${c.tipo === 'huesped' || c.tipo === 'agencia' ? 'cliente' : 'contacto'} desde ${mesAnio(c.created_at)}`;
  return [c.empresa && c.empresa !== [c.nombre, c.apellidos].filter(Boolean).join(' ') ? c.empresa : null, c.pais, desde].filter(Boolean).join(' · ');
}

/** La oportunidad abierta más reciente (la que va en la barra de etapas). */
function oportunidadAbierta(ops: OportunidadFicha[]): OportunidadFicha | null {
  return ops.find((o) => o.estado === 'abierta') ?? null;
}

export default function FichaContacto({ datos }: { datos: DatosFicha }) {
  const router = useRouter();
  const [refrescando, startTransition] = useTransition();
  const { crear } = useAviso();
  const [aviso, setAviso] = useState<DatosAviso | null>(null);
  const [contacto, setContacto] = useState<Contacto>(datos.contacto);
  const [tipoRegistro, setTipoRegistro] = useState<TipoRegistro>('nota');
  const [unir, setUnir] = useState(false);
  const [borrar, setBorrar] = useState(false);
  const compositor = useRef<HTMLTextAreaElement>(null);

  // Lo que llega del servidor (después de router.refresh) manda.
  const [base, setBase] = useState(datos.contacto);
  if (base !== datos.contacto) {
    setBase(datos.contacto);
    setContacto(datos.contacto);
  }

  function refrescar() {
    startTransition(() => router.refresh());
  }
  function avisar(texto: string, tono: 'ok' | 'error' = 'ok') {
    setAviso(crear(texto, { tono }));
  }
  function alGuardar(c: Contacto, texto: string) {
    setContacto(c);
    avisar(texto);
    refrescar();
  }
  function irANota(tipo: TipoRegistro = 'nota') {
    setTipoRegistro(tipo);
    const t = compositor.current;
    if (!t) return;
    t.focus({ preventScroll: true });
    t.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  const c = contacto;
  const acciones = accionesRapidas(c, () => setTipoRegistro('llamada'));
  const op = oportunidadAbierta(datos.oportunidades);
  const pipelineOp = op ? (datos.pipelines.find((p) => p.id === op.pipeline_id) ?? null) : null;

  return (
    <div className="space-y-4 lg:space-y-6 lg:pb-8">
      {/* ── Escritorio ── */}
      <header className="hidden lg:block">
        <div className="flex items-center justify-between gap-4">
          <nav aria-label="Ruta" className="flex min-w-0 items-center gap-1 text-[13px] text-[#7C8176]">
            <Link href="/contactos" className="-ml-2 inline-flex h-8 items-center gap-1 rounded-full pl-1.5 pr-2.5 font-medium transition hover:bg-white/70 hover:text-[#141613]">
              <ChevronLeft className="h-4 w-4" aria-hidden />
              Contactos
            </Link>
            <ChevronRight className="h-3.5 w-3.5 shrink-0 text-[#A3A79C]" aria-hidden />
            <span className="truncate text-[#141613]">{nombreCompleto(c)}</span>
            {refrescando ? <Loader2 className="ml-1 h-3.5 w-3.5 animate-spin text-[#A3A79C]" aria-label="Actualizando" /> : null}
          </nav>
          <div role="group" aria-label="Acciones rápidas" className="flex shrink-0 items-center gap-2">
            {acciones.map((a) => (
              <a
                key={a.label}
                href={a.href}
                onClick={a.onClick}
                aria-label={a.label}
                title={a.label}
                {...(a.externo ? { target: '_blank', rel: 'noreferrer' } : {})}
                className="inline-flex h-10 w-10 items-center justify-center gap-2 rounded-full bg-white text-sm font-medium text-[#141613] ring-1 ring-inset ring-black/[0.08] transition hover:bg-[#F6F7F2] xl:w-auto xl:px-4"
              >
                <a.icono className="h-4 w-4 shrink-0" aria-hidden />
                <span className="hidden xl:inline">{a.label}</span>
              </a>
            ))}
            <button
              type="button"
              onClick={() => irANota()}
              aria-label="Agregar nota"
              title="Agregar nota"
              className="inline-flex h-10 w-10 items-center justify-center gap-2 rounded-full bg-white text-sm font-medium text-[#141613] ring-1 ring-inset ring-black/[0.08] transition hover:bg-[#F6F7F2] xl:w-auto xl:px-4"
            >
              <StickyNote className="h-4 w-4 shrink-0" aria-hidden />
              <span className="hidden xl:inline">Nota</span>
            </button>
            <Link href={`/bandeja/${c.id}`} className={BOTON_OSCURO}>
              <Send className="h-4 w-4" aria-hidden />
              Escribir
            </Link>
            <MenuOpciones onUnir={() => setUnir(true)} onBorrar={() => setBorrar(true)} clase="h-10 w-10 rounded-full bg-white text-[#141613] ring-1 ring-inset ring-black/[0.08] hover:bg-[#F6F7F2] data-[state=open]:bg-[#F6F7F2]" />
          </div>
        </div>

        <h1 className="mt-5 break-words text-[44px] font-semibold leading-[1.02] tracking-[-0.045em] text-[#141613] min-[1400px]:text-[52px]">
          {nombreCompleto(c)}.<span className="block text-[#7C8176]">{bajadaFicha(c)}.</span>
        </h1>

        <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2 text-[13px] text-[#3D4238]">
          <span className="flex min-w-0 flex-wrap items-center gap-1.5">
            <ChipTipo tipo={c.tipo} />
            <span className="inline-flex h-6 items-center rounded-full bg-white px-2.5 text-[12px] font-medium text-[#3D4238] ring-1 ring-inset ring-black/[0.06]">{origenLabel(c.origen)}</span>
            {(c.etiquetas ?? []).slice(0, 4).map((t) => (
              <ChipEtiqueta key={t} className="max-w-[12rem] bg-white ring-1 ring-inset ring-black/[0.06]">
                {t}
              </ChipEtiqueta>
            ))}
            {(c.etiquetas ?? []).length > 4 ? (
              <a href="#ficha-etiquetas" className="text-[12px] font-medium tabular-nums text-[#7C8176] hover:text-[#141613]">
                +{(c.etiquetas ?? []).length - 4}
              </a>
            ) : null}
          </span>
          {c.telefono ? (
            <span className="inline-flex items-center gap-1.5">
              <Phone className="h-3.5 w-3.5 text-[#7C8176]" aria-hidden />
              <span className="tabular-nums">{formatoTelefono(c.telefono)}</span>
            </span>
          ) : null}
          {c.email ? (
            <span className="inline-flex min-w-0 items-center gap-1.5">
              <Mail className="h-3.5 w-3.5 shrink-0 text-[#7C8176]" aria-hidden />
              <span className="truncate">{c.email}</span>
            </span>
          ) : null}
          <span className="text-[#7C8176]">Último contacto {c.ultimo_contacto_at ? fechaRelativa(c.ultimo_contacto_at) : 'nunca'}</span>
          {c.dnd ? <span className="rounded-full bg-[#FCEAE2] px-2.5 py-0.5 text-[12px] font-medium text-[#B03A0B]">No contactar</span> : null}
        </div>
      </header>

      {op && pipelineOp ? <BarraEtapas op={op} pipeline={pipelineOp} onMovida={(t) => (avisar(t), refrescar())} onError={(t) => avisar(t, 'error')} /> : null}

      {/* ── Teléfono ── */}
      <header className="lg:hidden">
        <div className="-mt-2 flex items-center justify-between gap-2">
          <Link href="/contactos" className="-ml-1.5 inline-flex min-h-11 items-center gap-1 rounded-lg pl-0.5 pr-2.5 text-[12.5px] text-[#6F7568] active:text-[#151914]">
            <ChevronLeft className="h-[18px] w-[18px]" aria-hidden />
            Contactos
          </Link>
          <MenuOpciones
            onUnir={() => setUnir(true)}
            onBorrar={() => setBorrar(true)}
            onNota={() => irANota()}
            clase="-mr-1.5 h-11 w-11 rounded-full text-[#6F7568] active:bg-[#E7E9E0] data-[state=open]:bg-[#E7E9E0]"
          />
        </div>
        <div className="mt-1 text-center">
          {c.foto_url ? (
            <AvatarContacto c={c} tam={66} redondo="rounded-[23px]" className="mx-auto !bg-[#EEF8D6] !text-[21px] !font-medium !text-[#4D6E16]" />
          ) : (
            <span aria-hidden className="mx-auto grid h-[66px] w-[66px] place-items-center rounded-[23px] bg-[#EEF8D6] text-[21px] font-medium tracking-[-0.02em] text-[#4D6E16]">
              {iniciales(c) === '?' ? <UserRound className="h-7 w-7" strokeWidth={1.6} /> : iniciales(c)}
            </span>
          )}
          <h1 className="mt-3.5 text-balance break-words text-[25px] font-semibold leading-[1.15] tracking-[-0.04em] text-[#151914]">{nombreCompleto(c)}</h1>
          <p className="mt-1.5 text-[12.5px] text-[#6F7568]">{bajadaFicha(c)}</p>
        </div>
        <div className="mt-5 grid grid-cols-2 gap-2.5">
          <Link href={`/bandeja/${c.id}`} className={M_BOTON_OSCURO}>
            <Send className="h-[18px] w-[18px]" strokeWidth={1.8} aria-hidden />
            Escribir
          </Link>
          <button type="button" onClick={() => irANota()} className={M_BOTON_CLARO}>
            <StickyNote className="h-[18px] w-[18px]" strokeWidth={1.8} aria-hidden />
            Nota
          </button>
        </div>
      </header>

      <ResumenMovil c={c} datos={datos} op={op} pipeline={pipelineOp} acciones={acciones} onMovida={(t) => (avisar(t), refrescar())} onError={(t) => avisar(t, 'error')} />

      {/* grid-cols-1 (minmax(0,1fr)) y no la columna implícita: esa crece con el contenido
          que no se parte y saca las tarjetas de la pantalla. En escritorio las tarjetas
          cambian de orden (lg:order-*): la próxima estadía y los datos arriba. */}
      <div className="grid grid-cols-1 gap-4 lg:gap-5 xl:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] xl:items-start">
        <div className="min-w-0 space-y-4 lg:flex lg:flex-col lg:gap-5 lg:space-y-0">
          <TarjetaAsistente contacto={c} canales={datos.canales} generado={datos.generado} onGuardado={alGuardar} className="lg:order-5" />
          <TarjetaTareas contactoId={c.id} tareas={datos.tareas} generado={datos.generado} onCambio={(t) => (t ? avisar(t) : null, refrescar())} className="lg:order-3" />
          <TarjetaOportunidades contacto={c} oportunidades={datos.oportunidades} pipelines={datos.pipelines} onCreada={(t) => (avisar(t), refrescar())} className="lg:order-4" />
          {/* Con una estadía por venir (o en curso), va primero; si no, abajo (no abre la ficha con un vacío). */}
          <TarjetaReservas reservas={datos.reservas} className={datos.reservas.some((r) => r.estado !== 'Cancel' && !!r.check_out && Date.parse(r.check_out) >= datos.generado) ? 'lg:order-1' : 'lg:order-7'} />
          <TarjetaDatos contacto={c} equipo={datos.equipo} onGuardado={alGuardar} className="lg:order-2" />
          <TarjetaEtiquetas contacto={c} sugeridas={datos.etiquetasSugeridas} onGuardado={alGuardar} className="lg:order-6" />
          <TarjetaCampos contacto={c} campos={datos.campos} onGuardado={alGuardar} className="lg:order-8" />
        </div>

        <Historial
          ref={compositor}
          contactoId={c.id}
          inicial={{ actividades: datos.actividades, hayMas: datos.hayMasActividades, total: datos.totalActividades }}
          equipo={datos.equipo}
          tipo={tipoRegistro}
          onTipo={setTipoRegistro}
          onGuardada={() => {
            avisar(tipoRegistro === 'nota' ? 'Nota guardada.' : 'Llamada registrada.');
            refrescar();
          }}
        />
      </div>

      <HojaUnir abierta={unir} onCerrar={() => setUnir(false)} contacto={c} onUnido={(t) => (avisar(t), refrescar())} />
      <HojaBorrar
        abierta={borrar}
        onCerrar={() => setBorrar(false)}
        contacto={c}
        onBorrado={() => {
          setBorrar(false);
          router.replace('/contactos');
          router.refresh();
        }}
      />
      <AvisoFlotante aviso={aviso} onCerrar={() => setAviso(null)} />
    </div>
  );
}

function MenuOpciones({ onUnir, onBorrar, onNota, clase }: { onUnir: () => void; onBorrar: () => void; onNota?: () => void; clase: string }) {
  // El menú devuelve el foco a su botón al cerrarse: la acción espera a que cierre.
  const pendiente = useRef<(() => void) | null>(null);
  const item = 'flex h-10 cursor-pointer select-none items-center gap-2 rounded-lg px-3 text-[13.5px] outline-none max-lg:h-11';
  return (
    <Menu.Root modal={false}>
      <Menu.Trigger asChild>
        <button type="button" aria-label="Más opciones" className={`grid place-items-center transition ${clase}`}>
          <Ellipsis className="h-5 w-5" aria-hidden />
        </button>
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Content
          align="end"
          sideOffset={6}
          onCloseAutoFocus={(e) => {
            const fn = pendiente.current;
            if (!fn) return;
            pendiente.current = null;
            e.preventDefault();
            fn();
          }}
          className="z-50 min-w-[13rem] rounded-2xl bg-white p-1.5 shadow-[0_24px_60px_-20px_rgba(20,28,16,0.35)] ring-1 ring-black/[0.06]"
        >
          {onNota ? (
            <Menu.Item onSelect={() => (pendiente.current = onNota)} className={`${item} text-[#3D4238] data-[highlighted]:bg-[#F6F7F2]`}>
              <StickyNote className="h-4 w-4" aria-hidden /> Agregar nota
            </Menu.Item>
          ) : null}
          <Menu.Item onSelect={() => (pendiente.current = onUnir)} className={`${item} text-[#3D4238] data-[highlighted]:bg-[#F6F7F2]`}>
            <Combine className="h-4 w-4" aria-hidden /> Unir con otra ficha…
          </Menu.Item>
          <Menu.Separator className="my-1 h-px bg-[#E6E7E0]" />
          <Menu.Item onSelect={() => (pendiente.current = onBorrar)} className={`${item} text-[#C2410C] data-[highlighted]:bg-[#FDF3EE]`}>
            <Trash2 className="h-4 w-4" aria-hidden /> Borrar contacto
          </Menu.Item>
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  );
}

// ── Etapa de la oportunidad abierta ──────────────────────────────

/** Mueve la oportunidad con la ruta del pipeline (paquete 3): misma regla e historial que el tablero. */
function useMoverEtapa(op: OportunidadFicha, onMovida: (t: string) => void, onError: (t: string) => void) {
  const [moviendo, setMoviendo] = useState<string | null>(null);
  async function mover(etapa: { id: string; nombre: string }, motivo?: string) {
    if (moviendo || etapa.id === op.etapa_id) return;
    setMoviendo(etapa.id);
    try {
      await api(`/api/pipeline/oportunidades/${op.id}/mover`, { method: 'POST', body: { etapa_id: etapa.id, motivo_perdida: motivo?.trim() || null } });
      onMovida(`«${op.nombre}» pasó a ${etapa.nombre}.`);
    } catch (e) {
      onError(mensajeError(e, 'No se pudo cambiar la etapa.'));
    } finally {
      setMoviendo(null);
    }
  }
  return { moviendo, mover };
}

/** Pide el motivo antes de pasar a una etapa perdida (es opcional). */
function HojaPerdida({ etapa, onCerrar, onConfirmar }: { etapa: { id: string; nombre: string } | null; onCerrar: () => void; onConfirmar: (motivo: string) => void }) {
  const [motivo, setMotivo] = useState('');
  return (
    <Hoja
      abierta={!!etapa}
      onCerrar={onCerrar}
      titulo={`Pasar a «${etapa?.nombre ?? ''}»`}
      descripcion="La oportunidad queda como perdida. Contá por qué (opcional): ayuda a ver patrones."
      mostrarDescripcion
      ancho="sm:max-w-sm"
      pie={
        <div className="flex gap-2">
          <button type="button" onClick={onCerrar} className={`${CLASE_BOTON_SECUNDARIO} flex-1`}>
            Cancelar
          </button>
          <button
            type="button"
            onClick={() => {
              onConfirmar(motivo);
              setMotivo('');
            }}
            className={`${CLASE_BOTON_PRIMARIO} flex-1`}
          >
            Marcar como perdida
          </button>
        </div>
      }
    >
      <Campo label="Motivo (opcional)">
        <textarea className={`${CLASE_INPUT} min-h-[84px]`} rows={3} value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Sin presupuesto, eligió otro lodge…" />
      </Campo>
    </Hoja>
  );
}

/**
 * Barra de etapas de escritorio (tipo Brickline): verde bosque, las etapas ya pasadas con
 * punto lima, la actual resaltada y las perdidas aparte al final. Cada etapa es un botón.
 */
function BarraEtapas({ op, pipeline, onMovida, onError }: { op: OportunidadFicha; pipeline: PipelineFicha; onMovida: (t: string) => void; onError: (t: string) => void }) {
  const { moviendo, mover } = useMoverEtapa(op, onMovida, onError);
  const [perdida, setPerdida] = useState<{ id: string; nombre: string } | null>(null);
  const progreso = pipeline.etapas.filter((e) => e.tipo !== 'perdida');
  const perdidas = pipeline.etapas.filter((e) => e.tipo === 'perdida');
  const actual = progreso.findIndex((e) => e.id === op.etapa_id);

  function boton(e: PipelineFicha['etapas'][number], estado: 'hecha' | 'actual' | 'pendiente', esPerdida = false) {
    const activa = estado === 'actual';
    return (
      <button
        key={e.id}
        type="button"
        aria-pressed={activa}
        title={activa ? `${e.nombre} (etapa actual)` : `Pasar a ${e.nombre}`}
        onClick={() => (esPerdida ? setPerdida(e) : mover(e))}
        disabled={!!moviendo && !activa}
        className={`inline-flex h-9 min-w-0 shrink items-center gap-1.5 rounded-full px-2 text-[12.5px] transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C6F36B]/70 disabled:cursor-wait ${
          activa
            ? 'shrink-0 bg-white/[0.12] pl-2.5 pr-3.5 font-semibold text-white'
            : estado === 'hecha'
              ? 'font-medium text-white/85 hover:bg-white/[0.06] hover:text-white'
              : 'font-medium text-white/45 hover:bg-white/[0.06] hover:text-white/85'
        }`}
      >
        {moviendo === e.id ? (
          <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-[#C6F36B]" aria-hidden />
        ) : (
          <span
            aria-hidden
            className={`h-2 w-2 shrink-0 rounded-full ${
              activa ? (esPerdida ? 'bg-[#F4A582] ring-4 ring-[#F4A582]/20' : 'bg-[#C6F36B] ring-4 ring-[#C6F36B]/20') : estado === 'hecha' ? 'bg-[#C6F36B]' : 'bg-white/25'
            }`}
          />
        )}
        {activa ? (
          <span className="whitespace-nowrap">
            {e.nombre}
            <span className="sr-only"> (etapa actual)</span>
          </span>
        ) : (
          <span className="hidden truncate xl:inline">{e.nombre}</span>
        )}
      </button>
    );
  }

  return (
    <section aria-label={`Etapa de la oportunidad «${op.nombre}»`} className="hidden lg:block">
      <div className="mb-2 flex items-center justify-between gap-3 px-1 text-[12px] text-[#7C8176]">
        <span className="truncate">
          <span className="font-semibold uppercase tracking-[0.14em] text-[#7C8176]">{pipeline.nombre}</span>
          <span className="text-[#A3A79C]"> · {op.nombre}</span>
        </span>
        <span className="shrink-0">En esta etapa desde {fechaRelativa(op.etapa_cambiada_at)}</span>
      </div>
      <div role="group" aria-label="Etapas" className="flex items-center gap-1 rounded-full bg-[#123A2A] px-2 py-2 text-white shadow-[0_12px_32px_-18px_rgba(18,58,42,0.6)]">
        {progreso.map((e, i) => (
          <Fragment key={e.id}>
            {i > 0 ? <span aria-hidden className={`h-px min-w-1.5 flex-1 ${actual >= i ? 'bg-[#C6F36B]/45' : 'bg-white/15'}`} /> : null}
            {boton(e, actual === -1 ? 'pendiente' : i < actual ? 'hecha' : i === actual ? 'actual' : 'pendiente')}
          </Fragment>
        ))}
        {perdidas.length ? <span aria-hidden className="mx-1.5 h-5 w-px shrink-0 bg-white/15" /> : null}
        {perdidas.map((e) => boton(e, e.id === op.etapa_id ? 'actual' : 'pendiente', true))}
      </div>
      <HojaPerdida
        etapa={perdida}
        onCerrar={() => setPerdida(null)}
        onConfirmar={(m) => {
          const e = perdida;
          setPerdida(null);
          if (e) void mover(e, m);
        }}
      />
    </section>
  );
}

// ── Resumen del teléfono ─────────────────────────────────────────

const M_ACCION_CONTACTO =
  'inline-flex min-h-11 min-w-0 flex-auto items-center justify-center gap-1.5 rounded-[13px] border border-[#E9ECE3] bg-[#F4F5EF] px-2 text-[12px] font-medium text-[#151914] transition active:bg-[#ECEEE6]';

function Definicion({ label, children }: { label: string; children: ReactNode }) {
  const vacio = children === null || children === undefined || children === '';
  return (
    <div className="flex min-h-[46px] items-center justify-between gap-4 py-3">
      <dt className="shrink-0 text-[12.5px] text-[#6F7568]">{label}</dt>
      <dd className="min-w-0 text-right text-[13px] text-[#151914] [overflow-wrap:anywhere]">{vacio ? <span className="text-[#9DA295]">—</span> : children}</dd>
    </div>
  );
}

function ResumenMovil({
  c,
  datos,
  op,
  pipeline,
  acciones,
  onMovida,
  onError,
}: {
  c: Contacto;
  datos: DatosFicha;
  op: OportunidadFicha | null;
  pipeline: PipelineFicha | null;
  acciones: AccionRapida[];
  onMovida: (t: string) => void;
  onError: (t: string) => void;
}) {
  const responsable = c.responsable_id ? datos.equipo.find((p) => p.id === c.responsable_id) : null;
  return (
    <section aria-label="Resumen del contacto" className={`${M_TARJETA} px-[17px] lg:hidden`}>
      {op && pipeline ? <EtapaMovil op={op} pipeline={pipeline} onMovida={onMovida} onError={onError} /> : null}
      <dl className="divide-y divide-[#E9ECE3]">
        <Definicion label="Tipo">
          <ChipTipo tipo={c.tipo} className="!h-[22px] !rounded-lg !px-2 !text-[11px]" />
        </Definicion>
        <Definicion label="Origen">{origenLabel(c.origen)}</Definicion>
        {c.telefono ? (
          <Definicion label="Teléfono">
            <span className="tabular-nums">{formatoTelefono(c.telefono)}</span>
          </Definicion>
        ) : null}
        {c.email ? <Definicion label="Correo">{c.email}</Definicion> : null}
        <Definicion label="Responsable">
          {responsable ? (
            <span className="inline-flex items-center gap-1.5">
              <AvatarPersona nombre={responsable.nombre} color={responsable.color} tam={20} />
              {responsable.nombre}
            </span>
          ) : (
            'Sin asignar'
          )}
        </Definicion>
        <Definicion label="Último contacto">{c.ultimo_contacto_at ? fechaRelativa(c.ultimo_contacto_at) : null}</Definicion>
      </dl>
      {acciones.length ? (
        <nav aria-label="Contactar" className="flex gap-2 border-t border-[#E9ECE3] py-3">
          {acciones.map((a) => (
            <a key={a.label} href={a.href} onClick={a.onClick} {...(a.externo ? { target: '_blank', rel: 'noreferrer' } : {})} className={M_ACCION_CONTACTO}>
              <a.icono className="h-4 w-4 shrink-0" strokeWidth={1.8} aria-hidden />
              <span className="truncate">{a.label}</span>
            </a>
          ))}
        </nav>
      ) : null}
    </section>
  );
}

function EtapaMovil({ op, pipeline, onMovida, onError }: { op: OportunidadFicha; pipeline: PipelineFicha; onMovida: (t: string) => void; onError: (t: string) => void }) {
  const { moviendo, mover } = useMoverEtapa(op, onMovida, onError);
  const [hoja, setHoja] = useState(false);
  const [perdida, setPerdida] = useState<{ id: string; nombre: string } | null>(null);
  const etapa = pipeline.etapas.find((e) => e.id === op.etapa_id);
  return (
    <div className="border-b border-[#E9ECE3] py-3">
      <div className="flex items-center justify-between gap-3">
        <span className="min-w-0 flex-1">
          <span className="block text-[12.5px] text-[#6F7568]">Etapa</span>
          <span className="block truncate text-[11px] text-[#9DA295]">{op.nombre}</span>
        </span>
        <button type="button" onClick={() => setHoja(true)} aria-haspopup="dialog" aria-label={`Etapa: ${etapa?.nombre}. Cambiar la etapa`} className={`${M_BOTON_CLARO} min-w-0 max-w-[62%] shrink-0 pl-3 pr-2.5`}>
          {moviendo ? <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" aria-hidden /> : <span className="h-2 w-2 shrink-0 rounded-full bg-[#6FA82B]" aria-hidden />}
          <span className="truncate font-semibold">{etapa?.nombre ?? 'Sin etapa'}</span>
          <ChevronDown className="h-4 w-4 shrink-0" aria-hidden />
        </button>
      </div>
      <Hoja abierta={hoja} onCerrar={() => setHoja(false)} titulo="Cambiar etapa" descripcion={`${pipeline.nombre} · ${op.nombre}`} mostrarDescripcion>
        <ul aria-label="Etapas" className={M_LISTA}>
          {pipeline.etapas.map((e) => {
            const esActual = e.id === op.etapa_id;
            return (
              <li key={e.id}>
                <button
                  type="button"
                  aria-current={esActual ? 'true' : undefined}
                  disabled={!!moviendo}
                  onClick={() => {
                    setHoja(false);
                    if (e.tipo === 'perdida') setPerdida(e);
                    else void mover(e);
                  }}
                  className="flex min-h-[52px] w-full items-center gap-3 text-left transition active:bg-[#F4F5EF] disabled:opacity-60"
                >
                  <span className="h-2.5 w-2.5 shrink-0 rounded-full ring-1 ring-black/10" style={{ background: e.color ?? '#E6E7E0' }} aria-hidden />
                  <span className={`min-w-0 flex-1 truncate text-[14px] text-[#151914] ${esActual ? 'font-semibold' : ''}`}>{e.nombre}</span>
                  {esActual ? (
                    <span className="inline-flex shrink-0 items-center gap-1 text-[11.5px] text-[#6F7568]">
                      Actual <Check className="h-4 w-4 text-[#4D6E16]" aria-hidden />
                    </span>
                  ) : null}
                </button>
              </li>
            );
          })}
        </ul>
      </Hoja>
      <HojaPerdida
        etapa={perdida}
        onCerrar={() => setPerdida(null)}
        onConfirmar={(m) => {
          const e = perdida;
          setPerdida(null);
          if (e) void mover(e, m);
        }}
      />
    </div>
  );
}
