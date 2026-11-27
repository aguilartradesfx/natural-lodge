'use client';

import { useState } from 'react';
import { ExternalLink, RefreshCw } from 'lucide-react';
import { personalizar, type ReglaEntrada } from '@/lib/redes/comentarios-reglas';
import { BaldosaRed } from './piezas';

// Vista previa en vivo: el comentario → la respuesta pública → el DM con su botón, con los
// campos personales rellenados como lo hace Zernio. Se puede rotar entre las variantes.

const PERSONA = { nombre: 'Ana Mora', usuario: 'ana.viaja' };

export function VistaPrevia({ regla, usuarioLodge }: { regla: ReglaEntrada; usuarioLodge: string }) {
  const [i, setI] = useState(0);
  const red = regla.plataformas[0] ?? 'instagram';
  const palabra = regla.palabras_clave[0] ?? '¡Me encanta!';
  const publicas = regla.respuestas_publicas.map((r) => r.trim()).filter(Boolean);
  const dms = [regla.mensaje_privado?.trim() ?? '', ...(regla.acciones.ia_personaliza ? regla.variantes_dm.map((v) => v.trim()) : [])].filter(Boolean);
  const variantes = Math.max(publicas.length, dms.length, 1);
  const publica = publicas.length ? publicas[i % publicas.length] : null;
  const dm = dms.length ? dms[i % dms.length] : null;

  return (
    <div className="rounded-[19px] border border-[#E9ECE3] bg-white p-[17px] lg:rounded-[20px] lg:border-black/[0.04] lg:p-5 lg:shadow-[0_1px_2px_rgba(20,28,16,0.04),0_12px_32px_-18px_rgba(20,28,16,0.18)]">
      <div className="mb-4 flex items-center justify-between gap-2">
        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#7C8176]">Vista previa</p>
        {variantes > 1 ? (
          <button type="button" onClick={() => setI((x) => x + 1)} className="inline-flex h-8 items-center gap-1.5 rounded-full px-2.5 text-[12px] font-medium text-[#4A6B17] hover:bg-[#EEF8D6]">
            <RefreshCw className="h-3.5 w-3.5" aria-hidden />
            Otra variante ({(i % variantes) + 1}/{variantes})
          </button>
        ) : null}
      </div>

      <p className="mb-2 text-[11px] font-medium text-[#A3A79C]">1 · En la publicación</p>
      <div className="space-y-3 rounded-2xl bg-[#F6F7F2] p-3.5">
        <div className="flex items-start gap-2.5">
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-[#E3E5DC] text-[11px] font-semibold text-[#3D4238]">AM</span>
          <div className="min-w-0 text-[13px] leading-snug">
            <span className="font-semibold text-[#141613]">{PERSONA.usuario}</span> <span className="text-[#3D4238]">{palabra}</span>
            <p className="mt-0.5 text-[11px] text-[#A3A79C]">ahora · Responder</p>
          </div>
        </div>
        {publica ? (
          <div className="ml-8 flex items-start gap-2.5">
            <BaldosaRed red={red} tam={26} />
            <div className="min-w-0 text-[13px] leading-snug">
              <span className="font-semibold text-[#141613]">{usuarioLodge}</span> <span className="text-[#3D4238]">{personalizar(publica, PERSONA)}</span>
            </div>
          </div>
        ) : (
          <p className="ml-8 text-[12px] italic text-[#A3A79C]">Sin respuesta pública: solo el mensaje privado.</p>
        )}
      </div>

      <p className="mb-2 mt-4 text-[11px] font-medium text-[#A3A79C]">2 · En sus mensajes</p>
      <div className="rounded-2xl bg-[#F6F7F2] p-3.5">
        {dm ? (
          <div className="flex items-end gap-2">
            <BaldosaRed red={red} tam={26} />
            <div className="max-w-[85%] overflow-hidden rounded-[18px] rounded-bl-md bg-white text-[13px] leading-snug text-[#141613] ring-1 ring-black/[0.05]">
              <p className="whitespace-pre-wrap px-3.5 py-2.5">{personalizar(dm, PERSONA)}</p>
              {regla.boton?.texto ? (
                <a
                  href={regla.boton.url || '#'}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center justify-center gap-1.5 border-t border-[#E6E7E0] px-3.5 py-2.5 text-[13px] font-semibold text-[#2F5D7C]"
                >
                  {personalizar(regla.boton.texto, PERSONA)}
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden />
                </a>
              ) : null}
            </div>
          </div>
        ) : (
          <p className="text-[12px] italic text-[#A3A79C]">Escribí el mensaje privado para verlo acá.</p>
        )}
      </div>
      <p className="mt-3 text-[11.5px] leading-snug text-[#A3A79C]">
        Ejemplo con «{PERSONA.nombre}». Los campos {'{{first_name}}'} y {'{{name}}'} se llenan con el nombre de quien comenta.
      </p>
    </div>
  );
}
