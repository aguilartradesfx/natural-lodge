'use client';

import { useEffect, useRef, useState } from 'react';

// Muestra el HTML de un correo dentro de un iframe aislado (sandbox sin permisos: sin scripts,
// sin formularios, sin navegar). Así el HTML importado de GHL no toca el panel.

/** Cierra los enlaces en una pestaña nueva y evita que el correo intente navegar el marco. */
function documento(html: string): string {
  const base = '<base target="_blank">';
  if (/<head[^>]*>/i.test(html)) return html.replace(/<head([^>]*)>/i, `<head$1>${base}`);
  return `<!doctype html><html><head><meta charset="utf-8">${base}</head><body style="margin:0">${html}</body></html>`;
}

/** El correo a tamaño real, con el alto que pida (o uno fijo con scroll interno). */
export function MarcoCorreo({ html, titulo, alto = 640, className = '' }: { html: string; titulo: string; alto?: number; className?: string }) {
  return (
    <iframe
      title={titulo}
      sandbox=""
      srcDoc={documento(html)}
      className={`block w-full rounded-[14px] border border-[#E6E7E0] bg-white ${className}`}
      style={{ height: alto }}
    />
  );
}

/** Miniatura: el correo achicado para las tarjetas de la lista. */
export function MiniaturaCorreo({ html, titulo, alto = 220 }: { html: string; titulo: string; alto?: number }) {
  const caja = useRef<HTMLDivElement>(null);
  const [escala, setEscala] = useState(0.5);
  useEffect(() => {
    const el = caja.current;
    if (!el) return;
    const medir = () => setEscala(Math.max(0.2, Math.min(1, el.clientWidth / 640)));
    medir();
    const ro = new ResizeObserver(medir);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return (
    <div ref={caja} aria-hidden className="pointer-events-none relative overflow-hidden rounded-[14px] border border-[#E6E7E0] bg-[#F7F8F3]" style={{ height: alto }}>
      <iframe
        title={titulo}
        sandbox=""
        tabIndex={-1}
        srcDoc={documento(html)}
        className="absolute left-0 top-0 origin-top-left border-0 bg-white"
        style={{ width: 640, height: alto / escala, transform: `scale(${escala})` }}
      />
    </div>
  );
}
