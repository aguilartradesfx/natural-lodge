'use client';

import Link from 'next/link';
import { ArrowUpRight, BedDouble, Columns3, ListTodo, Mail, Phone, Tag } from 'lucide-react';
import { ChipSuave, ChipTipo, dinero, fechaCorta, formatoTelefono, origenLabel } from '@/components/panel/comun';
import type { CanalVista, ContactoConversacion, ResumenContacto } from '@/lib/bandeja/tipos';
import { AvatarBandeja, nombreVisible } from './Disposicion';
import { IconoCanal } from './iconos';

// Resumen del contacto al lado del chat (escritorio): quién es, cómo llegó, sus reservas y su
// oportunidad, para responder sin ir a la ficha.

const IDIOMAS: Record<string, string> = { es: 'Español', en: 'Inglés', fr: 'Francés', de: 'Alemán', pt: 'Portugués', it: 'Italiano' };

export function PanelContacto({
  contacto,
  resumen,
  rutaFicha,
  canales,
  className = '',
}: {
  contacto: ContactoConversacion;
  resumen: ResumenContacto;
  rutaFicha: string;
  canales: CanalVista[];
  className?: string;
}) {
  const nombre = nombreVisible(contacto);
  return (
    <aside aria-label="Resumen del contacto" className={`min-h-0 flex-col overflow-hidden rounded-[20px] border border-black/[0.04] bg-white shadow-[0_1px_2px_rgba(20,28,16,0.04),0_12px_32px_-18px_rgba(20,28,16,0.18)] ${className}`}>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-5">
        <div className="flex flex-col items-center text-center">
          <AvatarBandeja nombre={contacto} foto={contacto.foto} className="h-16 w-16" />
          <p className="mt-3 text-[16px] font-semibold leading-tight tracking-[-0.02em] text-[#141613]">{nombre}</p>
          {contacto.empresa && contacto.empresa !== nombre ? <p className="mt-0.5 text-[12.5px] text-[#7C8176]">{contacto.empresa}</p> : null}
          <div className="mt-2 flex flex-wrap justify-center gap-1.5">
            <ChipTipo tipo={contacto.tipo} />
          </div>
        </div>

        <dl className="mt-5 space-y-2.5 text-[12.5px]">
          {contacto.telefono ? (
            <Fila icono={<Phone className="h-3.5 w-3.5" aria-hidden />} etiqueta="Teléfono">
              <a href={`tel:${contacto.telefono}`} className="hover:underline">
                {formatoTelefono(contacto.telefono)}
              </a>
            </Fila>
          ) : null}
          {contacto.email ? (
            <Fila icono={<Mail className="h-3.5 w-3.5" aria-hidden />} etiqueta="Correo">
              <a href={`mailto:${contacto.email}`} className="break-all hover:underline">
                {contacto.email}
              </a>
            </Fila>
          ) : null}
          {canales.length ? (
            <Fila icono={<IconoCanal canal={canales[0].canal} className="h-3.5 w-3.5" />} etiqueta="Canales">
              {canales.map((c) => `${c.etiqueta}${c.usuario ? ` (@${c.usuario})` : ''}`).join(' · ')}
            </Fila>
          ) : null}
          <Fila etiqueta="Origen">{origenLabel(contacto.origen)}</Fila>
          {contacto.idioma ? <Fila etiqueta="Idioma">{IDIOMAS[contacto.idioma] ?? contacto.idioma}</Fila> : null}
          {contacto.pais ? <Fila etiqueta="País">{contacto.pais}</Fila> : null}
          {contacto.responsable ? <Fila etiqueta="Responsable">{contacto.responsable}</Fila> : null}
        </dl>

        {contacto.etiquetas.length ? (
          <Seccion titulo="Etiquetas" icono={<Tag className="h-3.5 w-3.5" aria-hidden />}>
            <div className="flex flex-wrap gap-1">
              {contacto.etiquetas.slice(0, 12).map((t) => (
                <ChipSuave key={t}>{t}</ChipSuave>
              ))}
              {contacto.etiquetas.length > 12 ? <ChipSuave>+{contacto.etiquetas.length - 12}</ChipSuave> : null}
            </div>
          </Seccion>
        ) : null}

        <Seccion titulo="Reservas" icono={<BedDouble className="h-3.5 w-3.5" aria-hidden />}>
          {resumen.reservas.length ? (
            <ul className="space-y-1.5">
              {resumen.reservas.map((r) => (
                <li key={r.id} className="rounded-xl bg-[#F6F7F2] px-3 py-2">
                  <p className="text-[12.5px] font-medium text-[#141613]">
                    {fechaCorta(r.check_in)} → {fechaCorta(r.check_out)}
                  </p>
                  <p className="mt-0.5 truncate text-[11.5px] text-[#7C8176]">{[r.estado, r.habitacion, r.monto ? dinero(r.monto, r.moneda ?? 'USD') : null].filter(Boolean).join(' · ')}</p>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-[12px] text-[#A3A79C]">Sin reservas en Orbe.</p>
          )}
        </Seccion>

        <Seccion titulo="Oportunidad" icono={<Columns3 className="h-3.5 w-3.5" aria-hidden />}>
          {resumen.oportunidades.length ? (
            <ul className="space-y-1.5">
              {resumen.oportunidades.map((o) => (
                <li key={o.id} className="rounded-xl bg-[#F6F7F2] px-3 py-2">
                  <p className="truncate text-[12.5px] font-medium text-[#141613]">{o.nombre}</p>
                  <p className="mt-0.5 truncate text-[11.5px] text-[#7C8176]">
                    {[o.etapa, o.estado !== 'abierta' ? o.estado : null, o.valor ? dinero(o.valor, o.moneda) : null].filter(Boolean).join(' · ')}
                  </p>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-[12px] text-[#A3A79C]">Sin oportunidades.</p>
          )}
        </Seccion>

        {resumen.tareas ? (
          <Seccion titulo="Tareas" icono={<ListTodo className="h-3.5 w-3.5" aria-hidden />}>
            <p className="text-[12.5px] text-[#3D4238]">{resumen.tareas === 1 ? '1 tarea pendiente' : `${resumen.tareas} tareas pendientes`}</p>
          </Seccion>
        ) : null}
      </div>
      <div className="border-t border-[#EEEFE9] p-3">
        <Link href={rutaFicha} className="inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-full bg-[#F3F4EF] text-[13px] font-medium text-[#141613] transition hover:bg-[#ECEDE6]">
          Abrir la ficha completa
          <ArrowUpRight className="h-4 w-4" aria-hidden />
        </Link>
      </div>
    </aside>
  );
}

function Fila({ etiqueta, icono, children }: { etiqueta: string; icono?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="flex items-start gap-2">
      <dt className="flex w-[84px] shrink-0 items-center gap-1.5 text-[#A3A79C]">
        {icono}
        {etiqueta}
      </dt>
      <dd className="min-w-0 flex-1 text-[#3D4238]">{children}</dd>
    </div>
  );
}

function Seccion({ titulo, icono, children }: { titulo: string; icono: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="mt-5">
      <h3 className="mb-2 flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-[0.14em] text-[#7C8176]">
        {icono}
        {titulo}
      </h3>
      {children}
    </section>
  );
}
