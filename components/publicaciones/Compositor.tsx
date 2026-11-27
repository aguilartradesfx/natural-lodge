'use client';

import { useMemo, useRef, useState, type DragEvent } from 'react';
import Link from 'next/link';
import { ArrowLeft, ArrowRight, CircleAlert, Clock, ImagePlus, Info, Loader2, Play, Send, Sparkles, Undo2, X } from 'lucide-react';
import { api, Hoja, mensajeError, CLASE_INPUT } from '@/components/panel/comun';
import { BOTON_CLARO, BOTON_LIMA, BOTON_OSCURO, SEGMENTO_CONTENEDOR, segmento } from '@/components/panel/disenio';
import { infoRed } from '@/components/redes/comun';
import { crAUtc, fechaValida, hoyCr, horaValida, problemaProgramacion, sumarDias, utcACr } from '@/lib/redes/horario';
import {
  contarCaracteres,
  contarHashtags,
  LIMITE_TEXTO,
  MAX_HASHTAGS_INSTAGRAM,
  NOMBRE_RED,
  problemaArchivo,
  tipoMedioDeMime,
  validarPublicacion,
  type DatosPublicacion,
  type RedPublicable,
  type TipoInstagram,
} from '@/lib/redes/payload';
import type { CuentaRed, FilaPublicacion } from '@/lib/redes/tipos';
import { urlMedio, type EstadoCompositor, type MedioLocal } from './comun';
import { VistaFacebook, VistaInstagram } from './Vistas';

// Compositor de publicaciones: dónde publicar, fotos y videos (subidos directo al bucket
// redes-medios con una URL firmada), el texto con su contador por red, "Escribir con IA",
// las opciones de cada red, la fecha en hora de Costa Rica y la vista previa en Instagram y
// Facebook. Acciones: Guardar borrador, Programar y Publicar ahora (con confirmación).

const REDES_COMPOSITOR: RedPublicable[] = ['instagram', 'facebook', 'googlebusiness'];

let contador = 0;
const nuevaClave = () => `m${Date.now().toString(36)}${(contador++).toString(36)}`;

export function estadoInicial(cuentas: CuentaRed[], base?: Partial<FilaPublicacion> & { duplicar?: boolean }, fechaSugerida?: string): EstadoCompositor {
  const activas = cuentas.filter((c) => (c.plataforma === 'instagram' || c.plataforma === 'facebook') && c.activa && !c.necesitaReconexion);
  const cuentasBase = base?.cuentas?.length
    ? base.cuentas.map((c) => ({ plataforma: c.platform as RedPublicable, cuentaId: c.accountId }))
    : base?.plataformas?.length
      ? activas.filter((c) => base.plataformas!.includes(c.plataforma)).map((c) => ({ plataforma: c.plataforma as RedPublicable, cuentaId: c.id }))
      : activas.map((c) => ({ plataforma: c.plataforma as RedPublicable, cuentaId: c.id }));
  const cuando = !base?.duplicar && base?.programada_para ? utcACr(base.programada_para) : null;
  return {
    id: base?.duplicar ? null : (base?.id ?? null),
    estadoOriginal: base?.duplicar ? null : (base?.estado ?? null),
    contenido: base?.contenido ?? '',
    cuentas: cuentasBase,
    medios: (base?.medios ?? []).map((m) => ({ ...m, clave: nuevaClave() })),
    tipoInstagram: base?.opciones?.instagram?.tipo ?? 'feed',
    colaboradores: (base?.opciones?.instagram?.colaboradores ?? []).join(', '),
    compartirEnFeed: base?.opciones?.instagram?.compartirEnFeed !== false,
    primerComentario: base?.opciones?.facebook?.primerComentario ?? '',
    fecha: cuando?.fecha ?? fechaSugerida ?? '',
    hora: cuando?.hora ?? '09:00',
  };
}

function datosDe(e: EstadoCompositor): DatosPublicacion {
  return {
    contenido: e.contenido,
    cuentas: e.cuentas,
    medios: e.medios.filter((m) => m.progreso === undefined && !m.error),
    opciones: {
      instagram: { tipo: e.tipoInstagram, colaboradores: e.colaboradores.split(',').map((x) => x.trim()).filter(Boolean), compartirEnFeed: e.compartirEnFeed },
      facebook: { primerComentario: e.primerComentario },
    },
  };
}

function cuerpo(e: EstadoCompositor, accion: 'borrador' | 'programar' | 'publicar', programadaPara: string | null) {
  const d = datosDe(e);
  return {
    accion,
    id: e.id,
    contenido: d.contenido,
    cuentas: d.cuentas,
    // Sin la vista local ni el progreso: solo lo que se guarda.
    medios: d.medios.map(({ url, tipo, nombre, ruta, alt, tamano }) => ({ url, tipo, nombre, ruta, alt, tamano })),
    opciones: d.opciones,
    programadaPara,
  };
}

