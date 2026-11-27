// Limpia la config que manda el editor del panel antes de guardarla. Lógica pura: cada tipo de
// editor acepta solo sus campos, con rangos sanos; lo demás de la config guardada se conserva.

import { definicionDe, type PlantillaWhatsAppConfig } from './catalogo';
import { configSecuencia } from './secuencia-reglas';

type Config = Record<string, unknown>;

export class ErrorConfig extends Error {}

const bool = (v: unknown, defecto: boolean) => (typeof v === 'boolean' ? v : defecto);

function entero(v: unknown, min: number, max: number, campo: string): number {
  const n = typeof v === 'number' ? v : Number(v);
  if (!Number.isFinite(n)) throw new ErrorConfig(`${campo}: escribí un número.`);
  const r = Math.round(n);
  if (r < min || r > max) throw new ErrorConfig(`${campo}: tiene que estar entre ${min} y ${max}.`);
  return r;
}

function textoONulo(v: unknown, max = 200): string | null {
  const s = typeof v === 'string' ? v.trim() : '';
  return s ? s.slice(0, max) : null;
}

function plantillaWhatsApp(v: unknown): PlantillaWhatsAppConfig | null {
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  const nombre = textoONulo(o.nombre, 120);
  if (!nombre) return null;
  return {
    nombre,
    idioma: textoONulo(o.idioma, 10) ?? 'es',
    parametros: Array.isArray(o.parametros) ? o.parametros.slice(0, 10).map((p) => String(p ?? '').slice(0, 300)) : [],
  };
}

function mensajes(e: Config): Config {
  return {
    plantilla_correo: textoONulo(e.plantilla_correo, 120),
    plantilla_whatsapp: plantillaWhatsApp(e.plantilla_whatsapp),
  };
}

const CANALES_BANDEJA = ['whatsapp', 'instagram', 'messenger', 'sms', 'correo'];

/** La config nueva (guardada + lo editado y validado). Lanza ErrorConfig con un mensaje claro. */
export function sanearConfig(clave: string, entrada: Config, guardada: Config): Config {
  const def = definicionDe(clave);
  if (!def?.editor) throw new ErrorConfig('Esta automatización no se configura acá.');
  const base = { ...guardada };

  switch (def.editor) {
    case 'mensajes':
      return { ...base, ...mensajes(entrada) };
    case 'resena': {
      const enlace = textoONulo(entrada.enlace_resena, 500);
      if (enlace && !/^https?:\/\//i.test(enlace)) throw new ErrorConfig('El enlace de reseñas tiene que empezar con https://');
      return {
        ...base,
        ...mensajes(entrada),
        dias_despues_checkout: entero(entrada.dias_despues_checkout ?? 3, 1, 30, 'Días después del check-out'),
        enlace_resena: enlace,
      };
    }
    case 'cancelada':
      return { ...base, notificar_equipo: bool(entrada.notificar_equipo, true), plantilla_correo: textoONulo(entrada.plantilla_correo, 120) };
    case 'secuencia': {
      if (!String(entrada.etiqueta ?? '').trim()) throw new ErrorConfig('Falta la etiqueta que hace entrar a la secuencia.');
      const pasos = Array.isArray(entrada.pasos) ? entrada.pasos : [];
      if (!pasos.length) throw new ErrorConfig('La secuencia necesita al menos un correo.');
      if (pasos.length > 8) throw new ErrorConfig('Máximo 8 correos.');
      pasos.forEach((p, i) => {
        if (!String((p as Config)?.plantilla ?? '').trim()) throw new ErrorConfig(`Correo ${i + 1}: elegí una plantilla.`);
        entero((p as Config)?.esperar_dias ?? 0, 0, 90, `Correo ${i + 1}, días de espera`);
      });
      entero(entrada.max_por_dia ?? 40, 1, 200, 'Máximo por día');
      entero(entrada.dias_espera_final ?? 3, 0, 60, 'Días de espera al final');
      return { ...base, ...configSecuencia(entrada) };
    }
    case 'respuesta':
      return { ...base, etapa: textoONulo(entrada.etapa, 80), notificar_equipo: bool(entrada.notificar_equipo, true), quitar_etiqueta: bool(entrada.quitar_etiqueta, true) };
    case 'rebotes':
      return { ...base, etapa: textoONulo(entrada.etapa, 80), etiqueta: textoONulo(entrada.etiqueta, 80), notificar_equipo: bool(entrada.notificar_equipo, true) };
    case 'sin_respuesta': {
      const inicio = entero(entrada.hora_inicio ?? 7, 0, 23, 'Hora de inicio');
      const fin = entero(entrada.hora_fin ?? 19, 1, 24, 'Hora de cierre');
      if (fin <= inicio) throw new ErrorConfig('La hora de cierre tiene que ser después de la de inicio.');
      const canales = (Array.isArray(entrada.canales) ? entrada.canales : []).map(String).filter((c) => CANALES_BANDEJA.includes(c));
      if (!canales.length) throw new ErrorConfig('Elegí al menos un canal.');
      return {
        ...base,
        horas: entero(entrada.horas ?? 4, 1, 72, 'Horas hábiles'),
        hora_inicio: inicio,
        hora_fin: fin,
        max_dias: entero(entrada.max_dias ?? 3, 1, 14, 'Días hacia atrás'),
        canales,
        prioridad: entrada.prioridad === 'normal' ? 'normal' : 'alta',
      };
    }
  }
}
