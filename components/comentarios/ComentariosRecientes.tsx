'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ExternalLink, MessageCircle, RefreshCw, Reply, Zap } from 'lucide-react';
import { api, mensajeError, fechaRelativa, nombreCompleto, Avatar, CLASE_INPUT, CLASE_BOTON_PRIMARIO, CLASE_BOTON_SECUNDARIO, ErrorCaja, Cargando, Vacio } from '@/components/panel/comun';
import { SEGMENTO_CONTENEDOR, segmento } from '@/components/panel/disenio';
import type { ComentarioCrm } from '@/lib/redes/comentarios-datos';
import { BaldosaRed } from './piezas';
import { Miniatura } from './SelectorPublicaciones';

// Pestaña "Comentarios recientes": los que quedaron en el CRM (webhook e importados de GHL)
// y, a pedido, los últimos en vivo de Instagram/Facebook (lectura de Zernio). Responder
// publica la respuesta debajo del comentario: es un botón explícito.

interface ComentarioVivo {
  id: string;
  platform: string;
  accountId: string;
  postId: string;
  texto: string;
  fecha: string;
  autor: { id: string | null; nombre: string | null; usuario: string | null; foto: string | null };
  propio: boolean;
  respondido: boolean;
  puedeResponder: boolean;
  enlace: string | null;
  publicacion: { preview: string | null; imagen: string | null; permalink: string | null };
  contactoId: string | null;
}

interface Item {
  clave: string;
  plataforma: string | null;
  nombre: string;
  usuario: string | null;
  foto: string | null;
  texto: string | null;
  fecha: string;
  publicacion: string | null;
  imagen: string | null;
  permalink: string | null;
  contactoId: string | null;
  reglas: { id: string; nombre: string }[];
  respuesta: string | null;
  respondido: boolean;
  propio: boolean;
  origen: 'zernio' | 'ghl' | 'vivo';
  responder: { postId: string; accountId: string; commentId: string } | null;
}

function desdeCrm(c: ComentarioCrm): Item {
  return {
    clave: c.id,
    plataforma: c.plataforma,
    nombre: nombreCompleto(c.contacto),
    usuario: c.usuario,
    foto: c.contacto.foto,
    texto: c.texto,
    fecha: c.fecha,
    publicacion: c.publicacion,
    imagen: null,
    permalink: c.permalink,
    contactoId: c.contactoId,
    reglas: c.reglas,
    respuesta: c.respuesta,
    respondido: !!c.respuesta,
    propio: false,
    origen: c.origen,
    responder: c.origen === 'zernio' && c.comentarioId && c.postId && c.cuentaId ? { postId: c.postId, accountId: c.cuentaId, commentId: c.comentarioId } : null,
  };
}

function desdeVivo(c: ComentarioVivo): Item {
  return {
    clave: `vivo:${c.id}`,
    plataforma: c.platform,
    nombre: c.autor.nombre || c.autor.usuario || 'Alguien',
    usuario: c.autor.usuario,
    foto: c.autor.foto,
    texto: c.texto,
    fecha: c.fecha,
    publicacion: c.publicacion.preview,
    imagen: c.publicacion.imagen,
    permalink: c.enlace ?? c.publicacion.permalink,
    contactoId: c.contactoId,
    reglas: [],
    respuesta: null,
    respondido: c.respondido,
    propio: c.propio,
    origen: 'vivo',
    responder: c.puedeResponder && !c.propio ? { postId: c.postId, accountId: c.accountId, commentId: c.id } : null,
  };
}

