// Validación de lo que llega a /api/pipeline/**. Lanza ErrorCrm('datos') con un
// mensaje que se puede mostrar tal cual en el panel. Sin base de datos: se prueba sola.

import { ErrorCrm } from '@/lib/crm/contactos';
import { colorValido } from './colores';
import { MONEDAS, type AjustesPipeline, type DatosOportunidad, type EtapaAjuste, type TipoEtapa } from './tipos';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FECHA = /^\d{4}-\d{2}-\d{2}$/;

export function esUuid(v: unknown): v is string {
  return typeof v === 'string' && UUID.test(v);
}

function objeto(body: unknown): Record<string, unknown> {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new ErrorCrm('datos', 'Faltan los datos.');
  return body as Record<string, unknown>;
}

function textoOpcional(v: unknown, max: number, campo: string): string | null {
  if (v === null || v === undefined) return null;
  if (typeof v !== 'string') throw new ErrorCrm('datos', `${campo} no es válido.`);
  const t = v.trim();
  if (t.length > max) throw new ErrorCrm('datos', `${campo} es demasiado largo (máximo ${max} caracteres).`);
  return t || null;
}

function idOpcional(v: unknown, campo: string): string | null {
  if (v === null || v === undefined || v === '') return null;
  if (!esUuid(v)) throw new ErrorCrm('datos', `${campo} no es válido.`);
  return v;
}

/**
 * Datos de la hoja de la oportunidad. `parcial` (editar) acepta solo algunos campos;
 * crear exige nombre y etapa.
 */
export function validarDatosOportunidad(body: unknown, parcial: boolean): Partial<DatosOportunidad> {
  const b = objeto(body);
  const d: Partial<DatosOportunidad> = {};

  if ('nombre' in b || !parcial) {
    const nombre = textoOpcional(b.nombre, 160, 'El nombre');
    if (!nombre) throw new ErrorCrm('datos', 'Escribí un nombre para la oportunidad.');
    d.nombre = nombre;
  }
  if ('etapa_id' in b || !parcial) {
    if (!esUuid(b.etapa_id)) throw new ErrorCrm('datos', 'Elegí la etapa.');
    d.etapa_id = b.etapa_id;
  }
  if ('contacto_id' in b) d.contacto_id = idOpcional(b.contacto_id, 'El contacto');
  if ('responsable_id' in b) d.responsable_id = idOpcional(b.responsable_id, 'El responsable');
  if ('valor' in b) {
    const v = b.valor;
    if (v === null || v === undefined || v === '') d.valor = null;
    else {
      const n = typeof v === 'number' ? v : Number(String(v).replace(/[\s,]/g, ''));
      if (!Number.isFinite(n) || n < 0 || n > 1e12) throw new ErrorCrm('datos', 'El valor tiene que ser un número positivo.');
      d.valor = Math.round(n * 100) / 100;
    }
  }
  if ('moneda' in b || !parcial) {
    const m = typeof b.moneda === 'string' && b.moneda ? b.moneda.toUpperCase() : 'USD';
    if (!(MONEDAS as readonly string[]).includes(m)) throw new ErrorCrm('datos', 'Moneda no válida.');
    d.moneda = m;
  }
  if ('cierre_estimado' in b) {
    const c = b.cierre_estimado;
    if (c === null || c === undefined || c === '') d.cierre_estimado = null;
    else if (typeof c !== 'string' || !FECHA.test(c) || Number.isNaN(Date.parse(c))) throw new ErrorCrm('datos', 'La fecha de cierre no es válida.');
    else d.cierre_estimado = c;
  }
  if ('notas' in b) d.notas = textoOpcional(b.notas, 4000, 'Las notas');
  if ('motivo_perdida' in b) d.motivo_perdida = textoOpcional(b.motivo_perdida, 500, 'El motivo');
  return d;
}

export interface DatosMovimiento {
  etapa_id: string;
  anterior_id: string | null;
  siguiente_id: string | null;
  motivo_perdida: string | null;
}

export function validarMovimiento(body: unknown): DatosMovimiento {
  const b = objeto(body);
  if (!esUuid(b.etapa_id)) throw new ErrorCrm('datos', 'Falta la etapa de destino.');
  return {
    etapa_id: b.etapa_id,
    anterior_id: idOpcional(b.anterior_id, 'La posición'),
    siguiente_id: idOpcional(b.siguiente_id, 'La posición'),
    motivo_perdida: textoOpcional(b.motivo_perdida, 500, 'El motivo'),
  };
}

const TIPOS: TipoEtapa[] = ['abierta', 'ganada', 'perdida'];

/** Ajustes del pipeline: nombre, etapas en orden y etapas a borrar. */
export function validarAjustesPipeline(body: unknown): AjustesPipeline {
  const b = objeto(body);
  const nombre = textoOpcional(b.nombre, 80, 'El nombre del pipeline');
  if (!nombre) throw new ErrorCrm('datos', 'Escribí el nombre del pipeline.');
  if (!Array.isArray(b.etapas) || b.etapas.length === 0) throw new ErrorCrm('datos', 'El pipeline necesita al menos una etapa.');
  if (b.etapas.length > 20) throw new ErrorCrm('datos', 'Máximo 20 etapas por pipeline.');

  const vistos = new Set<string>();
  const etapas: EtapaAjuste[] = b.etapas.map((x: unknown, i: number) => {
    const e = objeto(x);
    const n = textoOpcional(e.nombre, 60, `El nombre de la etapa ${i + 1}`);
    if (!n) throw new ErrorCrm('datos', `La etapa ${i + 1} no tiene nombre.`);
    const clave = n.toLowerCase();
    if (vistos.has(clave)) throw new ErrorCrm('datos', `Hay dos etapas que se llaman «${n}».`);
    vistos.add(clave);
    if (!TIPOS.includes(e.tipo as TipoEtapa)) throw new ErrorCrm('datos', `Elegí el tipo de la etapa «${n}».`);
    if (!colorValido(e.color as string)) throw new ErrorCrm('datos', `Elegí un color para la etapa «${n}».`);
    const id = e.id === undefined || e.id === null || e.id === '' ? undefined : e.id;
    if (id !== undefined && !esUuid(id)) throw new ErrorCrm('datos', 'Etapa no válida.');
    return { ...(id ? { id } : {}), nombre: n, color: (e.color as string).toUpperCase(), tipo: e.tipo as TipoEtapa };
  });

  if (!etapas.some((e) => e.tipo === 'abierta')) {
    throw new ErrorCrm('datos', 'Dejá al menos una etapa «En proceso»: ahí entran las oportunidades nuevas.');
  }

  const borrar = Array.isArray(b.borrar) ? b.borrar : [];
  if (!borrar.every(esUuid)) throw new ErrorCrm('datos', 'Etapa a borrar no válida.');
  if (borrar.some((id) => etapas.some((e) => e.id === id))) throw new ErrorCrm('datos', 'Una etapa no se puede guardar y borrar a la vez.');
  return { nombre, etapas, borrar: borrar as string[] };
}
