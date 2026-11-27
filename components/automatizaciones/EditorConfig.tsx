'use client';

import { useMemo, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AlertTriangle, ArrowDown, ArrowUp, Loader2, Plus, Save, Trash2 } from 'lucide-react';
import type { Editor, PlantillaResumen, PlantillaWhatsAppConfig } from '@/lib/automatizaciones/catalogo';
import { buscarPlantilla } from '@/lib/automatizaciones/catalogo';
import type { ListaWhatsApp } from '@/lib/plantillas/whatsapp';
import { CLASE_BOTON_PRIMARIO, CLASE_INPUT, ErrorCaja, api, mensajeError } from '@/components/panel/comun';
import { LG_CAMPO, LG_ROTULO } from '@/components/panel/disenio';

// Editor de la configuración de una automatización, según su tipo: plantillas de correo y
// WhatsApp, esperas, etiquetas, etapa del pipeline, horario. Guarda con PATCH; no envía nada.

type Config = Record<string, unknown>;

interface Props {
  clave: string;
  editor: Editor;
  config: Config;
  plantillas: PlantillaResumen[];
  etapas: string[];
  whatsapp: ListaWhatsApp | null;
  onGuardado: (texto: string) => void;
}

const SELECT = `${CLASE_INPUT} ${LG_CAMPO} pr-8`;
const INPUT = `${CLASE_INPUT} ${LG_CAMPO}`;

function Fila({ label, ayuda, children }: { label: string; ayuda?: ReactNode; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <label className="block">
        <span className={`mb-1.5 block text-[12px] font-medium text-[#7C8176] ${LG_ROTULO}`}>{label}</span>
        {children}
      </label>
      {ayuda ? <div className="mt-1 text-[11.5px] leading-snug text-[#A3A79C]">{ayuda}</div> : null}
    </div>
  );
}

function Casilla({ marcada, onCambiar, children }: { marcada: boolean; onCambiar: (v: boolean) => void; children: ReactNode }) {
  return (
    <label className="flex min-h-11 cursor-pointer items-center gap-2.5 text-[13.5px] text-[#141613] lg:min-h-9">
      <input type="checkbox" checked={marcada} onChange={(e) => onCambiar(e.target.checked)} className="h-4 w-4 rounded border-[#C9CCC2] accent-[#141613]" />
      {children}
    </label>
  );
}

function SelectorCorreo({ valor, onCambiar, plantillas, ninguna }: { valor: string | null; onCambiar: (v: string | null) => void; plantillas: PlantillaResumen[]; ninguna?: string }) {
  const p = buscarPlantilla(plantillas, valor);
  return (
    <div>
      <select className={SELECT} value={p?.id ?? (valor ? '__falta' : '')} onChange={(e) => onCambiar(e.target.value || null)}>
        {ninguna !== undefined ? <option value="">{ninguna}</option> : null}
        {valor && !p ? <option value="__falta">«{valor}» (no existe)</option> : null}
        {plantillas.map((x) => (
          <option key={x.id} value={x.id}>
            {x.nombre}
            {x.asunto?.trim() ? '' : ' · sin asunto'}
          </option>
        ))}
      </select>
      {p ? (
        p.asunto?.trim() ? (
          <p className="mt-1 truncate text-[12px] text-[#7C8176]">Asunto: {p.asunto}</p>
        ) : (
          <p className="mt-1 flex items-center gap-1 text-[12px] font-medium text-[#B03A0B]">
            <AlertTriangle className="h-3.5 w-3.5" aria-hidden /> Sin asunto: no se envía.{' '}
            <Link href="/plantillas" className="underline underline-offset-2">
              Ponéselo en Plantillas
            </Link>
          </p>
        )
      ) : null}
    </div>
  );
}

const SUGERENCIAS_PARAMETRO = ['{{contact.first_name}}', '{{contact.checkin}}', '{{contact.checkout}}', '{{contact.id_de_reserva}}', '{{enlace_resena}}'];