export function ComentariosRecientes({ comentarios }: { comentarios: ComentarioCrm[] }) {
  const [fuente, setFuente] = useState<'crm' | 'vivo'>('crm');
  const [vivos, setVivos] = useState<ComentarioVivo[] | null>(null);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [respondidos, setRespondidos] = useState<Record<string, string>>({});

  const cargarVivos = async () => {
    setCargando(true);
    setError(null);
    try {
      const r = await api<{ comentarios: ComentarioVivo[] }>('/api/comentarios/recientes');
      setVivos(r.comentarios);
    } catch (e) {
      setError(mensajeError(e, 'No se pudieron leer los comentarios.'));
    } finally {
      setCargando(false);
    }
  };

  const items = fuente === 'crm' ? comentarios.map(desdeCrm) : (vivos ?? []).map(desdeVivo);

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className={SEGMENTO_CONTENEDOR} role="group" aria-label="Fuente">
          <button type="button" aria-pressed={fuente === 'crm'} onClick={() => setFuente('crm')} className={segmento(fuente === 'crm')}>
            En el CRM
          </button>
          <button
            type="button"
            aria-pressed={fuente === 'vivo'}
            onClick={() => {
              setFuente('vivo');
              if (!vivos) void cargarVivos();
            }}
            className={segmento(fuente === 'vivo')}
          >
            En vivo de Instagram y Facebook
          </button>
        </div>
        {fuente === 'vivo' ? (
          <button type="button" onClick={cargarVivos} disabled={cargando} className={CLASE_BOTON_SECUNDARIO}>
            <RefreshCw className={`h-4 w-4 ${cargando ? 'animate-spin' : ''}`} aria-hidden />
            Actualizar
          </button>
        ) : null}
      </div>
      {fuente === 'vivo' ? <p className="-mt-1 mb-4 text-[12px] text-[#A3A79C]">Leídos de Zernio (puede tardar unos minutos en mostrar los más nuevos).</p> : null}
      {error ? <ErrorCaja mensaje={error} onReintentar={cargarVivos} /> : null}
      {cargando && !vivos ? <Cargando texto="Leyendo comentarios…" /> : null}
      {!cargando && !items.length && !error ? (
        <Vacio texto={fuente === 'crm' ? 'Todavía no hay comentarios en el CRM. Llegan solos cuando alguien comenta.' : 'No hay comentarios recientes.'} icono={<MessageCircle className="h-5 w-5" />} />
      ) : null}
      <ul className="space-y-3">
        {items.map((it) => (
          <TarjetaComentario key={it.clave} it={it} respondido={respondidos[it.clave]} onRespondido={(t) => setRespondidos((r) => ({ ...r, [it.clave]: t }))} />
        ))}
      </ul>
    </div>
  );
}

