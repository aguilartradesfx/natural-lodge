import 'server-only';
import { cuentasDe } from '@/lib/zernio/cliente';
import { listarPlantillasWhatsApp } from '@/lib/zernio/enviar';
import { PLANTILLA_AVISO_EQUIPO } from './avisos';

/** Corta una promesa a los `ms` milisegundos: las pantallas cargan aunque Zernio no conteste. */
export function conTiempo<T>(p: Promise<T>, ms = 4000): Promise<T> {
  return Promise.race([p, new Promise<never>((_, no) => setTimeout(() => no(new Error('tiempo')), ms))]);
}

/** Estado en Meta de la plantilla del aviso al equipo (APPROVED, PENDING…); null si no existe o Zernio no contesta. */
export async function estadoPlantillaAviso(): Promise<string | null> {
  try {
    return await conTiempo(
      (async () => {
        const cuenta = (await cuentasDe('whatsapp'))[0]?.id;
        if (!cuenta) return null;
        const { plantillas } = await listarPlantillasWhatsApp(cuenta);
        return plantillas.find((p) => p.nombre === PLANTILLA_AVISO_EQUIPO.nombre && p.idioma === PLANTILLA_AVISO_EQUIPO.idioma)?.estado ?? null;
      })(),
    );
  } catch {
    return null;
  }
}