function SelectorWhatsApp({ valor, onCambiar, whatsapp }: { valor: PlantillaWhatsAppConfig | null; onCambiar: (v: PlantillaWhatsAppConfig | null) => void; whatsapp: ListaWhatsApp | null }) {
  const aprobadas = (whatsapp?.plantillas ?? []).filter((p) => p.estado === 'APPROVED');
  const elegida = valor ? aprobadas.find((p) => p.nombre === valor.nombre && p.idioma === valor.idioma) : null;
  const cantidad = elegida?.variables ?? valor?.parametros.length ?? 0;

  if (!whatsapp?.conectado) {
    return (
      <div className="rounded-[14px] bg-[#F4F5EF] px-3 py-2.5 text-[12.5px] leading-snug text-[#7C8176]">
        WhatsApp todavía no está conectado. Cuando lo esté, acá vas a poder elegir una plantilla aprobada por Meta (fuera de las 24 horas solo se puede
        escribir con plantilla).
        {valor ? <span className="mt-1 block font-medium text-[#3D4238]">Guardada: {valor.nombre} ({valor.idioma})</span> : null}
      </div>
    );
  }
  return (
    <div className="space-y-2.5">
      <select
        className={SELECT}
        value={valor ? `${valor.nombre}|${valor.idioma}` : ''}
        onChange={(e) => {
          if (!e.target.value) return onCambiar(null);
          const [nombre, idioma] = e.target.value.split('|');
          const p = aprobadas.find((x) => x.nombre === nombre && x.idioma === idioma);
          onCambiar({ nombre, idioma, parametros: Array.from({ length: p?.variables ?? 0 }, (_, i) => valor?.parametros[i] ?? (i === 0 ? '{{contact.first_name}}' : '')) });
        }}
      >
        <option value="">No enviar WhatsApp</option>
        {valor && !elegida ? <option value={`${valor.nombre}|${valor.idioma}`}>{valor.nombre} ({valor.idioma}) · no aprobada</option> : null}
        {aprobadas.map((p) => (
          <option key={`${p.cuentaId}-${p.id}`} value={`${p.nombre}|${p.idioma}`}>
            {p.nombre} ({p.idioma})
          </option>
        ))}
      </select>
      {!aprobadas.length ? <p className="text-[12px] text-[#7C8176]">Todavía no hay plantillas aprobadas. Creá una en Plantillas → WhatsApp.</p> : null}
      {elegida ? <p className="whitespace-pre-wrap rounded-xl bg-[#EFEAE2] px-3 py-2 text-[13px] text-[#111B21]">{elegida.cuerpo}</p> : null}
      {valor
        ? Array.from({ length: cantidad }, (_, i) => (
            <Fila key={i} label={`Dato {{${i + 1}}}`} ayuda={<span className="flex flex-wrap gap-1">{SUGERENCIAS_PARAMETRO.map((s) => (
              <button key={s} type="button" onClick={() => onCambiar({ ...valor, parametros: Object.assign([...valor.parametros], { [i]: s }) })} className="rounded bg-[#F0F1EC] px-1.5 py-0.5 font-mono text-[11px] text-[#3D4238] hover:bg-[#E6E7E0]">
                {s}
              </button>
            ))}</span>}>
              <input className={INPUT} value={valor.parametros[i] ?? ''} onChange={(e) => onCambiar({ ...valor, parametros: Object.assign([...valor.parametros], { [i]: e.target.value }) })} />
            </Fila>
          ))
        : null}
    </div>
  );
}

const CANALES = [
  { id: 'whatsapp', label: 'WhatsApp' },
  { id: 'instagram', label: 'Instagram' },
  { id: 'messenger', label: 'Messenger' },
  { id: 'correo', label: 'Correo' },
];

