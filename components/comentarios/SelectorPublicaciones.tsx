'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Check, ImageOff, MessageCircle } from 'lucide-react';
import { Hoja, api, mensajeError, fechaRelativa, CLASE_BOTON_PRIMARIO, CLASE_BOTON_SECUNDARIO, ErrorCaja, Cargando } from '@/components/panel/comun';
import { segmento, SEGMENTO_CONTENEDOR } from '@/components/panel/disenio';
import type { PlataformaRegla, PublicacionRegla } from '@/lib/redes/comentarios-reglas';
import { BaldosaRed } from './piezas';

// Elegir publicaciones con miniatura (lectura de Zernio). "recientes": las ya publicadas en
// Instagram/Facebook; "programadas": las que esperan en Zernio (solo las próximas).

interface PublicacionZ extends PublicacionRegla {
  comentarios: number | null;
}

const claveDe = (p: PublicacionRegla) => `${p.platform}:${p.platformPostId ?? `z:${p.postId}`}`;

export function Miniatura({ src, alt = '', className = '' }: { src: string | null | undefined; alt?: string; className?: string }) {
  const [rota, setRota] = useState(false);
  if (!src || rota) {
    return (
      <span className={`grid place-items-center bg-[#F0F1EC] text-[#A3A79C] ${className}`}>
        <ImageOff className="h-5 w-5" aria-hidden />
      </span>
    );
  }
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt={alt} loading="lazy" referrerPolicy="no-referrer" onError={() => setRota(true)} className={`object-cover ${className}`} />;
}