/** Sube un archivo al bucket con la URL firmada (XHR para mostrar el progreso). */
function subirArchivo(archivo: File, ruta: string, token: string, onProgreso: (p: number) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const llave = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '';
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', `${base}/storage/v1/object/upload/sign/redes-medios/${ruta}?token=${encodeURIComponent(token)}`);
    xhr.setRequestHeader('apikey', llave);
    xhr.setRequestHeader('Authorization', `Bearer ${llave}`);
    xhr.setRequestHeader('x-upsert', 'false');
    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable) onProgreso(Math.round((ev.loaded / ev.total) * 100));
    };
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error(`La subida falló (${xhr.status}).`)));
    xhr.onerror = () => reject(new Error('Se cortó la conexión mientras se subía el archivo.'));
    const fd = new FormData();
    fd.append('cacheControl', '3600');
    fd.append('', archivo);
    xhr.send(fd);
  });
}

export default function Compositor({
  abierta,
  inicial,
  cuentas,
  onCerrar,
  onListo,
}: {
  abierta: boolean;
  inicial: EstadoCompositor;
  cuentas: CuentaRed[];
  onCerrar: () => void;
  onListo: (mensaje: string) => void;
}) {
  const [e, setE] = useState<EstadoCompositor>(inicial);
  const [enviando, setEnviando] = useState<null | 'borrador' | 'programar' | 'publicar'>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmarPublicar, setConfirmarPublicar] = useState(false);
  const [vista, setVista] = useState<'instagram' | 'facebook'>('instagram');
  const [ia, setIa] = useState({ abierta: false, idea: '', idioma: 'es' as 'es' | 'en' | 'ambos', cargando: false, previo: null as string | null, error: null as string | null });
  const [arrastrandoMedio, setArrastrandoMedio] = useState<string | null>(null);
  const archivoRef = useRef<HTMLInputElement>(null);
  const textoRef = useRef<HTMLTextAreaElement>(null);

  // El padre lo monta de nuevo (key) en cada apertura: nueva, editar o duplicar.
  const redesElegidas = useMemo(() => REDES_COMPOSITOR.filter((r) => e.cuentas.some((c) => c.plataforma === r)), [e.cuentas]);
  const vistaActiva: 'instagram' | 'facebook' = redesElegidas.includes(vista) ? vista : redesElegidas.includes('instagram') ? 'instagram' : redesElegidas.includes('facebook') ? 'facebook' : vista;

  const problemas = useMemo(() => validarPublicacion(datosDe(e)), [e]);
  const errores = problemas.filter((p) => p.nivel === 'error');
  const avisos = problemas.filter((p) => p.nivel === 'aviso');
  const subiendo = e.medios.some((m) => m.progreso !== undefined);
  const editandoProgramada = e.estadoOriginal === 'programada' && !!e.id;
  const cuentaDe = (r: RedPublicable) => cuentas.find((c) => c.plataforma === r && c.activa) ?? null;
  const cuentaElegida = (r: RedPublicable) => cuentas.find((c) => e.cuentas.some((x) => x.cuentaId === c.id && x.plataforma === r)) ?? cuentaDe(r);

  const programadaPara = useMemo(() => {
    if (!fechaValida(e.fecha) || !horaValida(e.hora)) return null;
    try {
      return crAUtc(e.fecha, e.hora);
    } catch {
      return null;
    }
  }, [e.fecha, e.hora]);
  const problemaFecha = programadaPara ? problemaProgramacion(programadaPara) : e.fecha ? 'Revisá la fecha y la hora.' : null;

  function cambiar(p: Partial<EstadoCompositor>) {
    setE((x) => ({ ...x, ...p }));
    setConfirmarPublicar(false);
  }

  function alternarCuenta(c: CuentaRed) {
    const r = c.plataforma as RedPublicable;
    const elegida = e.cuentas.some((x) => x.cuentaId === c.id);
    cambiar({ cuentas: elegida ? e.cuentas.filter((x) => x.cuentaId !== c.id) : [...e.cuentas.filter((x) => x.plataforma !== r), { plataforma: r, cuentaId: c.id }] });
  }

  async function agregarArchivos(lista: FileList | File[]) {
    const archivos = Array.from(lista);
    for (const archivo of archivos) {
      const clave = nuevaClave();
      const problema = problemaArchivo({ tipo: archivo.type, tamano: archivo.size, nombre: archivo.name });
      const tipo = tipoMedioDeMime(archivo.type) ?? 'image';
      const vistaLocal = URL.createObjectURL(archivo);
      setE((x) => ({ ...x, medios: [...x.medios, { clave, url: '', tipo, nombre: archivo.name, tamano: archivo.size, vista: vistaLocal, progreso: problema ? undefined : 0, error: problema ?? undefined, nuevo: true }] }));
      if (problema) continue;
      try {
        const r = await api<{ ruta: string; token: string; url: string }>('/api/publicaciones/medios', { method: 'POST', body: { nombre: archivo.name, tipo: archivo.type, tamano: archivo.size } });
        setE((x) => ({ ...x, medios: x.medios.map((m) => (m.clave === clave ? { ...m, url: r.url, ruta: r.ruta } : m)) }));
        await subirArchivo(archivo, r.ruta, r.token, (p) => setE((x) => ({ ...x, medios: x.medios.map((m) => (m.clave === clave ? { ...m, progreso: Math.min(p, 99) } : m)) })));
        setE((x) => ({ ...x, medios: x.medios.map((m) => (m.clave === clave ? { ...m, progreso: undefined } : m)) }));
      } catch (err) {
        setE((x) => ({ ...x, medios: x.medios.map((m) => (m.clave === clave ? { ...m, progreso: undefined, error: mensajeError(err, 'No se pudo subir.') } : m)) }));
      }
    }
  }

  function quitarMedio(m: MedioLocal) {
    cambiar({ medios: e.medios.filter((x) => x.clave !== m.clave) });
    // Lo subido en esta sesión se borra del bucket (el servidor no borra lo que use una publicación guardada).
    if (m.nuevo && m.ruta) void api('/api/publicaciones/medios', { method: 'DELETE', body: { ruta: m.ruta } }).catch(() => undefined);
  }

  function moverMedio(clave: string, hacia: number) {
    const i = e.medios.findIndex((m) => m.clave === clave);
    const j = i + hacia;
    if (i < 0 || j < 0 || j >= e.medios.length) return;
    const lista = [...e.medios];
    [lista[i], lista[j]] = [lista[j], lista[i]];
    cambiar({ medios: lista });
  }

  function soltarMedioSobre(destino: string) {
    if (!arrastrandoMedio || arrastrandoMedio === destino) return;
    const lista = [...e.medios];
    const desde = lista.findIndex((m) => m.clave === arrastrandoMedio);
    const hasta = lista.findIndex((m) => m.clave === destino);
    const [item] = lista.splice(desde, 1);
    lista.splice(hasta, 0, item);
    cambiar({ medios: lista });
    setArrastrandoMedio(null);
  }

  function cerrar() {
    // Descartar: se borran del bucket los archivos subidos en esta sesión.
    for (const m of e.medios) if (m.nuevo && m.ruta) void api('/api/publicaciones/medios', { method: 'DELETE', body: { ruta: m.ruta } }).catch(() => undefined);
    onCerrar();
  }

  async function enviar(accion: 'borrador' | 'programar' | 'publicar') {
    setError(null);
    if (accion === 'programar' && !programadaPara) return setError('Elegí el día y la hora de publicación.');
    if (accion === 'programar' && problemaFecha) return setError(problemaFecha);
    if (accion === 'publicar' && !confirmarPublicar) return setConfirmarPublicar(true);
    setEnviando(accion);
    try {
      await api('/api/publicaciones', { method: 'POST', body: cuerpo(e, accion, accion === 'publicar' ? null : programadaPara) });
      onListo(
        accion === 'borrador'
          ? 'Borrador guardado.'
          : accion === 'programar'
            ? editandoProgramada
              ? 'Cambios guardados en la publicación programada.'
              : 'Publicación programada.'
            : 'Publicación enviada. En unos segundos aparece el resultado de cada red.',
      );
    } catch (err) {
      setError(mensajeError(err, 'No se pudo guardar.'));
      setConfirmarPublicar(false);
    } finally {
      setEnviando(null);
    }
  }

  async function pedirIa(accion: 'redactar' | 'mejorar' | 'acortar' | 'traducir') {
    const texto = accion === 'redactar' ? ia.idea : e.contenido;
    setIa((x) => ({ ...x, cargando: true, error: null }));
    try {
      const r = await api<{ texto: string }>('/api/publicaciones/ia', {
        method: 'POST',
        body: {
          accion,
          idioma: ia.idioma,
          texto,
          redes: redesElegidas,
          tipoInstagram: e.tipoInstagram,
          medios: { fotos: e.medios.filter((m) => m.tipo === 'image').length, videos: e.medios.filter((m) => m.tipo === 'video').length },
        },
      });
      setIa((x) => ({ ...x, cargando: false, previo: e.contenido }));
      cambiar({ contenido: r.texto });
    } catch (err) {
      setIa((x) => ({ ...x, cargando: false, error: mensajeError(err, 'La IA no respondió.') }));
    }
  }

  const largo = contarCaracteres(e.contenido);
  const hashtags = contarHashtags(e.contenido);
  const titulo = e.id ? (editandoProgramada ? 'Editar publicación programada' : 'Editar publicación') : 'Nueva publicación';
  const bloqueado = !!enviando || subiendo;
  const nombresRedes = redesElegidas.map((r) => NOMBRE_RED[r]).join(' y ');

  const pie = (
    <div className="space-y-2.5">
      {error ? (
        <p role="alert" className="flex items-start gap-2 rounded-xl bg-[#FCEAE2] px-3 py-2 text-[12.5px] text-[#B03A0B]">
          <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          {error}
        </p>
      ) : null}
      {confirmarPublicar ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#FDF1DC] px-3 py-2.5 text-[13px] text-[#8A5300]">
          <span>Se publica ya en {nombresRedes || 'las redes elegidas'}. ¿Seguro?</span>
          <span className="flex gap-2">
            <button type="button" onClick={() => setConfirmarPublicar(false)} className={BOTON_CLARO}>
              Volver
            </button>
            <button type="button" onClick={() => enviar('publicar')} disabled={bloqueado || errores.length > 0} className={BOTON_LIMA}>
              {enviando === 'publicar' ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Send className="h-4 w-4" aria-hidden />}
              Sí, publicar ahora
            </button>
          </span>
        </div>
      ) : null}
      <div className="flex flex-wrap items-center justify-end gap-2">
        {subiendo ? <span className="mr-auto inline-flex items-center gap-1.5 text-[12px] text-[#7C8176]"><Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />Subiendo archivos…</span> : null}
        {!editandoProgramada ? (
          <button type="button" onClick={() => enviar('borrador')} disabled={bloqueado} className={`${BOTON_CLARO} max-sm:flex-1`}>
            {enviando === 'borrador' ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
            Guardar borrador
          </button>
        ) : null}
        {!confirmarPublicar ? (
          <button type="button" onClick={() => enviar('publicar')} disabled={bloqueado || errores.length > 0} className={`${BOTON_CLARO} max-sm:flex-1`}>
            <Send className="h-4 w-4" aria-hidden />
            Publicar ahora
          </button>
        ) : null}
        <button type="button" onClick={() => enviar('programar')} disabled={bloqueado || errores.length > 0} className={`${BOTON_OSCURO} max-sm:w-full`}>
          {enviando === 'programar' ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Clock className="h-4 w-4" aria-hidden />}
          {editandoProgramada ? 'Guardar cambios' : 'Programar'}
        </button>
      </div>
    </div>
  );

  return (
    <Hoja abierta={abierta} onCerrar={cerrar} titulo={titulo} descripcion="Escribí la publicación, elegí las redes y cuándo sale." ancho="sm:max-w-[1120px]" pie={pie}>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)] lg:gap-8">
        <div className="min-w-0 space-y-5">
          {/* Dónde */}
          <fieldset>
            <legend className="mb-2 text-[12px] font-medium text-[#7C8176]">Dónde publicar</legend>
            <div className="flex flex-wrap gap-2">
              {REDES_COMPOSITOR.map((r) => {
                const lista = cuentas.filter((c) => c.plataforma === r);
                const info = infoRed(r);
                if (!lista.length) {
                  return (
                    <Link
                      key={r}
                      href="/conexiones"
                      className="inline-flex min-h-11 items-center gap-2 rounded-2xl border border-dashed border-[#D9DCD2] px-3 text-[12.5px] text-[#7C8176] hover:border-[#141613]/30 hover:text-[#141613]"
                      title={`${NOMBRE_RED[r]} no está conectado`}
                    >
                      <span className="grid h-7 w-7 place-items-center rounded-full bg-[#F1F2EC]" style={{ color: info.color }}>
                        <info.Icono className="h-3.5 w-3.5" />
                      </span>
                      {r === 'googlebusiness' ? 'Conectá Google Business Profile' : `Conectá ${NOMBRE_RED[r]}`}
                    </Link>
                  );
                }
                return lista.map((c) => {
                  const elegida = e.cuentas.some((x) => x.cuentaId === c.id);
                  const usable = c.activa && !c.necesitaReconexion;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      aria-pressed={elegida}
                      disabled={!usable}
                      onClick={() => alternarCuenta(c)}
                      className={`inline-flex min-h-11 items-center gap-2 rounded-2xl px-3 pr-3.5 text-[12.5px] font-medium transition disabled:opacity-50 ${
                        elegida ? 'bg-[#141613] text-white' : 'bg-white text-[#3D4238] ring-1 ring-inset ring-black/[0.08] hover:bg-[#F6F7F2]'
                      }`}
                    >
                      <span className="grid h-7 w-7 place-items-center rounded-full text-white" style={{ background: info.color }}>
                        <info.Icono className="h-3.5 w-3.5" />
                      </span>
                      <span className="text-left leading-tight">
                        <span className="block">{NOMBRE_RED[r]}</span>
                        <span className={`block max-w-[150px] truncate text-[11px] font-normal ${elegida ? 'text-white/70' : 'text-[#A3A79C]'}`}>
                          {usable ? (c.usuario && r === 'instagram' ? `@${c.usuario}` : c.nombre ?? c.usuario) : 'Hay que reconectarla'}
                        </span>
                      </span>
                    </button>
                  );
                });
              })}
            </div>
          </fieldset>

          {/* Fotos y videos */}
          <div>
            <div className="mb-2 flex items-center justify-between gap-2">
              <span className="text-[12px] font-medium text-[#7C8176]">Fotos y videos {e.medios.length ? `(${e.medios.length})` : ''}</span>
              {e.medios.length > 1 ? <span className="text-[11.5px] text-[#A3A79C]">Arrastrá para ordenar · la primera es la portada</span> : null}
            </div>
            <div
              className="flex flex-wrap gap-2"
              onDragOver={(ev) => {
                if (ev.dataTransfer.types.includes('Files')) ev.preventDefault();
              }}
              onDrop={(ev: DragEvent) => {
                if (ev.dataTransfer.files?.length) {
                  ev.preventDefault();
                  void agregarArchivos(ev.dataTransfer.files);
                }
              }}
            >
              {e.medios.map((m, i) => (
                <div
                  key={m.clave}
                  draggable={m.progreso === undefined}
                  onDragStart={() => setArrastrandoMedio(m.clave)}
                  onDragEnd={() => setArrastrandoMedio(null)}
                  onDragOver={(ev) => {
                    if (arrastrandoMedio) ev.preventDefault();
                  }}
                  onDrop={(ev) => {
                    if (arrastrandoMedio) {
                      ev.preventDefault();
                      ev.stopPropagation();
                      soltarMedioSobre(m.clave);
                    }
                  }}
                  className={`group relative h-[92px] w-[92px] shrink-0 overflow-hidden rounded-2xl bg-[#F1F2EC] ring-1 ring-black/[0.06] ${arrastrandoMedio === m.clave ? 'opacity-40' : ''} ${m.error ? 'ring-2 ring-[#C2410C]' : ''}`}
                >
                  {m.tipo === 'video' ? (
                    <video src={urlMedio(m)} muted playsInline preload="metadata" className="h-full w-full object-cover" />
                  ) : (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={urlMedio(m)} alt={m.nombre ?? ''} className="h-full w-full object-cover" />
                  )}
                  {m.tipo === 'video' ? (
                    <span className="absolute bottom-1.5 left-1.5 grid h-5 w-5 place-items-center rounded-full bg-black/60 text-white">
                      <Play className="h-2.5 w-2.5" aria-hidden />
                    </span>
                  ) : null}
                  {i === 0 && !m.error ? <span className="absolute left-1.5 top-1.5 rounded-full bg-[#C6F36B] px-1.5 text-[10px] font-semibold text-[#141613]">Portada</span> : null}
                  {m.progreso !== undefined ? (
                    <span className="absolute inset-0 grid place-items-center bg-black/45 text-[12px] font-semibold text-white">{m.progreso}%</span>
                  ) : null}
                  {m.error ? (
                    <span className="absolute inset-0 grid place-items-center bg-white/85 p-1.5 text-center text-[10.5px] leading-tight text-[#B03A0B]" title={m.error}>
                      {m.error.length > 60 ? 'No se pudo subir' : m.error}
                    </span>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => quitarMedio(m)}
                    aria-label={`Quitar ${m.nombre ?? 'archivo'}`}
                    className="absolute right-1 top-1 grid h-7 w-7 place-items-center rounded-full bg-black/60 text-white transition hover:bg-black"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden />
                  </button>
                  {e.medios.length > 1 && m.progreso === undefined ? (
                    <span className="absolute inset-x-1 bottom-1 flex justify-end gap-1 opacity-100 transition lg:opacity-0 lg:group-hover:opacity-100">
                      <button type="button" onClick={() => moverMedio(m.clave, -1)} disabled={i === 0} aria-label="Mover a la izquierda" className="grid h-6 w-6 place-items-center rounded-full bg-white/90 text-[#141613] disabled:opacity-30">
                        <ArrowLeft className="h-3 w-3" aria-hidden />
                      </button>
                      <button type="button" onClick={() => moverMedio(m.clave, 1)} disabled={i === e.medios.length - 1} aria-label="Mover a la derecha" className="grid h-6 w-6 place-items-center rounded-full bg-white/90 text-[#141613] disabled:opacity-30">
                        <ArrowRight className="h-3 w-3" aria-hidden />
                      </button>
                    </span>
                  ) : null}
                </div>
              ))}
              <button
                type="button"
                onClick={() => archivoRef.current?.click()}
                className="grid h-[92px] w-[92px] shrink-0 place-items-center rounded-2xl border border-dashed border-[#C9CCC2] bg-white text-center text-[11.5px] text-[#7C8176] transition hover:border-[#141613]/40 hover:text-[#141613]"
              >
                <span>
                  <ImagePlus className="mx-auto mb-1 h-5 w-5" aria-hidden />
                  Agregar
                </span>
              </button>
              <input
                ref={archivoRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,video/mp4,video/quicktime"
                multiple
                className="sr-only"
                onChange={(ev) => {
                  if (ev.target.files?.length) void agregarArchivos(ev.target.files);
                  ev.target.value = '';
                }}
              />
            </div>
            <p className="mt-1.5 text-[11.5px] text-[#A3A79C]">Fotos JPG, PNG o WebP (hasta 15 MB) y videos MP4 o MOV (hasta 300 MB). También podés arrastrarlos acá.</p>
          </div>

          {/* Texto */}
          <div>
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <label htmlFor="pub-texto" className="text-[12px] font-medium text-[#7C8176]">
                Texto
              </label>
              <button
                type="button"
                onClick={() => setIa((x) => ({ ...x, abierta: !x.abierta, idea: x.idea || '' }))}
                aria-expanded={ia.abierta}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-[#EEF8D6] px-3 text-[12.5px] font-semibold text-[#4A6B17] transition hover:brightness-95"
              >
                <Sparkles className="h-3.5 w-3.5" aria-hidden />
                Escribir con IA
              </button>
            </div>
            {ia.abierta ? (
              <div className="mb-2.5 rounded-2xl bg-[#F6F7F2] p-3 ring-1 ring-inset ring-black/[0.04]">
                <label htmlFor="pub-idea" className="text-[12px] font-medium text-[#3D4238]">
                  ¿De qué se trata? <span className="font-normal text-[#7C8176]">Unas notas alcanzan: “tour en bote al amanecer, vimos 3 jabirús, cupos para el finde”.</span>
                </label>
                <textarea id="pub-idea" rows={2} value={ia.idea} onChange={(ev) => setIa((x) => ({ ...x, idea: ev.target.value }))} className={`${CLASE_INPUT} mt-1.5 resize-y`} placeholder="Idea o notas para la publicación" />
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <div role="group" aria-label="Idioma" className={SEGMENTO_CONTENEDOR}>
                    {(
                      [
                        ['es', 'Español'],
                        ['en', 'English'],
                        ['ambos', 'Los dos'],
                      ] as const
                    ).map(([k, l]) => (
                      <button key={k} type="button" aria-pressed={ia.idioma === k} onClick={() => setIa((x) => ({ ...x, idioma: k }))} className={segmento(ia.idioma === k)}>
                        {l}
                      </button>
                    ))}
                  </div>
                  <button type="button" onClick={() => pedirIa('redactar')} disabled={ia.cargando || !ia.idea.trim()} className={BOTON_OSCURO}>
                    {ia.cargando ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Sparkles className="h-4 w-4" aria-hidden />}
                    Redactar
                  </button>
                  <button type="button" onClick={() => pedirIa('mejorar')} disabled={ia.cargando || !e.contenido.trim()} className={BOTON_CLARO}>
                    Mejorar el texto
                  </button>
                  <button type="button" onClick={() => pedirIa('acortar')} disabled={ia.cargando || !e.contenido.trim()} className={BOTON_CLARO}>
                    Acortar
                  </button>
                  <button type="button" onClick={() => pedirIa('traducir')} disabled={ia.cargando || !e.contenido.trim()} className={BOTON_CLARO}>
                    Adaptar al idioma
                  </button>
                </div>
                {ia.error ? <p className="mt-2 text-[12px] text-[#B03A0B]">{ia.error}</p> : null}
                {ia.previo !== null ? (
                  <p className="mt-2 flex items-center gap-2 text-[12px] text-[#4A6B17]">
                    La IA reemplazó el texto: revisalo antes de publicar.
                    <button type="button" onClick={() => { cambiar({ contenido: ia.previo ?? '' }); setIa((x) => ({ ...x, previo: null })); }} className="inline-flex items-center gap-1 font-semibold underline-offset-2 hover:underline">
                      <Undo2 className="h-3.5 w-3.5" aria-hidden />
                      Deshacer
                    </button>
                  </p>
                ) : null}
              </div>
            ) : null}
            <textarea
              id="pub-texto"
              ref={textoRef}
              rows={7}
              value={e.contenido}
              onChange={(ev) => cambiar({ contenido: ev.target.value })}
              className={`${CLASE_INPUT} resize-y leading-relaxed`}
              placeholder="Contá qué se vive hoy en el lodge… #CañoNegro #CostaRica"
            />
            <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px] tabular-nums">
              {(redesElegidas.length ? redesElegidas : (['instagram'] as RedPublicable[])).map((r) => {
                const limite = LIMITE_TEXTO[r];
                const pasado = largo > limite;
                const cerca = largo > limite * 0.9;
                return (
                  <span key={r} className={pasado ? 'font-semibold text-[#B03A0B]' : cerca ? 'text-[#8A5300]' : 'text-[#7C8176]'}>
                    {NOMBRE_RED[r]} {largo.toLocaleString('es-CR')}/{limite.toLocaleString('es-CR')}
                  </span>
                );
              })}
              {redesElegidas.includes('instagram') ? (
                <span className={hashtags > MAX_HASHTAGS_INSTAGRAM ? 'font-semibold text-[#B03A0B]' : 'text-[#A3A79C]'}>
                  {hashtags} {hashtags === 1 ? 'hashtag' : 'hashtags'}
                </span>
              ) : null}
            </div>
          </div>

          {/* Opciones por red */}
          {redesElegidas.includes('instagram') ? (
            <div className="rounded-2xl p-3.5 ring-1 ring-inset ring-black/[0.06]">
              <p className="flex items-center gap-2 text-[12.5px] font-semibold text-[#141613]">
                <span className="grid h-6 w-6 place-items-center rounded-full text-white" style={{ background: infoRed('instagram').color }}>
                  {(() => {
                    const I = infoRed('instagram').Icono;
                    return <I className="h-3 w-3" />;
                  })()}
                </span>
                Instagram
              </p>
              <div role="group" aria-label="Tipo de publicación en Instagram" className={`mt-2.5 ${SEGMENTO_CONTENEDOR}`}>
                {(
                  [
                    ['feed', 'Feed'],
                    ['reel', 'Reel'],
                    ['story', 'Historia'],
                  ] as [TipoInstagram, string][]
                ).map(([k, l]) => (
                  <button key={k} type="button" aria-pressed={e.tipoInstagram === k} onClick={() => cambiar({ tipoInstagram: k })} className={segmento(e.tipoInstagram === k)}>
                    {l}
                  </button>
                ))}
              </div>
              <p className="mt-1.5 text-[11.5px] text-[#7C8176]">
                {e.tipoInstagram === 'feed'
                  ? 'Una foto, o un carrusel de hasta 20 fotos y videos.'
                  : e.tipoInstagram === 'reel'
                    ? 'Un video vertical (9:16) de 3 segundos a 15 minutos.'
                    : 'Una foto o un video vertical. Dura 24 horas y no muestra el texto.'}
              </p>
              {e.tipoInstagram !== 'story' ? (
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  <label className="block">
                    <span className="mb-1 block text-[12px] font-medium text-[#7C8176]">Colaboradores (opcional)</span>
                    <input value={e.colaboradores} onChange={(ev) => cambiar({ colaboradores: ev.target.value })} className={CLASE_INPUT} placeholder="@cuenta, @otra (hasta 3)" />
                  </label>
                  {e.tipoInstagram === 'reel' ? (
                    <label className="flex items-center gap-2.5 self-end pb-2 text-[13px] text-[#3D4238]">
                      <input type="checkbox" checked={e.compartirEnFeed} onChange={(ev) => cambiar({ compartirEnFeed: ev.target.checked })} className="h-4 w-4 accent-[#141613]" />
                      Mostrarlo también en el feed
                    </label>
                  ) : null}
                </div>
              ) : null}
            </div>
          ) : null}

          {redesElegidas.includes('facebook') ? (
            <div className="rounded-2xl p-3.5 ring-1 ring-inset ring-black/[0.06]">
              <p className="flex items-center gap-2 text-[12.5px] font-semibold text-[#141613]">
                <span className="grid h-6 w-6 place-items-center rounded-full text-white" style={{ background: infoRed('facebook').color }}>
                  {(() => {
                    const I = infoRed('facebook').Icono;
                    return <I className="h-3 w-3" />;
                  })()}
                </span>
                Facebook
              </p>
              <label className="mt-2.5 block">
                <span className="mb-1 block text-[12px] font-medium text-[#7C8176]">Primer comentario (opcional)</span>
                <textarea rows={2} value={e.primerComentario} onChange={(ev) => cambiar({ primerComentario: ev.target.value })} className={`${CLASE_INPUT} resize-y`} placeholder="Ej.: Reservá por WhatsApp: wa.me/506…" />
              </label>
              <p className="mt-1 text-[11.5px] text-[#A3A79C]">Se publica como comentario de la página apenas sale el post. Bueno para enlaces.</p>
            </div>
          ) : null}

          {/* Cuándo */}
          <div>
            <p className="mb-1.5 text-[12px] font-medium text-[#7C8176]">Cuándo sale (hora de Costa Rica)</p>
            <div className="flex flex-wrap items-center gap-2">
              <div className="grid w-full grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] gap-2 sm:w-[340px]">
                <input type="date" aria-label="Día" value={e.fecha} min={hoyCr()} max={sumarDias(hoyCr(), 365)} onChange={(ev) => cambiar({ fecha: ev.target.value })} className={CLASE_INPUT} />
                <input type="time" aria-label="Hora" value={e.hora} step={300} onChange={(ev) => cambiar({ hora: ev.target.value })} className={CLASE_INPUT} />
              </div>
              {[
                ['Mañana 9:00', sumarDias(hoyCr(), 1), '09:00'],
                ['Mañana 6:00 p. m.', sumarDias(hoyCr(), 1), '18:00'],
              ].map(([l, f, h]) => (
                <button key={l} type="button" onClick={() => cambiar({ fecha: f, hora: h })} className="inline-flex h-9 items-center rounded-full bg-white px-3 text-[12.5px] text-[#3D4238] ring-1 ring-inset ring-black/[0.08] hover:bg-[#F6F7F2]">
                  {l}
                </button>
              ))}
            </div>
            {e.fecha && problemaFecha ? <p className="mt-1.5 text-[12px] text-[#8A5300]">{problemaFecha}</p> : null}
            {!e.fecha ? <p className="mt-1.5 text-[11.5px] text-[#A3A79C]">Para guardar como borrador no hace falta fecha. Con fecha, el borrador aparece en el calendario.</p> : null}
          </div>

          {problemas.length ? (
            <ul className="space-y-1.5" aria-label="Revisá antes de publicar">
              {[...errores, ...avisos].map((p, i) => (
                <li key={i} className={`flex items-start gap-2 rounded-xl px-3 py-2 text-[12.5px] ${p.nivel === 'error' ? 'bg-[#FCEAE2] text-[#B03A0B]' : 'bg-[#FDF1DC] text-[#8A5300]'}`}>
                  {p.nivel === 'error' ? <CircleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden /> : <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />}
                  <span>
                    {p.red ? <span className="font-semibold">{NOMBRE_RED[p.red]}: </span> : null}
                    {p.mensaje}
                  </span>
                </li>
              ))}
            </ul>
          ) : null}
        </div>

        {/* Vista previa */}
        <aside className="min-w-0 lg:sticky lg:top-0 lg:self-start" aria-label="Vista previa">
          <div className="mb-3 flex items-center justify-between gap-2">
            <p className="text-[12px] font-medium text-[#7C8176]">Vista previa</p>
            <div role="group" aria-label="Red de la vista previa" className={SEGMENTO_CONTENEDOR}>
              {(['instagram', 'facebook'] as const).map((r) => (
                <button key={r} type="button" aria-pressed={vistaActiva === r} onClick={() => setVista(r)} className={segmento(vistaActiva === r)}>
                  {NOMBRE_RED[r]}
                </button>
              ))}
            </div>
          </div>
          <div className="rounded-[22px] bg-[#EFF0EA] px-3 py-5 sm:px-5">
            {vistaActiva === 'instagram' ? (
              <VistaInstagram cuenta={cuentaElegida('instagram')} contenido={e.contenido} medios={e.medios.filter((m) => !m.error)} tipo={e.tipoInstagram} colaboradores={e.colaboradores} />
            ) : (
              <VistaFacebook cuenta={cuentaElegida('facebook')} contenido={e.contenido} medios={e.medios.filter((m) => !m.error)} primerComentario={e.primerComentario} />
            )}
          </div>
          {!redesElegidas.includes(vistaActiva) ? <p className="mt-2 text-center text-[11.5px] text-[#A3A79C]">{NOMBRE_RED[vistaActiva]} no está elegida para esta publicación.</p> : null}
        </aside>
      </div>
    </Hoja>
  );
}
