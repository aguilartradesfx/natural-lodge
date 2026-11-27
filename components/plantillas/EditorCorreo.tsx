'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Loader2, Save } from 'lucide-react';
import type { Plantilla } from '@/lib/crm/tipos';
import { armarCorreo } from '@/lib/automatizaciones/armado';
import { FUENTES_EJEMPLO, VARIABLES_DISPONIBLES, variablesUsadas } from '@/lib/automatizaciones/variables';
import { CATEGORIAS_PLANTILLA, IDIOMAS_PLANTILLA, type CategoriaPlantilla } from '@/lib/plantillas/reglas';
import { CLASE_BOTON_PRIMARIO, CLASE_BOTON_SECUNDARIO, CLASE_INPUT, ErrorCaja, Hoja, api, mensajeError } from '@/components/panel/comun';
import { LG_CAMPO, LG_ROTULO, SEGMENTO_CONTENEDOR, segmento } from '@/components/panel/disenio';
import { MarcoCorreo } from './MarcoCorreo';

// Editor de una plantilla de correo: nombre, categoría, idioma, asunto y HTML, con la vista
// previa en vivo (con datos de ejemplo o con las variables a la vista) y la ayuda de variables.

export interface BorradorCorreo {
  id: string | null;
  nombre: string;
  categoria: CategoriaPlantilla;
  idioma: string;
  asunto: string;
  cuerpo: string;
}

export const NUEVA: BorradorCorreo = {
  id: null,
  nombre: '',
  categoria: 'huesped',
  idioma: 'en',
  asunto: '',
  cuerpo: '<div style="max-width:600px;margin:0 auto;padding:24px;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.6;color:#222;">\n  <p>Hi {{contact.first_name}},</p>\n  <p></p>\n  <p>Warm regards,<br>The Natural Lodge Caño Negro Team</p>\n</div>',
};

export function borradorDe(p: Plantilla): BorradorCorreo {
  return { id: p.id, nombre: p.nombre, categoria: p.categoria, idioma: p.idioma, asunto: p.asunto ?? '', cuerpo: p.cuerpo };
}

const INPUT = `${CLASE_INPUT} ${LG_CAMPO}`;

interface PropsEditor {
  borrador: BorradorCorreo | null;
  onCerrar: () => void;
  onGuardada: (p: Plantilla, nueva: boolean) => void;
}

/** Se monta de nuevo con cada plantilla que se abre (el borrador arranca de sus datos). */
export function HojaEditorCorreo({ borrador, onCerrar, onGuardada }: PropsEditor) {
  if (!borrador) return null;
  return <Editor key={borrador.id ?? 'nueva'} inicial={borrador} onCerrar={onCerrar} onGuardada={onGuardada} />;
}

