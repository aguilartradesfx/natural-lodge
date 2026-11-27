'use client';

import { Star, ThumbsDown, ThumbsUp } from 'lucide-react';

// Estrellas y la recomendación de Facebook (que no tiene estrellas).

export function Estrellas({ valor, tam = 14, className = '' }: { valor: number; tam?: number; className?: string }) {
  return (
    <span className={`inline-flex items-center gap-0.5 ${className}`} role="img" aria-label={`${valor} de 5 estrellas`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <Star key={i} style={{ width: tam, height: tam }} className={i <= Math.round(valor) ? 'fill-[#E0A030] text-[#E0A030]' : 'fill-[#E6E7E0] text-[#E6E7E0]'} aria-hidden />
      ))}
    </span>
  );
}

export function Calificacion({ calificacion, recomendacion }: { calificacion: number | null; recomendacion?: unknown }) {
  if (calificacion) return <Estrellas valor={calificacion} />;
  if (recomendacion === 'positive')
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-[#EEF8D6] px-2 py-0.5 text-[11.5px] font-medium text-[#4A6B17]">
        <ThumbsUp className="h-3 w-3" aria-hidden />
        Recomienda
      </span>
    );
  if (recomendacion === 'negative')
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-[#FCEAE2] px-2 py-0.5 text-[11.5px] font-medium text-[#B03A0B]">
        <ThumbsDown className="h-3 w-3" aria-hidden />
        No recomienda
      </span>
    );
  return null;
}
