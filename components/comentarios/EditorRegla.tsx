'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowLeft, CalendarClock, Plus, Sparkles, Trash2, X, Zap } from 'lucide-react';
import { api, mensajeError, Hoja, CLASE_INPUT, CLASE_BOTON_PRIMARIO, CLASE_BOTON_SECUNDARIO, ErrorCaja, AvisoFlotante, type DatosAviso, fechaRelativa } from '@/components/panel/comun';
import { BOTON_LIMA, segmento, SEGMENTO_CONTENEDOR } from '@/components/panel/disenio';
import {
  ACCIONES_VACIAS,
  LIMITES,
  NOMBRE_PLATAFORMA,
  PLATAFORMAS_REGLA,
  problemasParaZernio,
  type Alcance,
  type PlataformaRegla,
  type ReglaEntrada,
} from '@/lib/redes/comentarios-reglas';
import type { CuentaPublica, PipelineOpcion, ReglaConEstado } from '@/lib/redes/comentarios-datos';
import { BaldosaRed, ChipZernio, EditorChips, Interruptor, Seccion } from './piezas';
import { Miniatura, SelectorPublicaciones } from './SelectorPublicaciones';
import { VistaPrevia } from './VistaPrevia';

// Editor de una regla de "Comenta y recibe". En el teléfono ocupa la pantalla entera; en el
// escritorio, formulario a la izquierda y vista previa fija a la derecha. "Guardar" solo
// guarda en el panel; "Activar en Instagram/Facebook" es otro botón, con confirmación.

const VACIA: ReglaEntrada = {
  nombre: '',
  palabras_clave: [],
  coincidencia: 'contiene',
  plataformas: ['instagram', 'facebook'],
  alcance: 'todas',
  publicaciones: [],
  respuestas_publicas: [''],
  mensaje_privado: '',
  variantes_dm: [],
  boton: null,
  acciones: { ...ACCIONES_VACIAS },
  activa: false,
};

function desdeRegla(r: ReglaConEstado | null): ReglaEntrada {
  if (!r) return { ...VACIA, acciones: { ...ACCIONES_VACIAS } };
  return {
    nombre: r.nombre,
    palabras_clave: r.palabras_clave,
    coincidencia: r.coincidencia,
    plataformas: r.plataformas,
    alcance: r.alcance,
    publicaciones: r.publicaciones,
    respuestas_publicas: r.respuestas_publicas.length ? r.respuestas_publicas : [''],
    mensaje_privado: r.mensaje_privado ?? '',
    variantes_dm: r.variantes_dm,
    boton: r.boton,
    acciones: { ...ACCIONES_VACIAS, ...r.acciones },
    activa: r.activa,
  };
}

/** Lo que se manda a la API (sin respuestas vacías). */
function paraGuardar(b: ReglaEntrada): ReglaEntrada {
  return {
    ...b,
    respuestas_publicas: b.respuestas_publicas.map((x) => x.trim()).filter(Boolean),
    variantes_dm: b.variantes_dm.map((x) => x.trim()).filter(Boolean),
    boton: b.boton && (b.boton.texto.trim() || b.boton.url.trim()) ? { texto: b.boton.texto.trim(), url: b.boton.url.trim() } : null,
    publicaciones: b.alcance === 'todas' ? [] : b.publicaciones,
  };
}

const ROTULO = 'mb-1.5 block text-[12px] font-medium text-[#7C8176]';

