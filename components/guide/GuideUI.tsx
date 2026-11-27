import type { ReactNode } from 'react';

/**
 * Piezas del manual. Sin estado ni hooks: son componentes de servidor.
 *
 * La marca roja NO se posiciona con coordenadas. Envuelve al elemento y dibuja el
 * círculo sobre sus propios bordes, así queda alineada aunque el texto crezca o la
 * pantalla cambie de tamaño.
 */

const ROJO = '#E5484D';

type Lado = 'derecha' | 'izquierda' | 'arriba' | 'abajo';

const LADO: Record<Lado, string> = {
  derecha: 'top-1/2 -translate-y-1/2 left-full ml-[11px]',
  izquierda: 'top-1/2 -translate-y-1/2 right-full mr-[11px]',
  arriba: 'left-1/2 -translate-x-1/2 bottom-full mb-[11px]',
  abajo: 'left-1/2 -translate-x-1/2 top-full mt-[11px]',
};

export function Marca({ n, lado = 'derecha', inline = false, radio = 16, children }: { n: number; lado?: Lado; inline?: boolean; radio?: number; children: ReactNode }) {
  return (
    <div className={`relative ${inline ? 'inline-block align-middle' : ''}`}>
      {children}
      <span aria-hidden className="pointer-events-none absolute -inset-[7px]" style={{ border: `2px solid ${ROJO}`, borderRadius: radio + 7, boxShadow: `0 0 0 3px ${ROJO}22` }} />
      <span
        aria-hidden
        className={`pointer-events-none absolute ${LADO[lado]} grid h-[25px] w-[25px] place-items-center rounded-full text-[13px] font-bold text-white`}
        style={{ background: ROJO, boxShadow: '0 2px 8px rgba(0,0,0,.25)' }}
      >
        {n}
      </span>
    </div>
  );
}

/** Marco tipo ventana del navegador para una pantalla recreada. */
export function Pantalla({ url, children }: { url: string; children: ReactNode }) {
  return (
    <figure className="my-6 overflow-hidden rounded-[20px] border border-black/[0.06] bg-white shadow-[0_1px_2px_rgba(20,28,16,0.04),0_12px_32px_-18px_rgba(20,28,16,0.18)]">
      <div className="flex items-center gap-[7px] border-b border-[#E6E7E0] bg-[#FAFAF7] px-4 py-[11px]">
        <span className="h-[10px] w-[10px] rounded-full bg-[#E6E7E0]" />
        <span className="h-[10px] w-[10px] rounded-full bg-[#E6E7E0]" />
        <span className="h-[10px] w-[10px] rounded-full bg-[#E6E7E0]" />
        <span className="ml-2.5 truncate font-mono text-[11px] text-[#A3A79C]">{url}</span>
      </div>
      {/* Aire amplio a propósito: la insignia roja se dibuja 36 px por fuera de lo que marca. */}
      <div className="overflow-x-auto bg-[#EFF0EA] px-12 py-12 sm:px-16">{children}</div>
    </figure>
  );
}

/** Lista numerada que explica cada marca roja de la pantalla de arriba. */
export function Leyenda({ items }: { items: { t: string; d: ReactNode }[] }) {
  return (
    <ol className="m-0 grid list-none gap-4 p-0">
      {items.map((it, i) => (
        <li key={i} className="grid grid-cols-[25px_1fr] items-start gap-3.5">
          <span className="mt-[2px] grid h-[25px] w-[25px] place-items-center rounded-full text-[13px] font-bold text-white" style={{ background: ROJO }}>
            {i + 1}
          </span>
          <div>
            <b className="text-[14px] font-semibold text-[#141613]">{it.t}</b>
            <p className="mb-0 mt-[3px] text-[14px] leading-[1.6] text-[#3D4238]">{it.d}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}

export function Nota({ tono = 'verde', titulo, children }: { tono?: 'verde' | 'ambar' | 'rojo'; titulo: string; children: ReactNode }) {
  const estilo = tono === 'ambar' ? 'bg-[#FDF1DC] text-[#8A5300]' : tono === 'rojo' ? 'bg-[#FCEAE2] text-[#B03A0B]' : 'bg-[#EEF8D6] text-[#4A6B17]';
  return (
    <aside className={`my-5 rounded-2xl px-5 py-4 ${estilo}`}>
      <div className="mb-1.5 text-[10.5px] font-bold uppercase tracking-[0.15em]">{titulo}</div>
      <div className="text-[14px] leading-[1.65] text-[#3D4238] [&>p+p]:mt-2.5 [&>p]:m-0">{children}</div>
    </aside>
  );
}

/** Un paso del recorrido de decisiones del bot. */
export function Paso({ q, titulo, children }: { q: string; titulo: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[auto_1fr] items-start gap-4 rounded-2xl border border-[#E6E7E0] bg-white px-5 py-4">
      <span className="grid h-7 min-w-7 place-items-center rounded-full bg-[#141613] px-2 text-[12px] font-semibold text-[#C6F36B]">{q}</span>
      <div>
        <b className="text-[14px] font-semibold text-[#141613]">{titulo}</b>
        <p className="mb-0 mt-[3px] text-[14px] leading-[1.6] text-[#3D4238]">{children}</p>
      </div>
    </div>
  );
}

export function Seccion({ id, eyebrow, titulo, children }: { id: string; eyebrow: string; titulo: string; children: ReactNode }) {
  return (
    <section id={id} className="mb-6 scroll-mt-24 rounded-[19px] border border-[#E9ECE3] bg-white p-[17px] sm:p-7 lg:mb-8 lg:border-black/[0.04] lg:p-9 lg:shadow-[0_1px_2px_rgba(20,28,16,0.04),0_12px_32px_-18px_rgba(20,28,16,0.18)]">
      <p className="m-0 text-[10.5px] font-semibold uppercase tracking-[0.16em] text-[#7C8176]">{eyebrow}</p>
      <h2 className="mb-3 mt-1.5 text-balance text-[24px] font-semibold leading-[1.15] tracking-[-0.03em] text-[#141613] sm:text-[28px]">{titulo}</h2>
      {children}
    </section>
  );
}

/** Párrafo del manual, con ancho de lectura cómodo. */
export function P({ children }: { children: ReactNode }) {
  return <p className="my-3 max-w-[70ch] text-[15px] leading-[1.7] text-[#3D4238]">{children}</p>;
}

/** Lista simple de viñetas del manual. */
export function Lista({ items }: { items: ReactNode[] }) {
  return (
    <ul className="my-3 max-w-[70ch] space-y-2 pl-0">
      {items.map((it, i) => (
        <li key={i} className="flex gap-2.5 text-[15px] leading-[1.6] text-[#3D4238]">
          <span aria-hidden className="mt-[9px] h-1.5 w-1.5 shrink-0 rounded-full bg-[#6FA82B]" />
          <span>{it}</span>
        </li>
      ))}
    </ul>
  );
}
