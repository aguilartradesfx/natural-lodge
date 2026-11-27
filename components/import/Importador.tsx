'use client';

import { useState, type ReactNode } from 'react';
import Link from 'next/link';
import { AlertTriangle, AtSign, CheckCircle2, Columns3, FileSpreadsheet, Loader2, Mail, Phone, Upload, Users, X } from 'lucide-react';
import type { DuplicateRow, RawProspect } from '@/lib/prospect-types';
import { CLASE_INPUT, ErrorCaja, api } from '@/components/panel/comun';
import {
  BOTON_CLARO,
  BOTON_OSCURO,
  LG_BOTON_CLARO,
  LG_BOTON_FILA,
  LG_BOTON_OSCURO,
  LG_CAMPO,
  M_BOTON_CLARO,
  M_BOTON_OSCURO,
  M_TARJETA,
  TARJETA,
  TONO,
} from '@/components/panel/disenio';
import { DuplicateTray } from './DuplicateTray';

// Importador de prospectos (CSV o Excel) al CRM. Flujo: subir → resumen (con Claude y
// cálculo propio) → confirmar → reporte con la bandeja de duplicados y las filas con
// error para corregir y reintentar. Nada se crea antes de confirmar.

type PreviewRow = {
  rowNumber: number;
  name: string;
  company: string;
  email: string;
  phone: string;
  tags: string[];
  hasContactChannel: boolean;
  warnings: string[];
};
type Metrics = { total: number; withChannel: number; withoutChannel: number; withEmail: number; withPhone: number; invalidEmails: number };
type Preview = { ok: true; format: string; metrics: Metrics; summary: { text: string; alerts: string[] }; preview: PreviewRow[]; batchTag: string };
type FailedRow = { rowNumber: number; name: string; reason: string; hint: string; matchingField?: 'phone' | 'email'; raw: RawProspect };
type Report = {
  created: number;
  updated: number;
  failed: FailedRow[];
  duplicates: DuplicateRow[];
  missingCustomFields: string[];
  pipelineResolved: boolean;
  sequenceTagged: number;
  warnings: string[];
};

type Phase = 'idle' | 'previewing' | 'preview' | 'importing' | 'done' | 'error';

const numero = new Intl.NumberFormat('es-CR');
const TARJETA_BLANCA = `${M_TARJETA} p-[17px] lg:border ${TARJETA} lg:p-6`;

function mensaje(e: unknown): string {
  const m = e instanceof Error ? e.message : String(e);
  if (e instanceof TypeError) return 'Sin conexión. Revisá el internet y probá de nuevo.';
  return m === 'No autorizado' ? 'Tu sesión expiró. Iniciá sesión de nuevo.' : m;
}

