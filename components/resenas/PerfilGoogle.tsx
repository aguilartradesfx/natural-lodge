'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ExternalLink, Eye, Globe, MapPin, MousePointerClick, Navigation, Phone, PlugZap, Search } from 'lucide-react';
import { api, mensajeError, Cargando, ErrorCaja } from '@/components/panel/comun';
import { BOTON_OSCURO, Sparkline, TarjetaIndicador } from '@/components/panel/disenio';
import { IconoGoogle } from '@/components/comentarios/piezas';

// Pestaña "Perfil de Google": la ficha, las métricas de 30 días y las búsquedas con las que
// la gente encuentra el lodge (Zernio, solo lectura). Mientras Google Business Profile no esté
// conectado, un estado honesto que lleva a Conexiones.

interface Perfil {
  conectado: boolean;
  cuenta?: { id: string; nombre: string | null; usuario: string | null };
  ubicacion?: {
    nombre: string | null;
    direccion: string | null;
    telefono: string | null;
    web: string | null;
    categoria: string | null;
    descripcion: string | null;
    enlaceResena: string | null;
    enlaceMapa: string | null;
    verificada: boolean;
    horario: { dia: string; abre: string; cierra: string }[];
  };
  metricas?: { desde: string; hasta: string; totales: Record<string, number>; diario: { fecha: string; vistas: number }[]; retraso: string | null };
  palabras?: { palabra: string; impresiones: number; umbral: number | null }[];
  errores: string[];
}

const VISTAS = ['BUSINESS_IMPRESSIONS_DESKTOP_MAPS', 'BUSINESS_IMPRESSIONS_DESKTOP_SEARCH', 'BUSINESS_IMPRESSIONS_MOBILE_MAPS', 'BUSINESS_IMPRESSIONS_MOBILE_SEARCH'];
const num = (n: number) => new Intl.NumberFormat('es-CR').format(n);