export function EditorConfig({ clave, editor, config, plantillas, etapas, whatsapp, onGuardado }: Props) {
  const router = useRouter();
  const [c, setC] = useState<Config>(config);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sucio = useMemo(() => JSON.stringify(c) !== JSON.stringify(config), [c, config]);
  const poner = (k: string, v: unknown) => {
    setC((x) => ({ ...x, [k]: v }));
    setError(null);
  };
  const num = (k: string, d: number) => (typeof c[k] === 'number' ? (c[k] as number) : Number(c[k] ?? d));

  async function guardar() {
    setGuardando(true);
    setError(null);
    try {
      await api(`/api/automatizaciones/${clave}`, { method: 'PATCH', body: { config: c } });
      onGuardado('Configuración guardada');
      router.refresh();
    } catch (e) {
      setError(mensajeError(e, 'No se pudo guardar.'));
    } finally {
      setGuardando(false);
    }
  }

  const wa = (c.plantilla_whatsapp as PlantillaWhatsAppConfig | null) ?? null;
  const pasos = (Array.isArray(c.pasos) ? c.pasos : []) as { plantilla: string; esperar_dias: number }[];
  const ponerPaso = (i: number, cambios: Partial<{ plantilla: string; esperar_dias: number }>) => poner('pasos', pasos.map((p, j) => (j === i ? { ...p, ...cambios } : p)));
  const moverPaso = (i: number, d: number) => {
    const xs = [...pasos];
    const [p] = xs.splice(i, 1);
    xs.splice(i + d, 0, p);
    poner('pasos', xs);
  };

  let campos: ReactNode = null;
  if (editor === 'mensajes' || editor === 'resena') {
    campos = (
      <>
        {editor === 'resena' ? (
          <div className="grid gap-4 sm:grid-cols-[160px_minmax(0,1fr)]">
            <Fila label="Días después del check-out">
              <input type="number" min={1} max={30} className={INPUT} value={num('dias_despues_checkout', 3)} onChange={(e) => poner('dias_despues_checkout', Number(e.target.value))} />
            </Fila>
            <Fila label="Enlace para dejar la reseña" ayuda="El de Google Business. Va en {{enlace_resena}}.">
              <input type="url" className={INPUT} value={String(c.enlace_resena ?? '')} onChange={(e) => poner('enlace_resena', e.target.value)} placeholder="https://g.page/r/…/review" />
            </Fila>
          </div>
        ) : null}
        <Fila label="Correo">
          <SelectorCorreo valor={(c.plantilla_correo as string) ?? null} onCambiar={(v) => poner('plantilla_correo', v)} plantillas={plantillas} ninguna="No enviar correo" />
        </Fila>
        <Fila label="WhatsApp">
          <SelectorWhatsApp valor={wa} onCambiar={(v) => poner('plantilla_whatsapp', v)} whatsapp={whatsapp} />
        </Fila>
      </>
    );
  } else if (editor === 'cancelada') {
    campos = (
      <>
        <Casilla marcada={c.notificar_equipo !== false} onCambiar={(v) => poner('notificar_equipo', v)}>
          Avisar al equipo en la campana
        </Casilla>
        <Fila label="Correo al huésped (opcional)">
          <SelectorCorreo valor={(c.plantilla_correo as string) ?? null} onCambiar={(v) => poner('plantilla_correo', v)} plantillas={plantillas} ninguna="No enviar correo" />
        </Fila>
      </>
    );
  } else if (editor === 'secuencia') {
    campos = (
      <>
        <div className="grid gap-4 sm:grid-cols-2">
          <Fila label="Entra quien tenga la etiqueta" ayuda="El importador la pone a las agencias nuevas con correo, si marcás la casilla.">
            <input className={INPUT} value={String(c.etiqueta ?? '')} onChange={(e) => poner('etiqueta', e.target.value)} />
          </Fila>
          <Fila label="Excepto con la etiqueta" ayuda="Los duplicados por revisar no entran.">
            <input className={INPUT} value={String(c.excluir_etiqueta ?? '')} onChange={(e) => poner('excluir_etiqueta', e.target.value)} />
          </Fila>
        </div>
        <div>
          <p className={`mb-2 text-[12px] font-medium text-[#7C8176] ${LG_ROTULO}`}>Correos</p>
          <ol className="space-y-2.5">
            {pasos.map((p, i) => (
              <li key={i} className="rounded-[16px] border border-[#E6E7E0] bg-[#FAFBF7] p-3">
                <div className="mb-2 flex items-center gap-2">
                  <span className="grid h-6 w-6 place-items-center rounded-full bg-[#141613] text-[11px] font-semibold text-white">{i + 1}</span>
                  <span className="text-[13px] font-semibold text-[#141613]">Correo {i + 1}</span>
                  <span className="ml-auto flex gap-1">
                    <button type="button" disabled={i === 0} onClick={() => moverPaso(i, -1)} aria-label="Subir" className="grid h-9 w-9 place-items-center rounded-full text-[#7C8176] hover:bg-white disabled:opacity-30">
                      <ArrowUp className="h-4 w-4" />
                    </button>
                    <button type="button" disabled={i === pasos.length - 1} onClick={() => moverPaso(i, 1)} aria-label="Bajar" className="grid h-9 w-9 place-items-center rounded-full text-[#7C8176] hover:bg-white disabled:opacity-30">
                      <ArrowDown className="h-4 w-4" />
                    </button>
                    <button type="button" disabled={pasos.length <= 1} onClick={() => poner('pasos', pasos.filter((_, j) => j !== i))} aria-label={`Quitar el correo ${i + 1}`} className="grid h-9 w-9 place-items-center rounded-full text-[#C2410C] hover:bg-white disabled:opacity-30">
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </span>
                </div>
                <div className="grid gap-3 sm:grid-cols-[130px_minmax(0,1fr)]">
                  <Fila label={i === 0 ? 'Días al entrar' : 'Días después del anterior'}>
                    <input type="number" min={0} max={90} className={INPUT} value={p.esperar_dias} onChange={(e) => ponerPaso(i, { esperar_dias: Number(e.target.value) })} />
                  </Fila>
                  <Fila label="Plantilla">
                    <SelectorCorreo valor={p.plantilla} onCambiar={(v) => ponerPaso(i, { plantilla: v ?? '' })} plantillas={plantillas} />
                  </Fila>
                </div>
              </li>
            ))}
          </ol>
          {pasos.length < 8 ? (
            <button type="button" onClick={() => poner('pasos', [...pasos, { plantilla: plantillas[0]?.id ?? '', esperar_dias: 7 }])} className="mt-2 inline-flex h-10 items-center gap-1.5 rounded-full bg-[#EEF8D6] px-3.5 text-[13px] font-medium text-[#4A6B17] hover:bg-[#E3F2C2]">
              <Plus className="h-4 w-4" /> Agregar correo
            </button>
          ) : null}
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Fila label="Días abierta después del último" ayuda="Si responde en esos días, igual se detiene y se avisa.">
            <input type="number" min={0} max={60} className={INPUT} value={num('dias_espera_final', 3)} onChange={(e) => poner('dias_espera_final', Number(e.target.value))} />
          </Fila>
          <Fila label="Máximo de correos por día" ayuda="Gmail corta a 200 por día y pausa los envíos masivos.">
            <input type="number" min={1} max={200} className={INPUT} value={num('max_por_dia', 40)} onChange={(e) => poner('max_por_dia', Number(e.target.value))} />
          </Fila>
        </div>
      </>
    );
  } else if (editor === 'respuesta' || editor === 'rebotes') {
    campos = (
      <>
        <Fila label="Mover la oportunidad a">
          <select className={SELECT} value={String(c.etapa ?? '')} onChange={(e) => poner('etapa', e.target.value || null)}>
            <option value="">No moverla</option>
            {etapas.map((e) => (
              <option key={e} value={e}>
                {e}
              </option>
            ))}
          </select>
        </Fila>
        {editor === 'rebotes' ? (
          <Fila label="Etiqueta para el contacto">
            <input className={INPUT} value={String(c.etiqueta ?? '')} onChange={(e) => poner('etiqueta', e.target.value)} placeholder="correo-rebotado" />
          </Fila>
        ) : (
          <Casilla marcada={c.quitar_etiqueta !== false} onCambiar={(v) => poner('quitar_etiqueta', v)}>
            Quitarle la etiqueta de la secuencia
          </Casilla>
        )}
        <Casilla marcada={c.notificar_equipo !== false} onCambiar={(v) => poner('notificar_equipo', v)}>
          Avisar al equipo en la campana
        </Casilla>
      </>
    );
  } else if (editor === 'sin_respuesta') {
    const canales = (Array.isArray(c.canales) ? c.canales : []) as string[];
    campos = (
      <>
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          <Fila label="Horas hábiles">
            <input type="number" min={1} max={72} className={INPUT} value={num('horas', 4)} onChange={(e) => poner('horas', Number(e.target.value))} />
          </Fila>
          <Fila label="Desde (hora)">
            <input type="number" min={0} max={23} className={INPUT} value={num('hora_inicio', 7)} onChange={(e) => poner('hora_inicio', Number(e.target.value))} />
          </Fila>
          <Fila label="Hasta (hora)">
            <input type="number" min={1} max={24} className={INPUT} value={num('hora_fin', 19)} onChange={(e) => poner('hora_fin', Number(e.target.value))} />
          </Fila>
          <Fila label="Mirar días atrás">
            <input type="number" min={1} max={14} className={INPUT} value={num('max_dias', 3)} onChange={(e) => poner('max_dias', Number(e.target.value))} />
          </Fila>
        </div>
        <fieldset>
          <legend className={`mb-1 text-[12px] font-medium text-[#7C8176] ${LG_ROTULO}`}>Canales</legend>
          <div className="flex flex-wrap gap-x-5">
            {CANALES.map((x) => (
              <Casilla key={x.id} marcada={canales.includes(x.id)} onCambiar={(v) => poner('canales', v ? [...canales, x.id] : canales.filter((k) => k !== x.id))}>
                {x.label}
              </Casilla>
            ))}
          </div>
        </fieldset>
        <Fila label="Prioridad de la tarea">
          <select className={SELECT} value={c.prioridad === 'normal' ? 'normal' : 'alta'} onChange={(e) => poner('prioridad', e.target.value)}>
            <option value="alta">Alta</option>
            <option value="normal">Normal</option>
          </select>
        </Fila>
        <p className="text-[12px] text-[#A3A79C]">Se revisa una vez al día (9:00 a. m.): el plan de Vercel solo permite un cron diario.</p>
      </>
    );
  }

  return (
    <div className="space-y-4">
      {campos}
      {error ? <ErrorCaja mensaje={error} /> : null}
      <div className="flex items-center justify-end gap-3 border-t border-[#F0F1EC] pt-4">
        {sucio ? <span className="mr-auto text-[12.5px] text-[#7C8176]">Cambios sin guardar</span> : null}
        <button type="button" onClick={() => void guardar()} disabled={!sucio || guardando} className={`${CLASE_BOTON_PRIMARIO} max-lg:w-full`}>
          {guardando ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Save className="h-4 w-4" aria-hidden />}
          {guardando ? 'Guardando…' : 'Guardar'}
        </button>
      </div>
    </div>
  );
}