function Editor({ inicial, onCerrar, onGuardada }: { inicial: BorradorCorreo } & Omit<PropsEditor, 'borrador'>) {
  const [b, setB] = useState<BorradorCorreo>(inicial);
  const [modo, setModo] = useState<'ejemplo' | 'variables'>('ejemplo');
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [vista, setVista] = useState(inicial.cuerpo);
  const refHtml = useRef<HTMLTextAreaElement>(null);
  const refAsunto = useRef<HTMLInputElement>(null);
  const ultimoFoco = useRef<'asunto' | 'html'>('html');

  // La vista previa espera a que se deje de escribir (el HTML importado pesa 10–16 KB).
  useEffect(() => {
    const t = window.setTimeout(() => setVista(b.cuerpo), 350);
    return () => window.clearTimeout(t);
  }, [b.cuerpo]);

  const armado = useMemo(
    () => armarCorreo({ id: 'x', nombre: b.nombre, asunto: b.asunto, cuerpo: vista, categoria: b.categoria, idioma: b.idioma }, FUENTES_EJEMPLO),
    [vista, b.asunto, b.categoria, b.idioma, b.nombre],
  );
  const usadas = useMemo(() => variablesUsadas(`${b.asunto} ${b.cuerpo}`), [b.asunto, b.cuerpo]);
  const desconocidas = usadas.filter((v) => !VARIABLES_DISPONIBLES.some((d) => d.variable === `{{${v}}}`) && !v.startsWith('contact.'));

  const poner = <K extends keyof BorradorCorreo>(k: K, v: BorradorCorreo[K]) => {
    setB((x) => ({ ...x, [k]: v }));
    setError(null);
  };

  function insertar(variable: string) {
    const enAsunto = ultimoFoco.current === 'asunto' && !variable.startsWith('#');
    const el = enAsunto ? refAsunto.current : refHtml.current;
    const campo = enAsunto ? 'asunto' : 'cuerpo';
    const texto = b[campo];
    const ini = el?.selectionStart ?? texto.length;
    const fin = el?.selectionEnd ?? texto.length;
    const nuevo = texto.slice(0, ini) + variable + texto.slice(fin);
    poner(campo, nuevo);
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(ini + variable.length, ini + variable.length);
    });
  }

  async function guardar() {
    setGuardando(true);
    setError(null);
    try {
      const cuerpo = { nombre: b.nombre, categoria: b.categoria, idioma: b.idioma, asunto: b.asunto, cuerpo: b.cuerpo };
      const r = b.id
        ? await api<{ plantilla: Plantilla }>(`/api/plantillas/${b.id}`, { method: 'PATCH', body: cuerpo })
        : await api<{ plantilla: Plantilla }>('/api/plantillas', { method: 'POST', body: cuerpo });
      onGuardada(r.plantilla, !b.id);
    } catch (e) {
      setError(mensajeError(e, 'No se pudo guardar la plantilla.'));
    } finally {
      setGuardando(false);
    }
  }

  return (
    <Hoja
      abierta
      onCerrar={() => !guardando && onCerrar()}
      titulo={b.id ? 'Editar plantilla' : 'Nueva plantilla de correo'}
      descripcion="Nombre, categoría, idioma, asunto y HTML del correo, con vista previa."
      ancho="sm:max-w-2xl lg:max-w-[1200px]"
      pie={
        <div className="space-y-2">
          {error ? <ErrorCaja mensaje={error} /> : null}
          <div className="flex items-center gap-2">
            {!b.asunto.trim() ? <p className="mr-auto hidden text-[12.5px] font-medium text-[#B03A0B] lg:block">Sin asunto: las automatizaciones no la envían.</p> : <span className="mr-auto" />}
            <button type="button" onClick={onCerrar} disabled={guardando} className={CLASE_BOTON_SECUNDARIO}>
              Cancelar
            </button>
            <button type="button" onClick={() => void guardar()} disabled={guardando} className={`${CLASE_BOTON_PRIMARIO} max-lg:flex-1`}>
              {guardando ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Save className="h-4 w-4" aria-hidden />}
              {guardando ? 'Guardando…' : 'Guardar'}
            </button>
          </div>
        </div>
      }
    >
      <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:gap-6">
        <div className="space-y-4">
          <label className="block">
            <span className={`mb-1.5 block text-[12px] font-medium text-[#7C8176] ${LG_ROTULO}`}>Nombre</span>
            <input className={INPUT} value={b.nombre} onChange={(e) => poner('nombre', e.target.value)} placeholder="Recordatorio de llegada" maxLength={120} />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className={`mb-1.5 block text-[12px] font-medium text-[#7C8176] ${LG_ROTULO}`}>Categoría</span>
              <select className={INPUT} value={b.categoria} onChange={(e) => poner('categoria', e.target.value as CategoriaPlantilla)}>
                {CATEGORIAS_PLANTILLA.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className={`mb-1.5 block text-[12px] font-medium text-[#7C8176] ${LG_ROTULO}`}>Idioma</span>
              <select className={INPUT} value={b.idioma} onChange={(e) => poner('idioma', e.target.value)}>
                {IDIOMAS_PLANTILLA.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <label className="block">
            <span className={`mb-1.5 block text-[12px] font-medium text-[#7C8176] ${LG_ROTULO}`}>Asunto</span>
            <input
              ref={refAsunto}
              className={`${INPUT} ${!b.asunto.trim() ? 'border-[#E0A030]' : ''}`}
              value={b.asunto}
              onFocus={() => (ultimoFoco.current = 'asunto')}
              onChange={(e) => poner('asunto', e.target.value)}
              placeholder="Preparing for your visit to Caño Negro"
            />
            {!b.asunto.trim() ? <span className="mt-1 block text-[11.5px] font-medium text-[#B03A0B]">Sin asunto no se envía nunca: ponele uno.</span> : null}
          </label>
          <label className="block">
            <span className={`mb-1.5 flex items-center justify-between text-[12px] font-medium text-[#7C8176] ${LG_ROTULO}`}>
              HTML
              <span className="font-normal tabular-nums text-[#A3A79C]">{new Intl.NumberFormat('es-CR').format(b.cuerpo.length)} caracteres</span>
            </span>
            <textarea
              ref={refHtml}
              className={`${INPUT} min-h-[260px] resize-y font-mono !text-[12.5px] leading-relaxed lg:min-h-[340px]`}
              value={b.cuerpo}
              spellCheck={false}
              onFocus={() => (ultimoFoco.current = 'html')}
              onChange={(e) => poner('cuerpo', e.target.value)}
            />
          </label>
          <div>
            <p className={`mb-1.5 text-[12px] font-medium text-[#7C8176] ${LG_ROTULO}`}>Variables (tocá una para insertarla donde está el cursor)</p>
            <div className="flex flex-wrap gap-1.5">
              {VARIABLES_DISPONIBLES.map((v) => (
                <button
                  key={v.variable}
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => insertar(v.variable)}
                  title={`${v.descripcion} · ej.: ${v.ejemplo}`}
                  className={`inline-flex min-h-8 items-center rounded-full px-2.5 font-mono text-[11.5px] transition max-lg:min-h-10 ${
                    (v.variable.startsWith('#') ? b.cuerpo.includes(v.variable) : usadas.includes(v.variable.replace(/[{}]/g, ''))) ? 'bg-[#141613] text-white' : 'bg-[#EEF8D6] text-[#4A6B17] hover:bg-[#E3F2C2]'
                  }`}
                >
                  {v.variable}
                </button>
              ))}
            </div>
            <p className="mt-1.5 text-[11.5px] leading-snug text-[#A3A79C]">
              Si un dato puede faltar, usá un valor por defecto: <code className="font-mono">{'{{ contact.first_name | default: "friend" }}'}</code>. Las de reserva se llenan con la reserva más reciente del huésped.
            </p>
            {desconocidas.length ? (
              <p className="mt-1.5 text-[11.5px] font-medium text-[#8A5300]">
                No reconozco: {desconocidas.map((v) => `{{${v}}}`).join(', ')}. Van a quedar vacías.
              </p>
            ) : null}
          </div>
        </div>

        <aside aria-label="Vista previa" className="mt-6 lg:sticky lg:top-0 lg:mt-0 lg:self-start">
          <div className="mb-2 flex items-center justify-between gap-2">
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#7C8176]">Así se verá</p>
            <div className={SEGMENTO_CONTENEDOR}>
              <button type="button" className={segmento(modo === 'ejemplo')} onClick={() => setModo('ejemplo')}>
                Con datos de ejemplo
              </button>
              <button type="button" className={segmento(modo === 'variables')} onClick={() => setModo('variables')}>
                Variables
              </button>
            </div>
          </div>
          <div className="mb-2 rounded-[12px] bg-[#F4F5EF] px-3 py-2 text-[12.5px]">
            <span className="text-[#7C8176]">Asunto: </span>
            <span className={armado.asunto ? 'text-[#141613]' : 'font-medium text-[#B03A0B]'}>{modo === 'ejemplo' ? armado.asunto || 'Sin asunto' : b.asunto || 'Sin asunto'}</span>
          </div>
          <MarcoCorreo html={modo === 'ejemplo' ? armado.html : vista} titulo="Vista previa de la plantilla" alto={560} />
          {modo === 'ejemplo' && armado.pieAgregado ? (
            <p className="mt-2 text-[11.5px] text-[#7C8176]">Es de prospección y no trae #UNSUBSCRIBE#: al enviarse se le agrega el pie con el enlace de baja (CASL).</p>
          ) : null}
        </aside>
      </div>
    </Hoja>
  );
}