export function EditorRegla({
  regla,
  cuentas,
  pipelines,
  onCerrar,
}: {
  regla: ReglaConEstado | null;
  cuentas: CuentaPublica[];
  pipelines: PipelineOpcion[];
  onCerrar: () => void;
}) {
  const router = useRouter();
  const inicial = useMemo(() => desdeRegla(regla), [regla]);
  const [b, setB] = useState<ReglaEntrada>(inicial);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<DatosAviso | null>(null);
  const [selector, setSelector] = useState<null | 'recientes' | 'programadas'>(null);
  const [ia, setIa] = useState<null | 'dm' | 'publica'>(null);
  const [confirmar, setConfirmar] = useState<null | 'activar' | 'borrar'>(null);
  const [activando, setActivando] = useState(false);

  const sinGuardar = JSON.stringify(paraGuardar(b)) !== JSON.stringify(paraGuardar(inicial)) || !regla;
  const problemas = problemasParaZernio(paraGuardar(b), cuentas.map((c) => ({ ...c, profileId: '' })));
  const usuarioLodge = cuentas.find((c) => c.platform === (b.plataformas[0] ?? 'instagram'))?.usuario ?? 'naturallodgecanonegro';
  const pipeline = pipelines.find((p) => p.id === b.acciones.pipeline_id) ?? null;
  const cambiar = <K extends keyof ReglaEntrada>(k: K, v: ReglaEntrada[K]) => setB((x) => ({ ...x, [k]: v }));
  const cambiarAccion = <K extends keyof ReglaEntrada['acciones']>(k: K, v: ReglaEntrada['acciones'][K]) => setB((x) => ({ ...x, acciones: { ...x.acciones, [k]: v } }));
  const n = (t: string) => ({ id: Date.now(), texto: t });

  const guardar = async () => {
    setGuardando(true);
    setError(null);
    try {
      const cuerpo = paraGuardar(b);
      if (regla) await api(`/api/comentarios/reglas/${regla.id}`, { method: 'PATCH', body: cuerpo });
      else {
        const r = await api<{ id: string }>('/api/comentarios/reglas', { method: 'POST', body: cuerpo });
        router.replace(`/comentarios?regla=${r.id}`, { scroll: false });
      }
      setAviso(n(regla ? 'Cambios guardados' : 'Regla guardada. Cuando esté lista, activala en Instagram/Facebook.'));
      router.refresh();
    } catch (e) {
      setError(mensajeError(e, 'No se pudo guardar la regla.'));
    } finally {
      setGuardando(false);
    }
  };

  const activar = async () => {
    if (!regla) return;
    setActivando(true);
    setError(null);
    try {
      await api(`/api/comentarios/reglas/${regla.id}/zernio`, { method: 'POST', body: { accion: 'activar' } });
      setAviso(n('Listo: la regla ya responde en Instagram/Facebook.'));
      router.refresh();
    } catch (e) {
      setError(mensajeError(e, 'No se pudo activar en Instagram/Facebook.'));
    } finally {
      setActivando(false);
      setConfirmar(null);
    }
  };

  const borrar = async () => {
    if (!regla) return;
    setActivando(true);
    try {
      await api(`/api/comentarios/reglas/${regla.id}`, { method: 'DELETE' });
      router.refresh();
      onCerrar();
    } catch (e) {
      setError(mensajeError(e, 'No se pudo borrar la regla.'));
      setConfirmar(null);
    } finally {
      setActivando(false);
    }
  };

  const alternarRed = (red: PlataformaRegla) => {
    const tiene = b.plataformas.includes(red);
    cambiar('plataformas', tiene ? b.plataformas.filter((p) => p !== red) : PLATAFORMAS_REGLA.filter((p) => p === red || b.plataformas.includes(p)));
  };

  const elegidas = b.publicaciones.filter((p) => b.plataformas.includes(p.platform) && (b.alcance === 'proximas' ? !!p.postId : !!p.platformPostId));
  const largoDm = (b.mensaje_privado ?? '').length;
  const topeDm = b.boton ? LIMITES.dmConBoton : LIMITES.dm;

  return (
    <div className="fixed inset-0 z-30 flex flex-col bg-[#EFF0E9] lg:static lg:z-auto lg:block lg:bg-transparent">
      {/* Teléfono: barra de arriba propia (la pantalla es entera). */}
      <header className="flex items-center gap-2 border-b border-[#E9ECE3] bg-white/95 px-2 pb-2 pt-[max(0.5rem,env(safe-area-inset-top))] backdrop-blur lg:hidden">
        <button type="button" onClick={onCerrar} aria-label="Volver a las reglas" className="grid h-11 w-11 place-items-center rounded-full text-[#151914] active:bg-[#F4F5EF]">
          <ArrowLeft className="h-5 w-5" />
        </button>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[15px] font-semibold tracking-[-0.02em] text-[#151914]">{regla ? b.nombre || 'Regla' : 'Nueva regla'}</p>
          <p className="text-[11.5px] text-[#6F7568]">Comenta y recibe</p>
        </div>
        <button type="button" onClick={guardar} disabled={guardando || !sinGuardar} className="inline-flex min-h-11 items-center rounded-[13px] bg-[#141813] px-4 text-[13px] font-medium text-white disabled:opacity-40">
          {guardando ? 'Guardando…' : 'Guardar'}
        </button>
      </header>

      {/* Escritorio: encabezado de la página. */}
      <div className="mb-6 hidden items-end justify-between gap-6 lg:flex">
        <div className="min-w-0">
          <button type="button" onClick={onCerrar} className="mb-3 inline-flex items-center gap-1.5 text-[13px] font-medium text-[#7C8176] hover:text-[#141613]">
            <ArrowLeft className="h-4 w-4" aria-hidden />
            Volver a las reglas
          </button>
          <h1 className="text-[40px] font-semibold leading-[1.02] tracking-[-0.04em] text-[#141613]">{regla ? b.nombre || 'Regla sin nombre' : 'Nueva regla.'}</h1>
          <p className="mt-2 text-[15px] text-[#7C8176]">Qué pasa cuando alguien comenta, cuál es el comentario y en qué publicaciones.</p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <button type="button" onClick={onCerrar} className={CLASE_BOTON_SECUNDARIO}>
            Cerrar
          </button>
          <button type="button" onClick={guardar} disabled={guardando || !sinGuardar} className={CLASE_BOTON_PRIMARIO}>
            {guardando ? 'Guardando…' : regla ? 'Guardar cambios' : 'Guardar regla'}
          </button>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-[calc(2rem+env(safe-area-inset-bottom))] pt-4 min-[381px]:px-[18px] lg:overflow-visible lg:p-0">
        <div className="mx-auto max-w-3xl lg:grid lg:max-w-none lg:grid-cols-[minmax(0,1fr)_380px] lg:items-start lg:gap-6">
          <div className="space-y-4 lg:space-y-5">
            {error ? <ErrorCaja mensaje={error} /> : null}

            {/* Estado en Instagram/Facebook */}
            <div className="rounded-[20px] bg-[#123C2D] p-[18px] text-white lg:rounded-[20px] lg:bg-[#123A2A] lg:p-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-white/60 lg:text-[11px]">En Instagram y Facebook</p>
                  <p className="mt-1 text-[16px] font-semibold tracking-[-0.02em]">
                    {!regla
                      ? 'Guardala primero'
                      : regla.estadoZernio === 'activa'
                        ? 'Respondiendo sola'
                        : regla.estadoZernio === 'cambios'
                          ? 'Hay cambios sin mandar'
                          : regla.estadoZernio === 'pausada'
                            ? 'Pausada'
                            : regla.estadoZernio === 'error'
                              ? 'La última vez falló'
                              : 'Todavía no responde'}
                  </p>
                  <p className="mt-1 text-[12.5px] leading-snug text-white/70">
                    Zernio manda el mensaje privado y la respuesta pública al instante. El CRM etiqueta, avisa y crea la tarea u oportunidad.
                    {regla?.sincronizada_at ? ` Última vez: ${fechaRelativa(regla.sincronizada_at)}.` : ''}
                  </p>
                  {regla?.sync_error ? <p className="mt-2 rounded-lg bg-white/10 px-2.5 py-1.5 text-[12px] text-[#FCD9C5]">{regla.sync_error}</p> : null}
                </div>
                {regla ? <ChipZernio estado={regla.estadoZernio} /> : null}
              </div>
              {regla && regla.estadoZernio !== 'activa' ? (
                <div className="mt-4">
                  {problemas.length ? (
                    <ul className="mb-3 space-y-1 text-[12.5px] text-white/80">
                      {problemas.map((p) => (
                        <li key={p} className="flex gap-1.5">
                          <span aria-hidden>·</span>
                          {p}
                        </li>
                      ))}
                    </ul>
                  ) : null}
                  {sinGuardar ? <p className="mb-3 text-[12.5px] text-white/80">Guardá los cambios antes de activarla.</p> : null}
                  <button type="button" disabled={!!problemas.length || sinGuardar || activando} onClick={() => setConfirmar('activar')} className={`${BOTON_LIMA} max-lg:min-h-11 max-lg:w-full`}>
                    <Zap className="h-4 w-4" aria-hidden />
                    {regla.estadoZernio === 'cambios' ? 'Actualizar en Instagram/Facebook' : 'Activar en Instagram/Facebook'}
                  </button>
                </div>
              ) : null}
            </div>

            <Seccion titulo="Nombre" bajada="Para reconocerla en la lista. No lo ve nadie de afuera.">
              <input value={b.nombre} onChange={(e) => cambiar('nombre', e.target.value)} placeholder="Ej.: Avistamiento, Precios, Tour en bote" maxLength={80} className={CLASE_INPUT} aria-label="Nombre de la regla" />
            </Seccion>

            <Seccion titulo="Cuando alguien comenta" bajada="La palabra que dispara la regla. Sin palabras, responde a cualquier comentario.">
              <div>
                <span className={ROTULO}>Palabras clave</span>
                <EditorChips valores={b.palabras_clave} onCambiar={(v) => cambiar('palabras_clave', v)} placeholder="Escribí una palabra y tocá Enter" etiqueta="Palabras clave" />
                {!b.palabras_clave.length ? <p className="mt-1.5 text-[11.5px] text-[#C2410C]">Sin palabras clave la regla responde a TODOS los comentarios.</p> : null}
              </div>
              <div>
                <span className={ROTULO}>Coincidencia</span>
                <div className={SEGMENTO_CONTENEDOR} role="group" aria-label="Coincidencia">
                  <button type="button" aria-pressed={b.coincidencia === 'contiene'} onClick={() => cambiar('coincidencia', 'contiene')} className={segmento(b.coincidencia === 'contiene')}>
                    Contiene la palabra
                  </button>
                  <button type="button" aria-pressed={b.coincidencia === 'exacta'} onClick={() => cambiar('coincidencia', 'exacta')} className={segmento(b.coincidencia === 'exacta')}>
                    Exacta
                  </button>
                </div>
                <p className="mt-1.5 text-[11.5px] leading-snug text-[#A3A79C]">
                  {b.coincidencia === 'contiene'
                    ? '«Avistamiento» también dispara con «AVISTAMIENTO 🦉» o «avistamientos». No importan mayúsculas ni tildes.'
                    : 'Solo si el comentario es exactamente la palabra (se ignoran signos y emojis al final).'}
                </p>
              </div>
            </Seccion>

            <Seccion titulo="En" bajada="Las redes donde aplica.">
              <div className="flex flex-wrap gap-2">
                {PLATAFORMAS_REGLA.map((red) => {
                  const cuenta = cuentas.find((c) => c.platform === red);
                  const activa = b.plataformas.includes(red);
                  return (
                    <button
                      key={red}
                      type="button"
                      aria-pressed={activa}
                      onClick={() => alternarRed(red)}
                      className={`flex min-h-12 flex-1 items-center gap-2.5 rounded-2xl px-3 text-left ring-1 ring-inset transition sm:flex-none sm:pr-5 ${activa ? 'bg-[#141613] text-white ring-[#141613]' : 'bg-white text-[#141613] ring-black/[0.08] hover:bg-[#F6F7F2]'}`}
                    >
                      <BaldosaRed red={red} />
                      <span className="min-w-0">
                        <span className="block text-[13.5px] font-semibold">{NOMBRE_PLATAFORMA[red]}</span>
                        <span className={`block truncate text-[11.5px] ${activa ? 'text-white/60' : 'text-[#A3A79C]'}`}>{cuenta ? `@${cuenta.usuario}` : 'No conectado'}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </Seccion>

            <Seccion titulo="A cuáles publicaciones" bajada="Todas, solo algunas o las que todavía no se publican.">
              <div className={`${SEGMENTO_CONTENEDOR} max-sm:flex max-sm:w-full`} role="group" aria-label="Alcance">
                {(
                  [
                    ['todas', 'Todas'],
                    ['especificas', 'Específicas'],
                    ['proximas', 'Solo las próximas'],
                  ] as [Alcance, string][]
                ).map(([id, t]) => (
                  <button key={id} type="button" aria-pressed={b.alcance === id} onClick={() => cambiar('alcance', id)} className={`${segmento(b.alcance === id)} max-sm:flex-1 max-sm:px-2`}>
                    {t}
                  </button>
                ))}
              </div>
              {b.alcance === 'todas' ? (
                <p className="text-[12.5px] leading-snug text-[#7C8176]">Responde en todas las publicaciones y reels, también en los que se publiquen después.</p>
              ) : (
                <div>
                  <p className="mb-3 text-[12.5px] leading-snug text-[#7C8176]">
                    {b.alcance === 'especificas'
                      ? 'Solo en las publicaciones que elijas (por ejemplo, la del sorteo o la del tour).'
                      : 'Se ata a publicaciones programadas en Zernio y se arma sola cuando se publican.'}
                  </p>
                  {elegidas.length ? (
                    <ul className="mb-3 grid grid-cols-3 gap-2 sm:grid-cols-4">
                      {elegidas.map((p) => (
                        <li key={`${p.platform}:${p.platformPostId ?? p.postId}`} className="relative overflow-hidden rounded-xl ring-1 ring-black/[0.06]">
                          <Miniatura src={p.imagen} className="aspect-square w-full" />
                          <span className="absolute left-1.5 top-1.5">
                            <BaldosaRed red={p.platform} tam={20} />
                          </span>
                          <button
                            type="button"
                            onClick={() => cambiar('publicaciones', b.publicaciones.filter((x) => x !== p))}
                            aria-label="Quitar publicación"
                            className="absolute right-1.5 top-1.5 grid h-7 w-7 place-items-center rounded-full bg-white/95 text-[#141613] shadow-sm"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                          <p className="line-clamp-2 bg-white px-2 py-1.5 text-[11px] leading-snug text-[#3D4238]">
                            {b.alcance === 'proximas' && p.fecha ? <CalendarClock className="mr-1 inline h-3 w-3 align-[-2px]" aria-hidden /> : null}
                            {p.preview || 'Sin texto'}
                          </p>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                  <button type="button" onClick={() => setSelector(b.alcance === 'proximas' ? 'programadas' : 'recientes')} disabled={!b.plataformas.length} className={CLASE_BOTON_SECUNDARIO}>
                    <Plus className="h-4 w-4" aria-hidden />
                    {elegidas.length ? 'Cambiar publicaciones' : 'Elegir publicaciones'}
                  </button>
                </div>
              )}
            </Seccion>

            <Seccion titulo="Qué pasa · respuesta pública" bajada="Queda debajo del comentario. Con varias variantes, se rotan para no repetir." accion={<BotonIa onClick={() => setIa('publica')} />}>
              {b.respuestas_publicas.map((r, i) => (
                <div key={i} className="flex items-start gap-2">
                  <textarea
                    value={r}
                    onChange={(e) => cambiar('respuestas_publicas', b.respuestas_publicas.map((x, j) => (j === i ? e.target.value : x)))}
                    rows={2}
                    maxLength={500}
                    placeholder={i === 0 ? 'Ej.: ¡Hola {{first_name}}! Te escribimos por mensaje privado 💚' : 'Otra forma de decirlo'}
                    aria-label={`Respuesta pública ${i + 1}`}
                    className={`${CLASE_INPUT} resize-none`}
                  />
                  {b.respuestas_publicas.length > 1 ? (
                    <button
                      type="button"
                      onClick={() => cambiar('respuestas_publicas', b.respuestas_publicas.filter((_, j) => j !== i))}
                      aria-label={`Quitar variante ${i + 1}`}
                      className="mt-1 grid h-10 w-10 shrink-0 place-items-center rounded-full text-[#7C8176] hover:bg-[#F6F7F2]"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  ) : null}
                </div>
              ))}
              {b.respuestas_publicas.length < LIMITES.respuestasPublicas ? (
                <button type="button" onClick={() => cambiar('respuestas_publicas', [...b.respuestas_publicas, ''])} className="inline-flex min-h-10 items-center gap-1.5 text-[13px] font-medium text-[#4A6B17]">
                  <Plus className="h-4 w-4" aria-hidden />
                  Agregar variante
                </button>
              ) : null}
            </Seccion>

            <Seccion titulo="Qué pasa · mensaje privado (DM)" bajada="Le llega por Instagram o Messenger. Instagram y Facebook lo exigen para responder un comentario." accion={<BotonIa onClick={() => setIa('dm')} />}>
              <div>
                <textarea
                  value={b.mensaje_privado ?? ''}
                  onChange={(e) => cambiar('mensaje_privado', e.target.value)}
                  rows={5}
                  maxLength={LIMITES.dm}
                  placeholder="Ej.: ¡Hola {{first_name}}! Gracias por comentar. Acá tenés toda la información del tour…"
                  aria-label="Mensaje privado"
                  className={`${CLASE_INPUT} resize-y`}
                />
                <div className="mt-1.5 flex items-center justify-between gap-2 text-[11.5px]">
                  <button type="button" onClick={() => cambiar('mensaje_privado', `${b.mensaje_privado ?? ''}{{first_name}}`)} className="inline-flex min-h-8 items-center rounded-full bg-[#F0F1EC] px-2.5 font-medium text-[#3D4238] hover:bg-[#E6E7E0]">
                    + nombre de la persona
                  </button>
                  <span className={largoDm > topeDm ? 'font-semibold text-[#C2410C]' : 'text-[#A3A79C]'}>
                    {largoDm}/{topeDm}
                  </span>
                </div>
              </div>
              <div className="rounded-2xl bg-[#F6F7F2] p-3.5">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-[13.5px] font-semibold text-[#141613]">Botón con enlace</p>
                    <p className="text-[12px] text-[#7C8176]">Opcional: reservar, ver el tour, el formulario…</p>
                  </div>
                  <Interruptor activo={!!b.boton} onCambiar={(v) => cambiar('boton', v ? { texto: '', url: '' } : null)} etiqueta="Botón con enlace" />
                </div>
                {b.boton ? (
                  <div className="mt-3 grid gap-2 sm:grid-cols-[1fr_1.6fr]">
                    <input value={b.boton.texto} onChange={(e) => cambiar('boton', { ...b.boton!, texto: e.target.value })} maxLength={LIMITES.tituloBoton} placeholder="Texto (máx. 20)" aria-label="Texto del botón" className={CLASE_INPUT} />
                    <input value={b.boton.url} onChange={(e) => cambiar('boton', { ...b.boton!, url: e.target.value })} placeholder="https://…" inputMode="url" aria-label="Enlace del botón" className={CLASE_INPUT} />
                  </div>
                ) : null}
              </div>
              <div className="rounded-2xl bg-[#F6F7F2] p-3.5">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-[13.5px] font-semibold text-[#141613]">Personalizar el DM con IA</p>
                    <p className="text-[12px] text-[#7C8176]">La IA escribe otras versiones del mensaje y Zernio las rota: cada persona recibe uno distinto.</p>
                  </div>
                  <Interruptor activo={b.acciones.ia_personaliza} onCambiar={(v) => cambiarAccion('ia_personaliza', v)} etiqueta="Personalizar el DM con IA" />
                </div>
                {b.acciones.ia_personaliza ? (
                  <div className="mt-3 space-y-2">
                    {b.variantes_dm.map((v, i) => (
                      <div key={i} className="flex items-start gap-2">
                        <textarea
                          value={v}
                          onChange={(e) => cambiar('variantes_dm', b.variantes_dm.map((x, j) => (j === i ? e.target.value : x)))}
                          rows={3}
                          maxLength={LIMITES.dm}
                          aria-label={`Variación del DM ${i + 1}`}
                          className={`${CLASE_INPUT} resize-y`}
                        />
                        <button type="button" onClick={() => cambiar('variantes_dm', b.variantes_dm.filter((_, j) => j !== i))} aria-label={`Quitar variación ${i + 1}`} className="mt-1 grid h-10 w-10 shrink-0 place-items-center rounded-full text-[#7C8176] hover:bg-white">
                          <X className="h-4 w-4" />
                        </button>
                      </div>
                    ))}
                    <button type="button" onClick={() => setIa('dm')} disabled={!b.mensaje_privado?.trim()} className="inline-flex min-h-10 items-center gap-1.5 text-[13px] font-medium text-[#4A6B17] disabled:opacity-40">
                      <Sparkles className="h-4 w-4" aria-hidden />
                      {b.variantes_dm.length ? 'Generar otras' : 'Generar variaciones con IA'}
                    </button>
                  </div>
                ) : null}
              </div>
            </Seccion>

            <Seccion titulo="Qué pasa · en el CRM" bajada="Lo que hace el panel con quien comentó (queda como contacto con el comentario en su historial).">
              <div>
                <span className={ROTULO}>Agregar etiquetas</span>
                <EditorChips valores={b.acciones.etiquetas} onCambiar={(v) => cambiarAccion('etiquetas', v)} placeholder="Ej.: bigday_insta, interesado_tour" etiqueta="Etiquetas" />
              </div>
              <FilaInterruptor titulo="Avisar al equipo" texto="Aviso en la campana del panel con el comentario." activo={b.acciones.avisar_equipo} onCambiar={(v) => cambiarAccion('avisar_equipo', v)} />
              <FilaInterruptor titulo="Crear una tarea" texto="Para dar seguimiento; vence en 24 horas." activo={b.acciones.crear_tarea} onCambiar={(v) => cambiarAccion('crear_tarea', v)} />
              {b.acciones.crear_tarea ? (
                <input value={b.acciones.tarea_titulo ?? ''} onChange={(e) => cambiarAccion('tarea_titulo', e.target.value)} maxLength={120} placeholder="Título de la tarea (opcional)" aria-label="Título de la tarea" className={CLASE_INPUT} />
              ) : null}
              <div>
                <span className={ROTULO}>Oportunidad en el pipeline</span>
                <div className="grid gap-2 sm:grid-cols-2">
                  <select
                    value={b.acciones.pipeline_id ?? ''}
                    onChange={(e) => setB((x) => ({ ...x, acciones: { ...x.acciones, pipeline_id: e.target.value || null, etapa_id: null } }))}
                    aria-label="Pipeline"
                    className={CLASE_INPUT}
                  >
                    <option value="">No tocar el pipeline</option>
                    {pipelines.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.nombre}
                      </option>
                    ))}
                  </select>
                  {pipeline ? (
                    <select value={b.acciones.etapa_id ?? ''} onChange={(e) => cambiarAccion('etapa_id', e.target.value || null)} aria-label="Etapa" className={CLASE_INPUT}>
                      <option value="">Elegí la etapa…</option>
                      {pipeline.etapas.map((e) => (
                        <option key={e.id} value={e.id}>
                          {e.nombre}
                        </option>
                      ))}
                    </select>
                  ) : null}
                </div>
                {pipeline ? <p className="mt-1.5 text-[11.5px] leading-snug text-[#A3A79C]">Crea la oportunidad en esa etapa o, si ya tiene una abierta, la mueve ahí (nunca hacia atrás).</p> : null}
              </div>
            </Seccion>

            {regla ? (
              <div className="flex justify-center pb-2 pt-1 lg:justify-start">
                <button type="button" onClick={() => setConfirmar('borrar')} className="inline-flex min-h-11 items-center gap-1.5 rounded-full px-4 text-[13px] font-medium text-[#C2410C] hover:bg-[#FDF3EE]">
                  <Trash2 className="h-4 w-4" aria-hidden />
                  Borrar regla
                </button>
              </div>
            ) : null}
          </div>

          <div className="mt-4 lg:sticky lg:top-24 lg:mt-0">
            <VistaPrevia regla={b} usuarioLodge={usuarioLodge} />
          </div>
        </div>
      </div>

      {selector ? (
        <SelectorPublicaciones
          key={selector}
          abierta
          onCerrar={() => setSelector(null)}
          tipo={selector}
          plataformas={b.plataformas}
          elegidas={elegidas}
          onElegir={(p) => cambiar('publicaciones', p)}
        />
      ) : null}

      <HojaIa
        tipo={ia}
        base={ia === 'dm' ? (b.mensaje_privado ?? '') : (b.respuestas_publicas.find((x) => x.trim()) ?? '')}
        palabras={b.palabras_clave}
        onCerrar={() => setIa(null)}
        onUsar={(lista) => {
          if (ia === 'dm') {
            setB((x) => ({ ...x, variantes_dm: [...x.variantes_dm.filter((v) => v.trim()), ...lista].slice(0, LIMITES.variantesDm), acciones: { ...x.acciones, ia_personaliza: true } }));
          } else {
            setB((x) => ({ ...x, respuestas_publicas: [...x.respuestas_publicas.filter((v) => v.trim()), ...lista].slice(0, LIMITES.respuestasPublicas) }));
          }
        }}
      />

      <Hoja
        abierta={confirmar === 'activar'}
        onCerrar={() => setConfirmar(null)}
        titulo={regla?.estadoZernio === 'cambios' ? '¿Actualizar en Instagram/Facebook?' : '¿Activar en Instagram/Facebook?'}
        descripcion="Confirmar la activación de la regla en Zernio"
        pie={
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setConfirmar(null)} className={CLASE_BOTON_SECUNDARIO}>
              Cancelar
            </button>
            <button type="button" onClick={activar} disabled={activando} className={CLASE_BOTON_PRIMARIO}>
              {activando ? 'Activando…' : 'Sí, activar'}
            </button>
          </div>
        }
      >
        <p className="text-[14px] leading-relaxed text-[#3D4238]">
          Desde ahora, quien comente {b.palabras_clave.length ? <strong>«{b.palabras_clave.join('», «')}»</strong> : <strong>cualquier cosa</strong>} en{' '}
          {b.alcance === 'todas' ? 'cualquier publicación' : `${elegidas.length} publicaci${elegidas.length === 1 ? 'ón' : 'ones'}`} de {b.plataformas.map((p) => NOMBRE_PLATAFORMA[p]).join(' y ')} va a recibir
          el mensaje privado{b.respuestas_publicas.some((x) => x.trim()) ? ' y la respuesta pública' : ''} automáticamente.
        </p>
        <p className="mt-3 text-[12.5px] text-[#7C8176]">Solo responde comentarios nuevos (desde que la activás). La podés pausar cuando quieras con el interruptor.</p>
      </Hoja>

      <Hoja
        abierta={confirmar === 'borrar'}
        onCerrar={() => setConfirmar(null)}
        titulo="¿Borrar la regla?"
        descripcion="Confirmar que se borra la regla"
        pie={
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setConfirmar(null)} className={CLASE_BOTON_SECUNDARIO}>
              Cancelar
            </button>
            <button type="button" onClick={borrar} disabled={activando} className="inline-flex h-10 items-center justify-center rounded-full bg-[#C2410C] px-4 text-sm font-medium text-white disabled:opacity-50 max-lg:min-h-11">
              {activando ? 'Borrando…' : 'Sí, borrar'}
            </button>
          </div>
        }
      >
        <p className="text-[14px] leading-relaxed text-[#3D4238]">
          {regla?.zernio_ids.length ? 'También se quita de Instagram y Facebook: deja de mandar mensajes. ' : ''}Los comentarios que ya llegaron se quedan en el historial de cada contacto.
        </p>
      </Hoja>

      <AvisoFlotante aviso={aviso} onCerrar={() => setAviso(null)} />
    </div>
  );
}

function BotonIa({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-[#EEF8D6] px-3 text-[12.5px] font-semibold text-[#4A6B17] transition hover:brightness-95">
      <Sparkles className="h-3.5 w-3.5" aria-hidden />
      <span className="max-sm:hidden">Variaciones con IA</span>
      <span className="sm:hidden">IA</span>
    </button>
  );
}

function FilaInterruptor({ titulo, texto, activo, onCambiar }: { titulo: string; texto: string; activo: boolean; onCambiar: (v: boolean) => void }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <div className="min-w-0">
        <p className="text-[13.5px] font-semibold text-[#141613]">{titulo}</p>
        <p className="text-[12px] text-[#7C8176]">{texto}</p>
      </div>
      <Interruptor activo={activo} onCambiar={onCambiar} etiqueta={titulo} />
    </div>
  );
}

/** Hoja de variaciones con IA: propone, el equipo elige cuáles usar. */
function HojaIa({ tipo, base, palabras, onCerrar, onUsar }: { tipo: null | 'dm' | 'publica'; base: string; palabras: string[]; onCerrar: () => void; onUsar: (l: string[]) => void }) {
  const [lista, setLista] = useState<string[] | null>(null);
  const [marcadas, setMarcadas] = useState<Set<number>>(new Set());
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const generar = async () => {
    setCargando(true);
    setError(null);
    try {
      const r = await api<{ variaciones: string[] }>('/api/comentarios/ia', { method: 'POST', body: { tipo, base, palabras, cantidad: tipo === 'dm' ? 3 : 4 } });
      setLista(r.variaciones);
      setMarcadas(new Set(r.variaciones.map((_, i) => i)));
    } catch (e) {
      setError(mensajeError(e, 'La IA no pudo proponer variaciones.'));
    } finally {
      setCargando(false);
    }
  };

  const cerrar = () => {
    setLista(null);
    setError(null);
    onCerrar();
  };

  return (
    <Hoja
      abierta={!!tipo}
      onCerrar={cerrar}
      titulo="Variaciones con IA"
      descripcion={tipo === 'dm' ? 'Otras formas de decir el mensaje privado. Zernio las rota.' : 'Otras formas de decir la respuesta pública. Se rotan.'}
      mostrarDescripcion
      ancho="sm:max-w-xl"
      pie={
        <div className="flex justify-end gap-2">
          <button type="button" onClick={cerrar} className={CLASE_BOTON_SECUNDARIO}>
            Cancelar
          </button>
          {lista ? (
            <button
              type="button"
              disabled={!marcadas.size}
              onClick={() => {
                onUsar(lista.filter((_, i) => marcadas.has(i)));
                cerrar();
              }}
              className={CLASE_BOTON_PRIMARIO}
            >
              Usar {marcadas.size}
            </button>
          ) : (
            <button type="button" onClick={generar} disabled={cargando || !base.trim()} className={CLASE_BOTON_PRIMARIO}>
              <Sparkles className="h-4 w-4" aria-hidden />
              {cargando ? 'Escribiendo…' : 'Generar'}
            </button>
          )}
        </div>
      }
    >
      <p className="mb-1 text-[12px] font-medium text-[#7C8176]">Original</p>
      <p className="mb-4 whitespace-pre-wrap rounded-xl bg-[#F6F7F2] px-3 py-2.5 text-[13px] text-[#3D4238]">{base.trim() || (tipo === 'dm' ? 'Escribí primero el mensaje privado.' : 'Escribí primero una respuesta pública.')}</p>
      {error ? <ErrorCaja mensaje={error} onReintentar={generar} /> : null}
      {lista ? (
        <ul className="space-y-2">
          {lista.map((v, i) => (
            <li key={i}>
              <label className={`flex cursor-pointer items-start gap-3 rounded-xl p-3 ring-1 ring-inset ${marcadas.has(i) ? 'bg-[#EEF8D6]/60 ring-[#4A6B17]/30' : 'ring-black/[0.06]'}`}>
                <input
                  type="checkbox"
                  checked={marcadas.has(i)}
                  onChange={() =>
                    setMarcadas((m) => {
                      const n = new Set(m);
                      if (n.has(i)) n.delete(i);
                      else n.add(i);
                      return n;
                    })
                  }
                  className="mt-0.5 h-4 w-4 accent-[#141613]"
                />
                <span className="whitespace-pre-wrap text-[13px] leading-snug text-[#141613]">{v}</span>
              </label>
            </li>
          ))}
        </ul>
      ) : null}
    </Hoja>
  );
}
