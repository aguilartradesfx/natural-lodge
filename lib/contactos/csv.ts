// Exportación de contactos a CSV para Excel. Lógica pura (se prueba con vitest).

import type { CampoPersonalizado, Contacto } from '@/lib/crm/tipos';
import { ORIGENES, TIPOS_CONTACTO } from '@/lib/crm/tipos';

const TIPO_TXT = Object.fromEntries(TIPOS_CONTACTO.map((t) => [t.id, t.label])) as Record<string, string>;

/**
 * Una celda de CSV. Lo que empieza con = + - @ se antepone con ' para que Excel no lo
 * ejecute como fórmula (datos importados o escritos por terceros: =HYPERLINK…); de
 * paso Excel deja de comerse el "+" de los teléfonos.
 */
export function celdaCsv(v: unknown): string {
  let t = v === null || v === undefined ? '' : Array.isArray(v) ? v.join('; ') : typeof v === 'object' ? JSON.stringify(v) : String(v);
  if (/^[=+\-@\t\r]/.test(t)) t = `'${t}`;
  return /[",\n\r;]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
}

export type FilaCsv = Pick<
  Contacto,
  | 'nombre'
  | 'apellidos'
  | 'telefono'
  | 'email'
  | 'empresa'
  | 'tipo'
  | 'idioma'
  | 'pais'
  | 'ciudad'
  | 'origen'
  | 'etiquetas'
  | 'responsable_id'
  | 'dnd'
  | 'campos'
  | 'created_at'
  | 'ultimo_contacto_at'
>;

/** El CSV completo, con BOM (Excel reconoce los acentos) y saltos de línea \r\n. */
export function csvContactos(
  filas: FilaCsv[],
  equipo: Map<string, string>,
  campos: Pick<CampoPersonalizado, 'clave' | 'nombre'>[] = [],
): string {
  const cabecera = [
    'Nombre',
    'Apellidos',
    'Teléfono',
    'Correo',
    'Empresa',
    'Tipo',
    'Idioma',
    'País',
    'Ciudad',
    'Origen',
    'Etiquetas',
    'Responsable',
    'No contactar',
    'Creado',
    'Último contacto',
    ...campos.map((c) => c.nombre),
  ];
  const lineas = filas.map((c) =>
    [
      c.nombre,
      c.apellidos,
      c.telefono,
      c.email,
      c.empresa,
      TIPO_TXT[c.tipo] ?? c.tipo,
      c.idioma,
      c.pais,
      c.ciudad,
      ORIGENES[c.origen] ?? c.origen,
      c.etiquetas ?? [],
      c.responsable_id ? (equipo.get(c.responsable_id) ?? '') : '',
      c.dnd ? 'Sí' : '',
      c.created_at,
      c.ultimo_contacto_at,
      ...campos.map((d) => (c.campos ?? {})[d.clave]),
    ]
      .map(celdaCsv)
      .join(','),
  );
  return '﻿' + [cabecera.map(celdaCsv).join(','), ...lineas].join('\r\n');
}

/** "contactos-natural-lodge-2026-11-11.csv" con la fecha de Costa Rica. */
export function nombreArchivoCsv(ahora = new Date()): string {
  const dia = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Costa_Rica' }).format(ahora);
  return `contactos-natural-lodge-${dia}.csv`;
}
