'use client';
import Link from 'next/link';
import { AlertTriangle, ArrowRight, ExternalLink, Trash2 } from 'lucide-react';
import type { DuplicateRow } from '@/lib/prospect-types';
import { CLASE_INPUT } from '@/components/panel/comun';
import { LG_BOTON_FILA, LG_BOTON_FILA_PELIGRO, LG_CAMPO, M_TARJETA, TARJETA } from '@/components/panel/disenio';

// Bandeja de duplicados del importador: filas del archivo que ya existen en el CRM. No
// se importaron ni recibieron correos. Se pueden corregir y reintentar, importar igual
// (completa lo que falta, sin pisar, y marca «duplicado-revisar») o descartar.

const ETIQUETA: Record<string, string> = {
  firstName: 'Nombre',
  lastName: 'Apellido',
  companyName: 'Empresa',
  email: 'Correo',
  phone: 'Teléfono',
};
const MOTIVO: Record<DuplicateRow['matchedBy'], string> = {
  email: 'Ya existe un contacto con ese correo.',
  phone: 'Ya existe un contacto con ese teléfono.',
  fingerprint: 'Ya existe un contacto con ese nombre y empresa.',
};

const BOTON_FILA =
  'inline-flex min-h-10 items-center gap-1.5 rounded-full bg-white px-3 text-[12.5px] font-medium text-[#3D4238] ring-1 ring-inset ring-black/[0.08] transition hover:bg-[#F6F7F2] disabled:opacity-50';

export function DuplicateTray({
  rows,
  busy,
  onEdit,
  onRetryFixed,
  onDiscard,
  onImportAnyway,
}: {
  rows: DuplicateRow[];
  busy: boolean;
  onEdit: (rowNumber: number, patch: { email?: string; phone?: string }) => void;
  onRetryFixed: (row: DuplicateRow) => void;
  onDiscard: (rowNumber: number) => void;
  onImportAnyway: (row: DuplicateRow) => void;
}) {
  if (!rows.length) return null;
  return (
    <section aria-label="Contactos que ya existían" className="space-y-3">
      <div className="px-1">
        <h2 className="text-[15px] font-semibold tracking-[-0.01em] text-[#141613]">
          {rows.length} {rows.length === 1 ? 'contacto ya existe' : 'contactos ya existen'} en el CRM
        </h2>
        <p className="mt-1 text-[12.5px] leading-relaxed text-[#7C8176]">
          No se importaron ni recibieron correos. Los que corrijas y reintentes entran como contactos nuevos, pero sin la secuencia de correos: si querés que la
          reciban, agregales la etiqueta «secuencia-prospeccion» desde su ficha.
        </p>
      </div>

      {rows.map((d) => (
        <article key={d.rowNumber} className={`${M_TARJETA} p-[17px] lg:border ${TARJETA} lg:p-5`}>
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[14px] font-semibold text-[#141613]">{d.name || 'Sin nombre'}</p>
              <p className="text-[12px] text-[#7C8176]">
                {d.company || 'sin empresa'} · fila {d.rowNumber}
              </p>
            </div>
            <Link href={`/contactos/${d.existingId}`} className="inline-flex min-h-9 items-center gap-1 text-[12.5px] font-medium text-[#4A6B17] hover:underline">
              Ver el que ya existe <ExternalLink className="h-3.5 w-3.5" aria-hidden />
            </Link>
          </div>

          <p className="mt-2.5 flex items-start gap-2 rounded-xl bg-[#FDF1DC] px-3 py-2 text-[12.5px] text-[#8A5300]">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden /> {MOTIVO[d.matchedBy]}
          </p>

          {d.differingFields.length > 0 ? (
            <div className="mt-3 space-y-1 text-[12.5px]">
              <p className="text-[#7C8176]">Diferencias con lo que hay en el CRM:</p>
              {d.differingFields.map((f) => (
                <div key={f} className="flex flex-wrap items-center gap-2">
                  <span className="w-[72px] text-[#A3A79C]">{ETIQUETA[f] || f}</span>
                  <span className="text-[#A3A79C] line-through">{d.existing[f] || '(vacío)'}</span>
                  <ArrowRight className="h-3 w-3 text-[#A3A79C]" aria-hidden />
                  <span className="font-medium text-[#141613]">{d.incoming[f] || '(vacío)'}</span>
                </div>
              ))}
            </div>
          ) : (
            <p className="mt-3 text-[12.5px] text-[#7C8176]">Los datos del archivo coinciden con los del CRM.</p>
          )}

          <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
            <label className="block text-[12px] font-medium text-[#7C8176]">
              Correo
              <input
                value={d.raw.email}
                onChange={(e) => onEdit(d.rowNumber, { email: e.target.value })}
                className={`${CLASE_INPUT} ${LG_CAMPO} mt-1`}
                placeholder="correo@ejemplo.com"
              />
            </label>
            <label className="block text-[12px] font-medium text-[#7C8176]">
              Teléfono
              <input value={d.raw.phone} onChange={(e) => onEdit(d.rowNumber, { phone: e.target.value })} className={`${CLASE_INPUT} ${LG_CAMPO} mt-1`} placeholder="+1 416…" />
            </label>
          </div>

          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" onClick={() => onRetryFixed(d)} disabled={busy} className={`${BOTON_FILA} ${LG_BOTON_FILA} !text-[#141613]`}>
              Corregir y reintentar
            </button>
            <button type="button" onClick={() => onImportAnyway(d)} disabled={busy} className={`${BOTON_FILA} ${LG_BOTON_FILA}`}>
              Importar de todos modos (sin correos)
            </button>
            <button type="button" onClick={() => onDiscard(d.rowNumber)} disabled={busy} className={`${BOTON_FILA} ${LG_BOTON_FILA_PELIGRO} text-[#C2410C]`}>
              <Trash2 className="h-3.5 w-3.5" aria-hidden /> Descartar
            </button>
          </div>
          <p className="mt-2 text-[11.5px] leading-snug text-[#A3A79C]">
            «Importar de todos modos» completa los datos que le falten al contacto existente (no borra ni cambia nada de lo que ya tiene) y lo marca con «duplicado-revisar».
          </p>
        </article>
      ))}
    </section>
  );
}