export function Importador() {
  const [phase, setPhase] = useState<Phase>('idle');
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [report, setReport] = useState<Report | null>(null);
  const [batchTag, setBatchTag] = useState('');
  const [totals, setTotals] = useState({ created: 0, updated: 0 });
  const [failedRows, setFailedRows] = useState<FailedRow[]>([]);
  const [duplicateRows, setDuplicateRows] = useState<DuplicateRow[]>([]);
  const [retrying, setRetrying] = useState(false);
  const [error, setError] = useState('');
  const [startSequence, setStartSequence] = useState(false);
  const [arrastrando, setArrastrando] = useState(false);

  async function postFile(f: File, dryRun: boolean) {
    const form = new FormData();
    form.set('file', f);
    if (!dryRun && startSequence) form.set('startSequence', '1');
    return api<Record<string, unknown>>(`/api/contacts/import${dryRun ? '?dryRun=1' : ''}`, { method: 'POST', body: form });
  }

  async function onFile(f: File) {
    if (!/\.(csv|xlsx)$/i.test(f.name)) {
      setError('El archivo tiene que ser CSV o Excel (.xlsx).');
      setPhase('error');
      return;
    }
    setFile(f);
    setError('');
    setPhase('previewing');
    try {
      setPreview((await postFile(f, true)) as unknown as Preview);
      setPhase('preview');
    } catch (e) {
      setError(mensaje(e));
      setPhase('error');
    }
  }

  async function confirm() {
    if (!file) return;
    setPhase('importing');
    setError('');
    try {
      const body = (await postFile(file, false)) as unknown as { report: Report; batchTag: string };
      setReport(body.report);
      setBatchTag(body.batchTag);
      setTotals({ created: body.report.created, updated: body.report.updated });
      setFailedRows(body.report.failed);
      setDuplicateRows(body.report.duplicates ?? []);
      setPhase('done');
    } catch (e) {
      setError(mensaje(e));
      setPhase('error');
    }
  }

  function editRow(idx: number, patch: Partial<RawProspect>) {
    setFailedRows((rows) => rows.map((r, i) => (i === idx ? { ...r, raw: { ...r.raw, ...patch } } : r)));
  }

  async function retry() {
    if (!failedRows.length) return;
    setRetrying(true);
    setError('');
    try {
      const body = await api<{ report: Report }>('/api/contacts/import/retry', { method: 'POST', body: { batchTag, rows: failedRows.map((f) => f.raw) } });
      setTotals((t) => ({ created: t.created + body.report.created, updated: t.updated + body.report.updated }));
      setFailedRows(body.report.failed);
      setReport((r) => (r ? { ...r, warnings: [...r.warnings, ...(body.report.warnings ?? [])] } : r));
      // Una fila que rebotó puede resolverse como "ya existe" al reintentar: si no la
      // pasamos a la bandeja de duplicados, la tarjeta desaparece y parece importada.
      setDuplicateRows((rows) => [...rows, ...(body.report.duplicates ?? []).filter((d) => !rows.some((r) => r.rowNumber === d.rowNumber))]);
    } catch (e) {
      setError(mensaje(e));
    } finally {
      setRetrying(false);
    }
  }

  function discardDuplicate(rowNumber: number) {
    setDuplicateRows((rows) => rows.filter((r) => r.rowNumber !== rowNumber));
  }

  function editDuplicate(rowNumber: number, patch: { email?: string; phone?: string }) {
    setDuplicateRows((rows) => rows.map((r) => (r.rowNumber === rowNumber ? { ...r, raw: { ...r.raw, ...patch } } : r)));
  }

  /** Único camino al servidor para las dos acciones de la bandeja de duplicados. */
  async function sendDuplicate(row: DuplicateRow, mode: 'normal' | 'forceUpdate') {
    setRetrying(true);
    setError('');
    try {
      const body = await api<{ report: Report }>('/api/contacts/import/retry', { method: 'POST', body: { batchTag, rows: [row.raw], mode } });
      setTotals((t) => ({ created: t.created + body.report.created, updated: t.updated + body.report.updated }));
      if (body.report.failed.length) setFailedRows((f) => [...f, ...body.report.failed]);
      // Si sigue chocando en modo normal, vuelve como duplicado: se queda en la bandeja
      // con los datos frescos en vez de desaparecer sin explicación.
      const sigue = (body.report.duplicates ?? []).find((d) => d.rowNumber === row.rowNumber);
      setDuplicateRows((rows) => (sigue ? rows.map((r) => (r.rowNumber === row.rowNumber ? sigue : r)) : rows.filter((r) => r.rowNumber !== row.rowNumber)));
    } catch (e) {
      setError(mensaje(e));
    } finally {
      setRetrying(false);
    }
  }

  function reset() {
    setPhase('idle');
    setFile(null);
    setPreview(null);
    setReport(null);
    setBatchTag('');
    setTotals({ created: 0, updated: 0 });
    setFailedRows([]);
    setDuplicateRows([]);
    setError('');
    setStartSequence(false);
  }

  return (
    <div className="space-y-4 lg:space-y-5">
      {(phase === 'idle' || phase === 'previewing') && (
        <label
          onDragOver={(e) => {
            e.preventDefault();
            setArrastrando(true);
          }}
          onDragLeave={() => setArrastrando(false)}
          onDrop={(e) => {
            e.preventDefault();
            setArrastrando(false);
            const f = e.dataTransfer.files?.[0];
            if (f && phase === 'idle') void onFile(f);
          }}
          className={`flex cursor-pointer flex-col items-center justify-center gap-3 rounded-[20px] border-2 border-dashed px-6 py-12 text-center transition focus-within:ring-2 focus-within:ring-[#141613]/20 lg:rounded-[24px] lg:py-16 ${
            arrastrando ? 'border-[#4A6B17] bg-[#EEF8D6]' : 'border-[#D2D4CC] bg-white/70 hover:border-[#A3A79C] hover:bg-white'
          }`}
        >
          <span className="grid h-14 w-14 place-items-center rounded-2xl bg-[#141613] text-[#C6F36B]">
            {phase === 'previewing' ? <Loader2 className="h-6 w-6 animate-spin" /> : <Upload className="h-6 w-6" />}
          </span>
          <span className="text-[16px] font-semibold tracking-[-0.01em] text-[#141613]">
            {phase === 'previewing' ? 'Leyendo el archivo…' : 'Arrastrá el archivo o tocá para elegirlo'}
          </span>
          <span className="max-w-sm text-[13px] leading-relaxed text-[#7C8176]">
            {phase === 'previewing' ? (file?.name ?? '') : 'CSV o Excel (.xlsx, hoja «Manual Leads»). Primero ves un resumen: nada se crea hasta que confirmes.'}
          </span>
          <input
            type="file"
            accept=".csv,.xlsx"
            className="sr-only"
            disabled={phase === 'previewing'}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void onFile(f);
              e.target.value = '';
            }}
          />
        </label>
      )}

      {phase === 'preview' && preview && (
        <>
          <div className={TARJETA_BLANCA}>
            <div className="flex items-start gap-3">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#F0F1EC] text-[#3D4238]">
                <FileSpreadsheet className="h-5 w-5" />
              </span>
              <div className="min-w-0">
                <p className="truncate text-[14px] font-semibold text-[#141613]">{file?.name}</p>
                <p className="text-[12px] text-[#7C8176]">
                  {preview.format === 'xlsx' ? 'Excel' : 'CSV'} · lote «{preview.batchTag.toLowerCase()}»
                </p>
              </div>
            </div>
            <p className="mt-4 text-[14px] leading-relaxed text-[#3D4238]">{preview.summary.text}</p>
            {preview.summary.alerts.length > 0 && (
              <ul className="mt-3 flex flex-col gap-1.5">
                {preview.summary.alerts.map((a, i) => (
                  <li key={i} className="flex items-center gap-2 text-[13px] text-[#8A5300]">
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden /> {a}
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4 lg:gap-4">
            <Metrica icono={<Users className="h-5 w-5" />} valor={preview.metrics.total} etiqueta="Contactos en el archivo" />
            <Metrica icono={<Mail className="h-5 w-5" />} valor={preview.metrics.withEmail} etiqueta="Con correo" tono="lima" />
            <Metrica icono={<Phone className="h-5 w-5" />} valor={preview.metrics.withPhone} etiqueta="Con teléfono" tono="cielo" />
            <Metrica icono={<AtSign className="h-5 w-5" />} valor={preview.metrics.withoutChannel} etiqueta="Sin correo ni teléfono" tono={preview.metrics.withoutChannel ? 'ambar' : 'gris'} />
          </div>

          <div className={`${M_TARJETA} overflow-hidden lg:border ${TARJETA}`}>
            <div className="max-h-[44vh] overflow-auto">
              <table className="w-full text-[13px]">
                <thead className="sticky top-0 bg-white text-left text-[11px] font-semibold uppercase tracking-[0.12em] text-[#7C8176]">
                  <tr className="border-b border-[#E6E7E0]">
                    <th className="px-4 py-3">Nombre</th>
                    <th className="hidden px-3 py-3 sm:table-cell">Empresa</th>
                    <th className="px-3 py-3">Contacto</th>
                    <th className="hidden px-3 py-3 lg:table-cell">Etiquetas</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E6E7E0]/70">
                  {preview.preview.map((r) => (
                    <tr key={r.rowNumber} className="align-top">
                      <td className="px-4 py-2.5">
                        <span className="block font-medium text-[#141613]">{r.name || '—'}</span>
                        <span className="block text-[12px] text-[#7C8176] sm:hidden">{r.company}</span>
                        {r.warnings.length ? <span className="mt-0.5 block text-[11.5px] text-[#8A5300]">{r.warnings.join(' · ')}</span> : null}
                      </td>
                      <td className="hidden px-3 py-2.5 text-[#3D4238] sm:table-cell">{r.company || '—'}</td>
                      <td className="max-w-[220px] px-3 py-2.5">
                        {r.hasContactChannel ? (
                          <span className="block truncate text-[#3D4238]">{r.email || r.phone}</span>
                        ) : (
                          <span className={`inline-flex rounded-full px-2 py-0.5 text-[11.5px] font-medium ${TONO.ambar}`}>Pendiente</span>
                        )}
                      </td>
                      <td className="hidden px-3 py-2.5 tabular-nums text-[#7C8176] lg:table-cell">{r.tags.length}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <label className={`${TARJETA_BLANCA} flex cursor-pointer items-start gap-3 ${startSequence ? 'ring-2 ring-[#141613]/15' : ''}`}>
            <input type="checkbox" checked={startSequence} onChange={(e) => setStartSequence(e.target.checked)} className="mt-0.5 h-5 w-5 shrink-0 accent-[#141613]" />
            <span className="text-[13px] leading-relaxed">
              <span className="block text-[14px] font-semibold text-[#141613]">Iniciar la secuencia de correos con este lote</span>
              <span className="mt-1 block text-[12.5px] text-[#7C8176]">
                Hasta {preview.metrics.withEmail} de {preview.metrics.total} contactos podrían recibir el primer correo. Los que no tienen correo quedan fuera, y los que ya
                existan en el CRM se descuentan al importar, así que el número final puede ser menor. Los correos los manda la automatización de prospección (si está
                encendida).
              </span>
            </span>
          </label>

          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-end">
            <button type="button" onClick={reset} className={`${M_BOTON_CLARO} ${LG_BOTON_CLARO}`}>
              Cancelar
            </button>
            <button type="button" onClick={confirm} className={`${M_BOTON_OSCURO} ${LG_BOTON_OSCURO}`}>
              {startSequence
                ? `Importar ${numero.format(preview.metrics.total)} · secuencia para ${numero.format(preview.metrics.withEmail)}`
                : `Confirmar e importar ${numero.format(preview.metrics.total)}`}
            </button>
          </div>
        </>
      )}

      {phase === 'importing' && (
        <div className={`${TARJETA_BLANCA} flex flex-col items-center gap-3 py-12 text-center`}>
          <Loader2 className="h-7 w-7 animate-spin text-[#141613]" />
          <p className="text-[15px] font-semibold text-[#141613]">Agregando al CRM…</p>
          <p className="text-[12.5px] text-[#7C8176]">Revisando duplicados y creando contactos, notas y oportunidades. No cierres esta pestaña.</p>
        </div>
      )}

      {phase === 'done' && report && (
        <>
          <div className={TARJETA_BLANCA}>
            <div className="flex items-start gap-3">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#EEF8D6] text-[#4A6B17]">
                <CheckCircle2 className="h-5 w-5" />
              </span>
              <div className="min-w-0">
                <p className="text-[16px] font-semibold tracking-[-0.01em] text-[#141613]">
                  {failedRows.length === 0 && duplicateRows.length === 0 ? '¡Todo cargado!' : 'Importación lista'}
                </p>
                <p className="mt-1 text-[13px] text-[#3D4238]">
                  <b className="tabular-nums">{numero.format(totals.created)}</b> {totals.created === 1 ? 'creado' : 'creados'}
                  {totals.updated > 0 && (
                    <>
                      {' · '}
                      <b className="tabular-nums">{numero.format(totals.updated)}</b> ya existían y se completaron
                    </>
                  )}
                  {failedRows.length > 0 && ` · ${failedRows.length} con error`}
                  {duplicateRows.length > 0 && ` · ${duplicateRows.length} por revisar`}
                </p>
                <p className="mt-1 text-[12.5px] text-[#7C8176]">
                  {report.sequenceTagged > 0
                    ? `${numero.format(report.sequenceTagged)} ${report.sequenceTagged === 1 ? 'entra' : 'entran'} a la secuencia de correos (etiqueta «secuencia-prospeccion»).`
                    : 'Nadie entra a la secuencia de correos con este lote.'}
                </p>
                {!report.pipelineResolved && <p className="mt-2 text-[12.5px] text-[#8A5300]">No se encontró el pipeline «Travel Agency Partnerships»: no se crearon oportunidades.</p>}
                {report.missingCustomFields.length > 0 && (
                  <p className="mt-1 text-[12.5px] text-[#8A5300]">Campos que no existen en el CRM (no se guardaron): {report.missingCustomFields.join(', ')}</p>
                )}
                {report.warnings.length > 0 && (
                  <ul className="mt-2 space-y-0.5 text-[12.5px] text-[#8A5300]">
                    {report.warnings.map((w, i) => (
                      <li key={i}>{w}</li>
                    ))}
                  </ul>
                )}
                <div className="mt-3 flex flex-wrap gap-2">
                  {report.pipelineResolved && totals.created > 0 ? (
                    <Link href="/pipeline" className={`${BOTON_CLARO} !h-9 !text-[13px]`}>
                      <Columns3 className="h-4 w-4" aria-hidden /> Ver en el pipeline
                    </Link>
                  ) : null}
                  <Link href="/contactos" className={`${BOTON_CLARO} !h-9 !text-[13px]`}>
                    <Users className="h-4 w-4" aria-hidden /> Ver contactos
                  </Link>
                </div>
              </div>
            </div>
          </div>

          <DuplicateTray
            rows={duplicateRows}
            busy={retrying}
            onEdit={editDuplicate}
            onRetryFixed={(row) => void sendDuplicate(row, 'normal')}
            onDiscard={discardDuplicate}
            onImportAnyway={(row) => void sendDuplicate(row, 'forceUpdate')}
          />

          {failedRows.length > 0 && (
            <section aria-label="Filas con error" className="space-y-3">
              <div className="flex flex-wrap items-end justify-between gap-2 px-1">
                <div>
                  <h2 className="text-[15px] font-semibold tracking-[-0.01em] text-[#141613]">Filas con error: corregilas y reintentá</h2>
                  <p className="mt-1 text-[12.5px] text-[#7C8176]">Las que corrijas entran como contactos nuevos, pero sin la secuencia de correos.</p>
                </div>
                <button type="button" onClick={retry} disabled={retrying} className={`${M_BOTON_OSCURO} ${LG_BOTON_OSCURO}`}>
                  {retrying ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                  {retrying ? 'Reintentando…' : `Reintentar (${failedRows.length})`}
                </button>
              </div>

              {failedRows.map((f, idx) => (
                <article key={f.rowNumber} className={TARJETA_BLANCA}>
                  <p className="text-[14px] font-semibold text-[#141613]">
                    {f.name || 'Sin nombre'} <span className="font-normal text-[#7C8176]">· fila {f.rowNumber}</span>
                  </p>
                  <p className="mt-2 flex items-start gap-2 rounded-xl bg-[#FCEAE2] px-3 py-2 text-[12.5px] text-[#B03A0B]">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden /> {f.hint}
                  </p>
                  <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
                    <label className="block text-[12px] font-medium text-[#7C8176]">
                      Correo
                      <input value={f.raw.email} onChange={(e) => editRow(idx, { email: e.target.value })} className={`${CLASE_INPUT} ${LG_CAMPO} mt-1`} placeholder="correo@ejemplo.com" />
                    </label>
                    <label className="block text-[12px] font-medium text-[#7C8176]">
                      Teléfono
                      <input value={f.raw.phone} onChange={(e) => editRow(idx, { phone: e.target.value })} className={`${CLASE_INPUT} ${LG_CAMPO} mt-1`} placeholder="+1 416…" />
                    </label>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button type="button" onClick={() => editRow(idx, { phone: '' })} className={`inline-flex min-h-10 items-center gap-1.5 rounded-full bg-white px-3 text-[12.5px] font-medium text-[#3D4238] ring-1 ring-inset ring-black/[0.08] ${LG_BOTON_FILA}`}>
                      <X className="h-3.5 w-3.5" aria-hidden /> Mantener correo (quita el teléfono)
                    </button>
                    <button type="button" onClick={() => editRow(idx, { email: '' })} className={`inline-flex min-h-10 items-center gap-1.5 rounded-full bg-white px-3 text-[12.5px] font-medium text-[#3D4238] ring-1 ring-inset ring-black/[0.08] ${LG_BOTON_FILA}`}>
                      <X className="h-3.5 w-3.5" aria-hidden /> Mantener teléfono (quita el correo)
                    </button>
                  </div>
                </article>
              ))}
            </section>
          )}

          {error && <ErrorCaja mensaje={error} />}

          <div className="flex justify-end">
            <button type="button" onClick={reset} className={`${M_BOTON_CLARO} ${LG_BOTON_CLARO}`}>
              Importar otro archivo
            </button>
          </div>
        </>
      )}

      {phase === 'error' && (
        <>
          <ErrorCaja mensaje={error || 'No se pudo procesar el archivo.'} />
          <div className="flex justify-end">
            <button type="button" onClick={reset} className={BOTON_OSCURO}>
              Volver a intentar
            </button>
          </div>
        </>
      )}
    </div>
  );
}

function Metrica({ icono, valor, etiqueta, tono = 'gris' }: { icono: ReactNode; valor: number; etiqueta: string; tono?: keyof typeof TONO }) {
  return (
    <div className={`${M_TARJETA} flex items-center gap-3 p-[15px] lg:border lg:p-5 ${TARJETA}`}>
      <span className={`hidden h-11 w-11 shrink-0 place-items-center rounded-2xl sm:grid ${TONO[tono]}`}>{icono}</span>
      <div className="min-w-0">
        <p className="text-[24px] font-semibold leading-none tracking-[-0.03em] tabular-nums text-[#141613] lg:text-[28px]">{numero.format(valor)}</p>
        <p className="mt-1.5 text-[12px] leading-tight text-[#7C8176] lg:text-[13px]">{etiqueta}</p>
      </div>
    </div>
  );
}
