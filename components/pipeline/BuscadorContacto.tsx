'use client';

import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { Loader2, Search, X } from 'lucide-react';
import { Avatar, CLASE_INPUT, ChipTipo, api, formatoTelefono, nombreCompleto } from '@/components/panel/comun';
import { LG_CAMPO } from '@/components/panel/disenio';
import type { TipoContacto } from '@/lib/crm/tipos';
import type { ContactoTarjeta } from '@/lib/pipeline/tipos';

// Buscador de contactos de las hojas de oportunidad y tarea: se escribe y aparecen los
// contactos que coinciden (nombre, empresa, correo o teléfono). Elegido uno, queda como
// una ficha con la X para cambiarlo.

export function BuscadorContacto({
  valor,
  onCambiar,
  etiqueta = 'Contacto',
  ayuda,
}: {
  valor: ContactoTarjeta | null;
  onCambiar: (c: ContactoTarjeta | null) => void;
  etiqueta?: string;
  ayuda?: string;
}) {
  const id = useId();
  const [q, setQ] = useState('');
  const [resultados, setResultados] = useState<ContactoTarjeta[]>([]);
  const [buscando, setBuscando] = useState(false);
  const [abierto, setAbierto] = useState(false);
  const [activo, setActivo] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const pedido = useRef(0);
  const entrada = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const texto = q.trim();
    if (texto.length < 2) return;
    const n = ++pedido.current;
    const t = window.setTimeout(async () => {
      setBuscando(true);
      try {
        const r = await api<{ contactos: ContactoTarjeta[] }>(`/api/pipeline/contactos?q=${encodeURIComponent(texto)}`);
        if (n !== pedido.current) return;
        setResultados(r.contactos);
        setActivo(0);
        setError(null);
      } catch (e) {
        if (n === pedido.current) setError(e instanceof Error ? e.message : 'No se pudo buscar.');
      } finally {
        if (n === pedido.current) setBuscando(false);
      }
    }, 220);
    return () => window.clearTimeout(t);
  }, [q]);

  function elegir(c: ContactoTarjeta) {
    onCambiar(c);
    setQ('');
    setResultados([]);
    setAbierto(false);
  }

  function tecla(e: KeyboardEvent<HTMLInputElement>) {
    if (!abierto || !resultados.length) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActivo((i) => Math.min(resultados.length - 1, i + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActivo((i) => Math.max(0, i - 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      elegir(resultados[activo]);
    } else if (e.key === 'Escape') {
      setAbierto(false);
    }
  }

  if (valor) {
    return (
      <div className="min-w-0">
        <span className="mb-1.5 block text-[12px] font-medium text-[#7C8176]">{etiqueta}</span>
        <div className="flex min-h-11 items-center gap-2.5 rounded-xl border border-[#E6E7E0] bg-[#F6F7F2] py-1.5 pl-2 pr-1">
          <Avatar c={valor} tam={30} />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[13.5px] font-medium text-[#141613]">{nombreCompleto(valor)}</span>
            <span className="block truncate text-[11.5px] text-[#7C8176]">
              {[valor.empresa && valor.empresa !== nombreCompleto(valor) ? valor.empresa : null, valor.email || formatoTelefono(valor.telefono)].filter(Boolean).join(' · ') || '—'}
            </span>
          </span>
          <button
            type="button"
            onClick={() => {
              onCambiar(null);
              window.setTimeout(() => entrada.current?.focus(), 0);
            }}
            aria-label="Quitar el contacto"
            className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-[#7C8176] transition hover:bg-white hover:text-[#141613]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>
    );
  }

  const mostrar = abierto && q.trim().length >= 2;
  return (
    <div className="relative min-w-0">
      <label htmlFor={id} className="mb-1.5 block text-[12px] font-medium text-[#7C8176]">
        {etiqueta}
      </label>
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#A3A79C]" aria-hidden />
        <input
          ref={entrada}
          id={id}
          role="combobox"
          aria-expanded={mostrar}
          aria-controls={`${id}-lista`}
          aria-autocomplete="list"
          aria-activedescendant={mostrar && resultados[activo] ? `${id}-op-${activo}` : undefined}
          autoComplete="off"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setAbierto(true);
          }}
          onFocus={() => setAbierto(true)}
          onBlur={() => window.setTimeout(() => setAbierto(false), 150)}
          onKeyDown={tecla}
          placeholder="Buscá por nombre, empresa, correo o teléfono"
          className={`${CLASE_INPUT} ${LG_CAMPO} pl-9`}
        />
        {buscando ? <Loader2 className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-[#A3A79C]" aria-hidden /> : null}
      </div>
      {ayuda ? <p className="mt-1 text-[11.5px] leading-snug text-[#A3A79C]">{ayuda}</p> : null}
      {mostrar ? (
        <ul
          id={`${id}-lista`}
          role="listbox"
          className="absolute inset-x-0 top-full z-10 mt-1 max-h-72 overflow-y-auto rounded-2xl bg-white p-1 shadow-[0_24px_60px_-20px_rgba(20,28,16,0.35)] ring-1 ring-black/[0.06]"
        >
          {error ? (
            <li className="px-3 py-3 text-[12.5px] text-red-700">{error}</li>
          ) : !resultados.length ? (
            <li className="px-3 py-3 text-[12.5px] text-[#7C8176]">{buscando ? 'Buscando…' : 'Ningún contacto coincide.'}</li>
          ) : (
            resultados.map((c, i) => (
              <li
                key={c.id}
                id={`${id}-op-${i}`}
                role="option"
                aria-selected={i === activo}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => elegir(c)}
                onMouseEnter={() => setActivo(i)}
                className={`flex cursor-pointer items-center gap-2.5 rounded-xl px-2.5 py-2 ${i === activo ? 'bg-[#F3F4EF]' : ''}`}
              >
                <Avatar c={c} tam={30} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] font-medium text-[#141613]">{nombreCompleto(c)}</span>
                  <span className="block truncate text-[11.5px] text-[#7C8176]">
                    {[c.empresa && c.empresa !== nombreCompleto(c) ? c.empresa : null, c.email || formatoTelefono(c.telefono)].filter(Boolean).join(' · ') || '—'}
                  </span>
                </span>
                <ChipTipo tipo={c.tipo as TipoContacto} className="!h-5 !px-2 !text-[11px]" />
              </li>
            ))
          )}
        </ul>
      ) : null}
    </div>
  );
}