export function PerfilGoogle({ conectadoInicial }: { conectadoInicial: boolean }) {
  const [p, setP] = useState<Perfil | null>(conectadoInicial ? null : { conectado: false, errores: [] });
  const [error, setError] = useState<string | null>(null);

  const pedir = () =>
    api<Perfil>('/api/resenas/google')
      .then(setP)
      .catch((e) => setError(mensajeError(e, 'No se pudo leer el perfil de Google.')));

  const cargar = () => {
    setError(null);
    setP(null);
    void pedir();
  };

  useEffect(() => {
    if (conectadoInicial) void pedir();
    // Solo al abrir la pestaña.
  }, [conectadoInicial]);

  if (error) return <ErrorCaja mensaje={error} onReintentar={cargar} />;
  if (!p) return <Cargando texto="Leyendo el perfil de Google…" />;

  if (!p.conectado) {
    return (
      <div className="rounded-[19px] border border-[#E9ECE3] bg-white p-[17px] lg:rounded-[20px] lg:border-black/[0.04] lg:p-8 lg:shadow-[0_1px_2px_rgba(20,28,16,0.04),0_12px_32px_-18px_rgba(20,28,16,0.18)]">
        <span className="grid h-12 w-12 place-items-center rounded-2xl bg-[#F0F1EC] text-[#3D4238]">
          <IconoGoogle className="h-6 w-6" />
        </span>
        <h2 className="mt-4 text-[20px] font-semibold tracking-[-0.03em] text-[#141613] lg:text-[24px]">Conectá Google Business Profile</h2>
        <p className="mt-2 max-w-xl text-[13.5px] leading-relaxed text-[#7C8176]">
          Google todavía no está conectado en Zernio. Cuando lo conectes, acá vas a ver la ficha del lodge en Google Maps, cuánta gente la vio, cuántos tocaron «Cómo llegar», «Llamar» o el sitio web, y con qué
          búsquedas los encuentran. Las reseñas de Google van a llegar solas a esta pantalla (y la IA las puede contestar).
        </p>
        <ul className="mt-4 space-y-1.5 text-[13px] text-[#3D4238]">
          <li>· Las reseñas de Facebook ya se leen: tocá «Sincronizar reseñas».</li>
          <li>· Hace falta ser dueño o administrador de la ficha en Google para conectarla.</li>
        </ul>
        <Link href="/conexiones" className={`mt-5 ${BOTON_OSCURO} max-lg:w-full max-lg:min-h-11`}>
          <PlugZap className="h-4 w-4" aria-hidden />
          Ir a Conexiones
        </Link>
      </div>
    );
  }

  const t = p.metricas?.totales ?? {};
  const vistas = VISTAS.reduce((s, k) => s + (t[k] ?? 0), 0);
  const u = p.ubicacion;

  return (
    <div className="space-y-4 lg:space-y-5">
      {p.errores.length ? <ErrorCaja mensaje={p.errores.join(' · ')} onReintentar={cargar} /> : null}
      {p.metricas ? (
        <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4 lg:gap-4">
          <TarjetaIndicador icono={<Eye className="h-5 w-5" />} valor={num(vistas)} etiqueta="Vistas en Google" detalle="Búsqueda y Maps, 30 días" tono="lima" />
          <TarjetaIndicador icono={<Navigation className="h-5 w-5" />} valor={num(t.BUSINESS_DIRECTION_REQUESTS ?? 0)} etiqueta="Cómo llegar" tono="cielo" />
          <TarjetaIndicador icono={<Phone className="h-5 w-5" />} valor={num(t.CALL_CLICKS ?? 0)} etiqueta="Llamadas" tono="ambar" />
          <TarjetaIndicador icono={<MousePointerClick className="h-5 w-5" />} valor={num(t.WEBSITE_CLICKS ?? 0)} etiqueta="Clics al sitio web" tono="gris" />
        </div>
      ) : null}
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:gap-5">
        {u ? (
          <section className="rounded-[19px] border border-[#E9ECE3] bg-white p-[17px] lg:rounded-[20px] lg:border-black/[0.04] lg:p-6 lg:shadow-[0_1px_2px_rgba(20,28,16,0.04),0_12px_32px_-18px_rgba(20,28,16,0.18)]">
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#7C8176]">La ficha</p>
            <h3 className="mt-1 text-[18px] font-semibold tracking-[-0.02em] text-[#141613]">{u.nombre ?? p.cuenta?.nombre}</h3>
            {u.categoria ? <p className="text-[13px] text-[#7C8176]">{u.categoria}{u.verificada ? ' · verificada' : ' · sin verificar'}</p> : null}
            <ul className="mt-3 space-y-2 text-[13px] text-[#3D4238]">
              {u.direccion ? (
                <li className="flex gap-2">
                  <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#7C8176]" aria-hidden />
                  {u.direccion}
                </li>
              ) : null}
              {u.telefono ? (
                <li className="flex gap-2">
                  <Phone className="mt-0.5 h-4 w-4 shrink-0 text-[#7C8176]" aria-hidden />
                  {u.telefono}
                </li>
              ) : null}
              {u.web ? (
                <li className="flex gap-2">
                  <Globe className="mt-0.5 h-4 w-4 shrink-0 text-[#7C8176]" aria-hidden />
                  <a href={u.web} target="_blank" rel="noreferrer" className="truncate text-[#4A6B17] hover:underline">
                    {u.web}
                  </a>
                </li>
              ) : null}
            </ul>
            {u.horario.length ? (
              <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-0.5 text-[12.5px]">
                {u.horario.map((h, i) => (
                  <div key={i} className="contents">
                    <dt className="text-[#7C8176]">{h.dia}</dt>
                    <dd className="text-[#3D4238]">
                      {h.abre}–{h.cierra}
                    </dd>
                  </div>
                ))}
              </dl>
            ) : null}
            <div className="mt-4 flex flex-wrap gap-2">
              {u.enlaceResena ? (
                <a href={u.enlaceResena} target="_blank" rel="noreferrer" className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#EEF8D6] px-3.5 text-[13px] font-semibold text-[#4A6B17]">
                  Enlace para pedir reseñas <ExternalLink className="h-3.5 w-3.5" aria-hidden />
                </a>
              ) : null}
              {u.enlaceMapa ? (
                <a href={u.enlaceMapa} target="_blank" rel="noreferrer" className="inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-[13px] font-medium text-[#3D4238] ring-1 ring-inset ring-black/[0.08]">
                  Ver en Maps <ExternalLink className="h-3.5 w-3.5" aria-hidden />
                </a>
              ) : null}
            </div>
          </section>
        ) : null}
        <section className="rounded-[19px] border border-[#E9ECE3] bg-white p-[17px] lg:rounded-[20px] lg:border-black/[0.04] lg:p-6 lg:shadow-[0_1px_2px_rgba(20,28,16,0.04),0_12px_32px_-18px_rgba(20,28,16,0.18)]">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#7C8176]">Vistas por día</p>
          {p.metricas?.diario.length ? (
            <div className="mt-3">
              <Sparkline valores={p.metricas.diario.map((d) => d.vistas)} ancho={480} alto={90} />
              <p className="mt-2 text-[11.5px] text-[#A3A79C]">
                {p.metricas.desde} a {p.metricas.hasta}
                {p.metricas.retraso ? ` · Google tarda 2–3 días en reportar` : ''}
              </p>
            </div>
          ) : (
            <p className="mt-3 text-[13px] text-[#A3A79C]">Sin datos de vistas todavía.</p>
          )}
          <p className="mt-5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#7C8176]">
            <Search className="h-3.5 w-3.5" aria-hidden />
            Cómo los buscan
          </p>
          {p.palabras?.length ? (
            <ul className="mt-2 divide-y divide-[#E6E7E0]">
              {p.palabras.slice(0, 12).map((k) => (
                <li key={k.palabra} className="flex items-center justify-between gap-3 py-1.5 text-[13px]">
                  <span className="truncate text-[#141613]">{k.palabra}</span>
                  <span className="shrink-0 tabular-nums text-[#7C8176]">{k.umbral ? `< ${num(k.umbral)}` : num(k.impresiones)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-[13px] text-[#A3A79C]">Google todavía no reporta búsquedas.</p>
          )}
        </section>
      </div>
    </div>
  );
}
