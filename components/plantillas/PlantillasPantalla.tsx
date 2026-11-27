'use client';

import { useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { ChevronRight, Copy, Loader2, Mail, Pencil, Plus, Trash2, Workflow } from 'lucide-react';
import type { Plantilla } from '@/lib/crm/tipos';
import type { UsoPlantilla } from '@/lib/plantillas/datos';
import { CATEGORIAS_PLANTILLA } from '@/lib/plantillas/reglas';
import {
  BOTON_OSCURO,
  ChipEstado,
  ETIQUETA,
  EncabezadoEscritorio,
  EncabezadoMovil,
  LG_BOTON_FILA,
  LG_BOTON_FILA_PELIGRO,
  M_BOTON_ICONO,
  M_ETIQUETA,
  M_LISTA,
  SEGMENTO_CONTENEDOR,
  SegmentoMovil,
  TARJETA,
  segmento,
} from '@/components/panel/disenio';
import { AvisoFlotante, CLASE_BOTON_SECUNDARIO, ErrorCaja, Hoja, api, fechaRelativa, mensajeError, useAviso, type DatosAviso } from '@/components/panel/comun';
import { HojaEditorCorreo, NUEVA, borradorDe, type BorradorCorreo } from './EditorCorreo';
import { MiniaturaCorreo } from './MarcoCorreo';
import { PlantillasWhatsApp } from './WhatsApp';

// /plantillas: Correo (las del lodge, importadas de GHL, editables acá) y WhatsApp (las de
// Meta, leídas en vivo por Zernio). La pestaña va en la URL: ?tab=whatsapp.

type Pestana = 'correo' | 'whatsapp';

interface Props {
  plantillas: Plantilla[];
  usos: Record<string, UsoPlantilla[]>;
  pestana: Pestana;
}

const IDIOMA: Record<string, string> = { en: 'Inglés', es: 'Español' };

export function PlantillasPantalla({ plantillas, usos, pestana: inicial }: Props) {
  const router = useRouter();
  const pathname = usePathname();
  const [pestana, setPestana] = useState<Pestana>(inicial);
  const [editando, setEditando] = useState<BorradorCorreo | null>(null);
  const [aBorrar, setABorrar] = useState<Plantilla | null>(null);
  const [duplicando, setDuplicando] = useState<string | null>(null);
  const [aviso, setAviso] = useState<DatosAviso | null>(null);
  const { crear } = useAviso();

  const cambiarPestana = (p: Pestana) => {
    setPestana(p);
    router.replace(p === 'whatsapp' ? `${pathname}?tab=whatsapp` : pathname, { scroll: false });
  };

  const sinAsunto = plantillas.filter((p) => !p.asunto?.trim()).length;
  const bajada =
    pestana === 'correo'
      ? `${plantillas.length} plantillas de correo${sinAsunto ? ` · ${sinAsunto} sin asunto` : ''}`
      : 'Las aprobadas por Meta, para escribir fuera de las 24 horas';

  async function duplicar(p: Plantilla) {
    setDuplicando(p.id);
    try {
      const r = await api<{ plantilla: Plantilla }>(`/api/plantillas/${p.id}/duplicar`, { method: 'POST' });
      setAviso(crear(`Se creó «${r.plantilla.nombre}»`, { accion: { label: 'Editar', onClick: () => setEditando(borradorDe(r.plantilla)) } }));
      router.refresh();
    } catch (e) {
      setAviso(crear(mensajeError(e, 'No se pudo duplicar.'), { tono: 'error' }));
    } finally {
      setDuplicando(null);
    }
  }

  const abrirNueva = () => setEditando({ ...NUEVA });

  const grupos = CATEGORIAS_PLANTILLA.map((c) => ({ ...c, items: plantillas.filter((p) => p.categoria === c.id) })).filter((g) => g.items.length);

  return (
    <div className="lg:pb-6">
      <EncabezadoEscritorio
        sobretitulo="Automatización"
        titulo="Plantillas"
        bajada={bajada}
        acciones={
          <>
            <div className={SEGMENTO_CONTENEDOR} role="tablist" aria-label="Canal">
              <button type="button" role="tab" aria-selected={pestana === 'correo'} className={segmento(pestana === 'correo')} onClick={() => cambiarPestana('correo')}>
                Correo
              </button>
              <button type="button" role="tab" aria-selected={pestana === 'whatsapp'} className={segmento(pestana === 'whatsapp')} onClick={() => cambiarPestana('whatsapp')}>
                WhatsApp
              </button>
            </div>
            {pestana === 'correo' ? (
              <button type="button" onClick={abrirNueva} className={BOTON_OSCURO}>
                <Plus className="h-4 w-4" aria-hidden /> Nueva plantilla
              </button>
            ) : null}
          </>
        }
      />
      <EncabezadoMovil
        sobretitulo="Automatización"
        titulo="Plantillas"
        bajada={bajada}
        accion={
          pestana === 'correo' ? (
            <button type="button" onClick={abrirNueva} className={M_BOTON_ICONO} aria-label="Nueva plantilla">
              <Plus className="h-5 w-5" strokeWidth={1.8} aria-hidden />
            </button>
          ) : null
        }
      />
      <SegmentoMovil
        etiqueta="Canal"
        className="mb-4 lg:hidden"
        valor={pestana}
        onCambiar={cambiarPestana}
        opciones={[
          { id: 'correo', label: 'Correo' },
          { id: 'whatsapp', label: 'WhatsApp' },
        ]}
      />

      {pestana === 'whatsapp' ? (
        <PlantillasWhatsApp />
      ) : !plantillas.length ? (
        <div className="rounded-[20px] border border-dashed border-[#DCDED6] bg-white/60 px-4 py-14 text-center text-[13px] text-[#7C8176]">Todavía no hay plantillas de correo.</div>
      ) : (
        <div className="space-y-8">
          {grupos.map((g) => (
            <section key={g.id} aria-labelledby={`pl-${g.id}`}>
              <h2 id={`pl-${g.id}`} className={`mb-3 ${M_ETIQUETA} ${ETIQUETA}`}>
                {g.label}
              </h2>

              <ul className="hidden gap-5 lg:grid lg:grid-cols-2 2xl:grid-cols-3">
                {g.items.map((p) => (
                  <li key={p.id} className={`flex flex-col border p-5 ${TARJETA}`}>
                    <button type="button" onClick={() => setEditando(borradorDe(p))} className="block text-left" aria-label={`Abrir ${p.nombre}`}>
                      <MiniaturaCorreo html={p.cuerpo} titulo={p.nombre} alto={200} />
                    </button>
                    <div className="mt-4 flex items-start justify-between gap-2">
                      <h3 className="min-w-0 text-[15px] font-semibold leading-snug tracking-[-0.01em] text-[#141613]">{p.nombre}</h3>
                      <ChipEstado tono="gris" punto={false}>
                        {IDIOMA[p.idioma] ?? p.idioma}
                      </ChipEstado>
                    </div>
                    {p.asunto?.trim() ? (
                      <p className="mt-1 line-clamp-2 text-[13px] text-[#3D4238]">
                        <span className="text-[#A3A79C]">Asunto: </span>
                        {p.asunto}
                      </p>
                    ) : (
                      <p className="mt-1.5">
                        <ChipEstado tono="rojo">Sin asunto: no se envía</ChipEstado>
                      </p>
                    )}
                    <Usos usos={usos[p.id]} />
                    <div className="mt-auto flex items-center gap-1.5 border-t border-[#F0F1EC] pt-3.5 [&:not(:first-child)]:mt-4">
                      <span className="mr-auto text-[12px] text-[#A3A79C]">Cambiada {fechaRelativa(p.updated_at)}</span>
                      <button type="button" onClick={() => setEditando(borradorDe(p))} className={`inline-flex items-center gap-1 ${LG_BOTON_FILA}`}>
                        <Pencil className="h-3.5 w-3.5" aria-hidden /> Editar
                      </button>
                      <button type="button" onClick={() => void duplicar(p)} disabled={duplicando === p.id} className={`inline-flex items-center gap-1 ${LG_BOTON_FILA}`}>
                        {duplicando === p.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <Copy className="h-3.5 w-3.5" aria-hidden />} Duplicar
                      </button>
                      <button type="button" onClick={() => setABorrar(p)} aria-label={`Borrar ${p.nombre}`} className={`inline-flex items-center gap-1 ${LG_BOTON_FILA_PELIGRO}`}>
                        <Trash2 className="h-3.5 w-3.5" aria-hidden />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>

              <ul className={`lg:hidden ${M_LISTA}`}>
                {g.items.map((p) => (
                  <li key={p.id}>
                    <details className="group">
                      <summary className="flex min-h-[64px] cursor-pointer list-none items-center gap-2.5 py-3 [&::-webkit-details-marker]:hidden">
                        <Mail className="h-4 w-4 shrink-0 text-[#9DA295]" aria-hidden />
                        <span className="min-w-0 flex-1">
                          <span className="block text-[14px] font-semibold leading-snug text-[#151914]">{p.nombre}</span>
                          <span className={`mt-0.5 block truncate text-[11.5px] ${p.asunto?.trim() ? 'text-[#6F7568]' : 'font-medium text-[#B03A0B]'}`}>{p.asunto?.trim() || 'Sin asunto: no se envía'}</span>
                        </span>
                        <ChevronRight className="h-4 w-4 shrink-0 text-[#9DA295] transition-transform group-open:rotate-90" aria-hidden />
                      </summary>
                      <div className="pb-4">
                        <MiniaturaCorreo html={p.cuerpo} titulo={p.nombre} alto={240} />
                        <Usos usos={usos[p.id]} />
                        <div className="mt-3 grid grid-cols-3 gap-2">
                          <button type="button" onClick={() => setEditando(borradorDe(p))} className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-[13px] bg-[#141813] text-[13px] font-medium text-white">
                            <Pencil className="h-4 w-4" aria-hidden /> Editar
                          </button>
                          <button type="button" onClick={() => void duplicar(p)} className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-[13px] border border-[#E9ECE3] bg-[#F4F5EF] text-[13px] font-medium text-[#151914]">
                            <Copy className="h-4 w-4" aria-hidden /> Duplicar
                          </button>
                          <button type="button" onClick={() => setABorrar(p)} className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-[13px] border border-[#F3D3C4] bg-[#FDF4EF] text-[13px] font-medium text-[#B03A0B]">
                            <Trash2 className="h-4 w-4" aria-hidden /> Borrar
                          </button>
                        </div>
                      </div>
                    </details>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}

      <HojaEditorCorreo
        borrador={editando}
        onCerrar={() => setEditando(null)}
        onGuardada={(p, nueva) => {
          setEditando(null);
          setAviso(crear(nueva ? `Se creó «${p.nombre}»` : 'Plantilla guardada'));
          router.refresh();
        }}
      />
      <HojaBorrar
        plantilla={aBorrar}
        usos={aBorrar ? usos[aBorrar.id] ?? [] : []}
        onCerrar={() => setABorrar(null)}
        onBorrada={(p) => {
          setABorrar(null);
          setAviso(crear(`Se borró «${p.nombre}»`));
          router.refresh();
        }}
      />
      <AvisoFlotante aviso={aviso} onCerrar={() => setAviso(null)} />
    </div>
  );
}

function Usos({ usos }: { usos?: UsoPlantilla[] }) {
  if (!usos?.length) return <p className="mt-2 text-[12px] text-[#A3A79C]">Ninguna automatización la usa.</p>;
  return (
    <p className="mt-2 flex flex-wrap items-center gap-1.5 text-[12px] text-[#7C8176]">
      <Workflow className="h-3.5 w-3.5 shrink-0" aria-hidden />
      {usos.map((u) => (
        <Link key={`${u.clave}-${u.detalle}`} href={`/automatizaciones/${u.clave}`} className="rounded-full bg-[#EEF8D6] px-2 py-0.5 font-medium text-[#4A6B17] hover:bg-[#E3F2C2]">
          {u.nombre}
          {u.detalle ? ` · ${u.detalle}` : ''}
        </Link>
      ))}
    </p>
  );
}

function HojaBorrar({ plantilla, usos, onCerrar, onBorrada }: { plantilla: Plantilla | null; usos: UsoPlantilla[]; onCerrar: () => void; onBorrada: (p: Plantilla) => void }) {
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function borrar() {
    if (!plantilla) return;
    setOcupado(true);
    setError(null);
    try {
      await api(`/api/plantillas/${plantilla.id}`, { method: 'DELETE' });
      onBorrada(plantilla);
    } catch (e) {
      setError(mensajeError(e, 'No se pudo borrar.'));
    } finally {
      setOcupado(false);
    }
  }
  return (
    <Hoja
      abierta={!!plantilla}
      onCerrar={() => !ocupado && onCerrar()}
      titulo="¿Borrar esta plantilla?"
      descripcion="No se puede deshacer."
      mostrarDescripcion
      pie={
        <div className="flex gap-2">
          <button type="button" onClick={onCerrar} disabled={ocupado} className={`${CLASE_BOTON_SECUNDARIO} flex-1`}>
            Cancelar
          </button>
          <button
            type="button"
            onClick={() => void borrar()}
            disabled={ocupado || usos.length > 0}
            className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-full bg-[#C2410C] px-4 text-sm font-medium text-white transition hover:bg-[#A8380A] disabled:opacity-50 max-lg:min-h-11"
          >
            {ocupado ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Trash2 className="h-4 w-4" aria-hidden />}
            Borrar
          </button>
        </div>
      }
    >
      {plantilla ? (
        <div className="space-y-3 text-[14px] text-[#3D4238]">
          <p>
            <span className="font-semibold text-[#141613]">«{plantilla.nombre}»</span> se borra para siempre.
          </p>
          {usos.length ? (
            <p className="rounded-[14px] bg-[#FDF1DC] px-3 py-2.5 text-[13px] text-[#8A5300]">
              La usa {usos.map((u) => `«${u.nombre}»`).join(', ')}. Elegí otra plantilla en esa automatización antes de borrarla.
            </p>
          ) : null}
          {error ? <ErrorCaja mensaje={error} /> : null}
        </div>
      ) : null}
    </Hoja>
  );
}