function TarjetaComentario({ it, respondido, onRespondido }: { it: Item; respondido?: string; onRespondido: (t: string) => void }) {
  const [abierto, setAbierto] = useState(false);
  const [texto, setTexto] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [nombre, ...resto] = it.nombre.split(' ');

  const responder = async () => {
    if (!it.responder) return;
    setEnviando(true);
    setError(null);
    try {
      await api('/api/comentarios/responder', { method: 'POST', body: { ...it.responder, mensaje: texto, plataforma: it.plataforma, contactoId: it.contactoId } });
      onRespondido(texto);
      setAbierto(false);
      setTexto('');
    } catch (e) {
      setError(mensajeError(e, 'No se pudo publicar la respuesta.'));
    } finally {
      setEnviando(false);
    }
  };

  const yaRespondido = respondido ?? it.respuesta;

  return (
    <li className="rounded-[19px] border border-[#E9ECE3] bg-white p-[15px] lg:rounded-[20px] lg:border-black/[0.04] lg:p-5 lg:shadow-[0_1px_2px_rgba(20,28,16,0.04),0_12px_32px_-18px_rgba(20,28,16,0.18)]">
      <div className="flex items-start gap-3">
        <div className="relative shrink-0">
          <Avatar c={{ nombre: nombre ?? null, apellidos: resto.join(' ') || null }} foto={it.foto} tam={40} />
          {it.plataforma ? (
            <span className="absolute -bottom-1 -right-1">
              <BaldosaRed red={it.plataforma} tam={18} />
            </span>
          ) : null}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
            {it.contactoId ? (
              <Link href={`/contactos/${it.contactoId}`} className="text-[14px] font-semibold text-[#141613] hover:underline">
                {it.nombre}
              </Link>
            ) : (
              <span className="text-[14px] font-semibold text-[#141613]">{it.nombre}</span>
            )}
            {it.usuario && it.usuario !== it.nombre ? <span className="text-[12px] text-[#7C8176]">@{it.usuario}</span> : null}
            <span className="text-[12px] text-[#A3A79C]">{fechaRelativa(it.fecha)}</span>
            {it.origen === 'ghl' ? <span className="rounded-full bg-[#F0F1EC] px-2 py-0.5 text-[10.5px] font-medium text-[#7C8176]">Importado de GHL</span> : null}
            {it.propio ? <span className="rounded-full bg-[#141613] px-2 py-0.5 text-[10.5px] font-medium text-white">El lodge</span> : null}
          </div>
          <p className="mt-1 whitespace-pre-wrap break-words text-[14px] leading-snug text-[#3D4238]">{it.texto || <span className="italic text-[#A3A79C]">Sin texto (sticker o foto)</span>}</p>
          {it.reglas.length ? (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {it.reglas.map((r) => (
                <span key={r.id} className="inline-flex items-center gap-1 rounded-full bg-[#EEF8D6] px-2 py-0.5 text-[11px] font-medium text-[#4A6B17]">
                  <Zap className="h-3 w-3" aria-hidden />
                  {r.nombre}
                </span>
              ))}
            </div>
          ) : null}
          {it.publicacion || it.permalink ? (
            <a
              href={it.permalink ?? '#'}
              target="_blank"
              rel="noreferrer"
              className="mt-2.5 flex items-center gap-2.5 rounded-xl bg-[#F6F7F2] p-2 text-[12px] text-[#7C8176] hover:bg-[#F0F1EC]"
            >
              {it.imagen ? <Miniatura src={it.imagen} className="h-10 w-10 shrink-0 rounded-lg" /> : null}
              <span className="line-clamp-2 min-w-0 flex-1">{it.publicacion || 'Ver la publicación'}</span>
              <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden />
            </a>
          ) : null}
          {yaRespondido ? (
            <div className="mt-2.5 flex items-start gap-2 rounded-xl bg-[#EEF8D6]/50 p-2.5 text-[13px] text-[#3D4238]">
              <Reply className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#4A6B17]" aria-hidden />
              <span className="min-w-0 whitespace-pre-wrap">{yaRespondido}</span>
            </div>
          ) : it.respondido ? (
            <p className="mt-2 text-[12px] text-[#4A6B17]">El lodge ya respondió.</p>
          ) : null}
          {it.responder && !yaRespondido ? (
            abierto ? (
              <div className="mt-3">
                <textarea value={texto} onChange={(e) => setTexto(e.target.value)} rows={2} maxLength={1000} placeholder="Escribí la respuesta pública…" aria-label="Respuesta" className={`${CLASE_INPUT} resize-none`} autoFocus />
                {error ? <p className="mt-1.5 text-[12px] text-red-700">{error}</p> : null}
                <div className="mt-2 flex justify-end gap-2">
                  <button type="button" onClick={() => setAbierto(false)} className={CLASE_BOTON_SECUNDARIO}>
                    Cancelar
                  </button>
                  <button type="button" onClick={responder} disabled={enviando || !texto.trim()} className={CLASE_BOTON_PRIMARIO}>
                    {enviando ? 'Publicando…' : 'Responder en público'}
                  </button>
                </div>
              </div>
            ) : (
              <button type="button" onClick={() => setAbierto(true)} className="mt-2 inline-flex min-h-10 items-center gap-1.5 text-[13px] font-medium text-[#4A6B17]">
                <Reply className="h-4 w-4" aria-hidden />
                Responder
              </button>
            )
          ) : null}
        </div>
      </div>
    </li>
  );
}
