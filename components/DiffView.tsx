'use client';
import { useMemo } from 'react';
import { diffLines } from 'diff';

/** Comparativo línea a línea de dos versiones de un prompt: verde lo que entra, rojo lo que sale. */
export function DiffView({ before, after, alto = 'max-h-96' }: { before: string; after: string; alto?: string }) {
  const parts = useMemo(() => diffLines(before, after), [before, after]);
  const sinCambios = parts.every((p) => !p.added && !p.removed);

  return (
    <div className="overflow-hidden rounded-2xl border border-[#E6E7E0] bg-[#FAFAF7]">
      {sinCambios ? (
        <p className="px-4 py-3 text-[12.5px] text-[#7C8176]">No hay diferencias: el texto es idéntico.</p>
      ) : (
        <div className={`${alto} overflow-y-auto py-1.5 font-mono text-[11.5px] leading-relaxed`}>
          {parts.map((part, i) => {
            const estilo = part.added
              ? 'bg-[#EEF8D6] text-[#2F4A0C] shadow-[inset_3px_0_0_#6FA82B]'
              : part.removed
                ? 'bg-[#FCEAE2] text-[#B03A0B] line-through decoration-[#B03A0B]/40 shadow-[inset_3px_0_0_#C2410C]'
                : 'text-[#7C8176]';
            const prefijo = part.added ? '+ ' : part.removed ? '- ' : '  ';
            return (
              <pre key={i} className={`whitespace-pre-wrap break-words px-3 py-0.5 ${estilo}`}>
                {part.value.split('\n').map((linea, j, arr) =>
                  j === arr.length - 1 && linea === '' ? null : (
                    <span key={j} className="block">
                      {prefijo}
                      {linea}
                    </span>
                  ),
                )}
              </pre>
            );
          })}
        </div>
      )}
    </div>
  );
}
