import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { cuentasZernio, zernioConfigurado } from '@/lib/zernio/cliente';
import { correoConectado } from '@/lib/correo';
import type { EstadoConexionesSimple } from './catalogo';

// Lo que está conectado para que las automatizaciones puedan correr: el correo (Zernio o
// Resend), las líneas de WhatsApp y Google Business Profile. Solo lecturas (GET /accounts).

export interface EstadoConexiones {
  correo: { conectado: boolean; detalle: string };
  whatsapp: { conectado: boolean; detalle: string; cuentas: { id: string; nombre: string | null; telefono: string | null }[] };
  google: { conectado: boolean; detalle: string };
}

let cache: { at: number; estado: EstadoConexiones } | null = null;

export async function estadoConexiones(db: SupabaseClient, opts: { fresco?: boolean } = {}): Promise<EstadoConexiones> {
  if (!opts.fresco && cache && Date.now() - cache.at < 60_000) return cache.estado;

  const correo = await correoConectado(db);
  let whatsapp: EstadoConexiones['whatsapp'] = { conectado: false, detalle: 'Sin conectar', cuentas: [] };
  let google: EstadoConexiones['google'] = { conectado: false, detalle: 'Sin conectar' };

  if (!zernioConfigurado()) {
    whatsapp = { ...whatsapp, detalle: 'Zernio sin configurar' };
    google = { ...google, detalle: 'Zernio sin configurar' };
  } else {
    try {
      const cuentas = await cuentasZernio();
      const wa = cuentas.filter((c) => c.plataforma === 'whatsapp' && c.activa);
      const gbp = cuentas.filter((c) => c.plataforma === 'googlebusiness' && c.activa);
      whatsapp = {
        conectado: wa.length > 0,
        detalle: wa.length ? `${wa.length} ${wa.length === 1 ? 'línea' : 'líneas'}` : 'Sin conectar',
        cuentas: wa.map((c) => ({ id: c.id, nombre: c.nombre ?? c.usuario, telefono: c.telefono })),
      };
      google = { conectado: gbp.length > 0, detalle: gbp.length ? gbp[0].nombre ?? 'Conectado' : 'Sin conectar' };
    } catch {
      whatsapp = { ...whatsapp, detalle: 'No se pudo consultar Zernio' };
      google = { ...google, detalle: 'No se pudo consultar Zernio' };
    }
  }

  const estado: EstadoConexiones = {
    correo: correo
      ? { conectado: true, detalle: correo.tipo === 'zernio' ? correo.direccion ?? correo.nombreCuenta ?? 'Buzón en Zernio' : `Resend (${correo.desde})` }
      : { conectado: false, detalle: 'Sin conectar' },
    whatsapp,
    google,
  };
  cache = { at: Date.now(), estado };
  return estado;
}

export function simple(e: EstadoConexiones): EstadoConexionesSimple {
  return { correo: e.correo.conectado, whatsapp: e.whatsapp.conectado, google: e.google.conectado };
}