export function SelectorPublicaciones({
  abierta,
  onCerrar,
  tipo,
  plataformas,
  elegidas,
  onElegir,
}: {
  abierta: boolean;
  onCerrar: () => void;
  tipo: 'recientes' | 'programadas';
  plataformas: PlataformaRegla[];
  elegidas: PublicacionRegla[];
  onElegir: (p: PublicacionRegla[]) => void;
}) {
  const [red, setRed] = useState<PlataformaRegla | ''>('');
  const [lista, setLista] = useState<PublicacionZ[]>([]);
  const [siguiente, setSiguiente] = useState<string | null>(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  // El editor monta el selector al abrirlo: arranca con las ya elegidas.
  const [marcadas, setMarcadas] = useState<Map<string, PublicacionRegla>>(() => new Map(elegidas.map((p) => [claveDe(p), p])));

  /** Lee una página (sin tocar el estado al empezar: el que llama marca "cargando"). */
  const leer = useCallback(
    (cursor: string | null) => {
      const q = new URLSearchParams({ tipo });
      if (red) q.set('plataforma', red);
      if (cursor) q.set('cursor', cursor);
      return api<{ publicaciones: PublicacionZ[]; siguiente: string | null }>(`/api/comentarios/publicaciones?${q}`)
        .then((r) => {
          const filtradas = r.publicaciones.filter((p) => plataformas.includes(p.platform));
          setLista((prev) => (cursor ? [...prev, ...filtradas] : filtradas));
          setSiguiente(r.siguiente);
        })
        .catch((e) => setError(mensajeError(e, 'No se pudieron leer las publicaciones.')))
        .finally(() => setCargando(false));
    },
    [tipo, red, plataformas],
  );

  const cargar = (cursor: string | null) => {
    setCargando(true);
    setError(null);
    void leer(cursor);
  };

  // Al abrir y al cambiar de red (el cambio de red ya marca "cargando").
  useEffect(() => {
    if (abierta) void leer(null);
  }, [abierta, leer]);

  const alternar = (p: PublicacionZ) => {
    setMarcadas((m) => {
      const n = new Map(m);
      const k = claveDe(p);
      if (n.has(k)) n.delete(k);
      else {
        const { comentarios: _c, ...resto } = p;
        void _c;
        n.set(k, resto);
      }
      return n;
    });
  };

  return (
    <Hoja
      abierta={abierta}
      onCerrar={onCerrar}
      titulo={tipo === 'programadas' ? 'Publicaciones programadas' : 'Elegí las publicaciones'}
      descripcion={tipo === 'programadas' ? 'Las publicaciones que esperan en Zernio. La regla se arma sola cuando se publican.' : 'Tocá las publicaciones donde aplica la regla.'}
      mostrarDescripcion
      ancho="sm:max-w-3xl"
      pie={
        <div className="flex items-center justify-between gap-2">
          <span className="text-[13px] text-[#7C8176]">
            {marcadas.size} elegida{marcadas.size === 1 ? '' : 's'}
          </span>
          <div className="flex gap-2">
            <button type="button" onClick={onCerrar} className={CLASE_BOTON_SECUNDARIO}>
              Cancelar
            </button>
            <button
              type="button"
              onClick={() => {
                onElegir([...marcadas.values()]);
                onCerrar();
              }}
              className={CLASE_BOTON_PRIMARIO}
            >
              Usar estas
            </button>
          </div>
        </div>
      }
    >
      {tipo === 'recientes' && plataformas.length > 1 ? (
        <div className={`mb-4 ${SEGMENTO_CONTENEDOR}`} role="group" aria-label="Red">
          {(['', ...plataformas] as const).map((p) => (
            <button
              key={p || 'todas'}
              type="button"
              aria-pressed={red === p}
              onClick={() => {
                if (p === red) return;
                setCargando(true);
                setError(null);
                setLista([]);
                setRed(p);
              }}
              className={segmento(red === p)}
            >
              {p === '' ? 'Todas' : p === 'instagram' ? 'Instagram' : 'Facebook'}
            </button>
          ))}
        </div>
      ) : null}
      {error ? <ErrorCaja mensaje={error} onReintentar={() => cargar(null)} /> : null}
      {!error && !cargando && !lista.length ? (
        <div className="rounded-2xl border border-dashed border-[#E6E7E0] px-4 py-8 text-center text-[13px] text-[#7C8176]">
          {tipo === 'programadas' ? (
            <>
              No hay publicaciones programadas en Zernio.{' '}
              <Link href="/publicaciones" className="font-medium text-[#4A6B17] hover:underline">
                Programá una en Publicaciones
              </Link>{' '}
              y volvé a elegirla acá.
            </>
          ) : (
            'No hay publicaciones para mostrar.'
          )}
        </div>
      ) : null}
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {lista.map((p) => {
          const marcada = marcadas.has(claveDe(p));
          return (
            <li key={claveDe(p)}>
              <button
                type="button"
                onClick={() => alternar(p)}
                aria-pressed={marcada}
                className={`group relative block w-full overflow-hidden rounded-2xl text-left ring-2 transition ${marcada ? 'ring-[#141613]' : 'ring-transparent hover:ring-black/10'}`}
              >
                <Miniatura src={p.imagen} className="aspect-square w-full" />
                <span className="absolute left-2 top-2">
                  <BaldosaRed red={p.platform} tam={24} />
                </span>
                <span className={`absolute right-2 top-2 grid h-6 w-6 place-items-center rounded-full ${marcada ? 'bg-[#141613] text-[#C6F36B]' : 'bg-white/90 text-transparent ring-1 ring-black/10'}`}>
                  <Check className="h-3.5 w-3.5" aria-hidden />
                </span>
                <span className="block bg-white px-2.5 py-2">
                  <span className="line-clamp-2 text-[12px] leading-snug text-[#3D4238]">{p.preview || 'Sin texto'}</span>
                  <span className="mt-1 flex items-center gap-2 text-[11px] text-[#A3A79C]">
                    {p.fecha ? fechaRelativa(p.fecha) : null}
                    {p.comentarios !== null ? (
                      <span className="inline-flex items-center gap-0.5">
                        <MessageCircle className="h-3 w-3" aria-hidden />
                        {p.comentarios}
                      </span>
                    ) : null}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {cargando ? <Cargando texto="Leyendo publicaciones…" /> : null}
      {siguiente && !cargando ? (
        <div className="mt-4 text-center">
          <button type="button" onClick={() => cargar(siguiente)} className={CLASE_BOTON_SECUNDARIO}>
            Ver más
          </button>
        </div>
      ) : null}
    </Hoja>
  );
}
