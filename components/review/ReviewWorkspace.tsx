'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { ClipboardCheck, FileText, Inbox, ListChecks } from 'lucide-react';
import type { ReviewRow, RuleRow, ReviewDetail } from '@/lib/reviews';
import type { PromptVersion } from '@/lib/prompt-versions';
import type { PromptAgente } from '@/components/bot/tipos';
import { mensajeError } from '@/components/panel/comun';
import { EncabezadoEscritorio, EncabezadoMovil, SEGMENTO_CONTENEDOR, segmento, SegmentoMovil } from '@/components/panel/disenio';
import { ReviewInbox } from './ReviewInbox';
import { ReviewDetailPanel } from './ReviewDetail';
import { RulesQueue } from './RulesQueue';
import { PromptApply } from './PromptApply';

type Tab = 'bandeja' | 'reglas' | 'prompt';

/** Nombre del contacto de cada revisión (por id del CRM o, en las viejas, por id de GHL). */
export type NombresRevision = Record<string, { nombre: string; id: string }>;

export function ReviewWorkspace({
  initialReviews,
  initialRules,
  prompts,
  initialVersions,
  nombres,
}: {
  initialReviews: ReviewRow[];
  initialRules: RuleRow[];
  prompts: PromptAgente[];
  initialVersions: Record<string, PromptVersion[]>;
  nombres: NombresRevision;
}) {
  const router = useRouter();
  const [tab, setTab] = useState<Tab>('bandeja');
  const [detalle, setDetalle] = useState<ReviewDetail | null>(null);
  const [cargando, setCargando] = useState(false);
  const [refrescando, setRefrescando] = useState(false);
  const [aviso, setAviso] = useState<{ texto: string; error?: boolean } | null>(null);

  const propuestas = initialRules.filter((r) => r.status === 'propuesta').length;
  const aprobadas = initialRules.filter((r) => r.status === 'aprobada').length;
  const pendientes = initialReviews.filter((r) => r.status === 'pendiente').length;

  async function abrirConversacion(id: number) {
    setCargando(true);
    setAviso(null);
    try {
      const res = await fetch(`/api/reviews/${id}`);
      if (!res.ok) throw new Error('No se pudo cargar la conversación');
      setDetalle((await res.json()) as ReviewDetail);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      setAviso({ texto: mensajeError(err, 'Error desconocido'), error: true });
    } finally {
      setCargando(false);
    }
  }

  async function actualizarBandeja() {
    setRefrescando(true);
    setAviso(null);
    try {
      const res = await fetch('/api/reviews/refresh', { method: 'POST' });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || 'No se pudo actualizar');
      setAviso({
        texto:
          body.creados > 0
            ? `${body.creados} conversación${body.creados === 1 ? '' : 'es'} nueva${body.creados === 1 ? '' : 's'} en la bandeja.`
            : 'No hay conversaciones nuevas por revisar.',
      });
      router.refresh();
    } catch (err) {
      setAviso({ texto: mensajeError(err, 'Error desconocido'), error: true });
    } finally {
      setRefrescando(false);
    }
  }

  const pestañas: { id: Tab; label: string; icono: typeof Inbox; n: number }[] = [
    { id: 'bandeja', label: 'Conversaciones', icono: Inbox, n: pendientes },
    { id: 'reglas', label: 'Reglas por revisar', icono: ListChecks, n: propuestas },
    { id: 'prompt', label: 'Aplicar al prompt', icono: FileText, n: aprobadas },
  ];

  const bajada = 'El bot nunca cambia solo: una persona aprueba cada regla y después el texto exacto que entra al prompt.';

  return (
    <>
      <EncabezadoMovil sobretitulo="Asistente IA" titulo="Revisión" bajada={bajada} />
      <EncabezadoEscritorio
        sobretitulo="Asistente IA"
        titulo="Revisión."
        bajada={bajada}
        acciones={
          <span className="inline-flex h-10 items-center gap-2 rounded-full bg-white px-4 text-[13px] text-[#3D4238] ring-1 ring-inset ring-black/[0.06]">
            <ClipboardCheck className="h-4 w-4 text-[#4D6E16]" aria-hidden />
            {pendientes} por revisar
          </span>
        }
      />

      <div className="mb-4 hidden lg:block">
        <div role="tablist" aria-label="Secciones de revisión" className={SEGMENTO_CONTENEDOR}>
          {pestañas.map((p) => (
            <button
              key={p.id}
              type="button"
              role="tab"
              aria-selected={tab === p.id}
              onClick={() => {
                setTab(p.id);
                setDetalle(null);
              }}
              className={`${segmento(tab === p.id)} inline-flex items-center gap-2`}
            >
              <p.icono className="h-3.5 w-3.5" aria-hidden />
              {p.label}
              {p.n > 0 ? (
                <span className={`rounded-full px-1.5 text-[11px] font-semibold tabular-nums ${tab === p.id ? 'bg-[#C6F36B] text-[#141613]' : 'bg-[#F0F1EC] text-[#3D4238]'}`}>{p.n}</span>
              ) : null}
            </button>
          ))}
        </div>
      </div>
      <SegmentoMovil
        etiqueta="Secciones de revisión"
        className="mb-3 lg:hidden"
        opciones={pestañas.map((p) => ({ id: p.id, label: `${p.id === 'bandeja' ? 'Charlas' : p.id === 'reglas' ? 'Reglas' : 'Prompt'}${p.n ? ` · ${p.n}` : ''}` }))}
        valor={tab}
        onCambiar={(v) => {
          setTab(v as Tab);
          setDetalle(null);
        }}
      />

      {aviso ? (
        <p role={aviso.error ? 'alert' : 'status'} className={`mb-4 rounded-xl px-4 py-2.5 text-[13px] ${aviso.error ? 'border border-red-200 bg-red-50 text-red-700' : 'bg-[#EEF8D6] text-[#2F4A0C]'}`}>
          {aviso.texto}
        </p>
      ) : null}

      {tab === 'bandeja' &&
        (detalle ? (
          <ReviewDetailPanel
            detalle={detalle}
            nombre={detalle.review.contact_id ? nombres[detalle.review.contact_id] : undefined}
            onCerrar={() => setDetalle(null)}
            onGuardado={() => {
              setDetalle(null);
              router.refresh();
            }}
          />
        ) : (
          <ReviewInbox reviews={initialReviews} nombres={nombres} cargando={cargando} refrescando={refrescando} onAbrir={abrirConversacion} onActualizar={actualizarBandeja} />
        ))}

      {tab === 'reglas' && <RulesQueue rules={initialRules.filter((r) => r.status === 'propuesta')} prompts={prompts} onCambio={() => router.refresh()} />}

      {tab === 'prompt' && (
        <PromptApply prompts={prompts} rules={initialRules.filter((r) => r.status === 'aprobada')} versiones={initialVersions} onCambio={() => router.refresh()} />
      )}
    </>
  );
}
