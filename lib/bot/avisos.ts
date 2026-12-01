// Avisos al equipo cuando el asistente pasa una conversación (lógica pura, sin red ni base).
//
// El 30 de noviembre el bot le dijo a Jeff (agencia, urgente) y a Thomas que el Departamento
// de Ventas los contactaba, y nadie se enteró: solo sonaba la campana del panel. Ahora, además,
// le llega un WhatsApp a quien el lodge elija en /bot → Ajustes. WhatsApp solo deja escribirle
// primero a alguien con una plantilla aprobada por Meta: aviso_equipo_asistente, en la línea del
// lodge (se creó el 2026-12-01; el texto está en scripts/ y en la doc de /bot).

import { normalizarTelefono } from '@/lib/crm/contactos';

export const PLANTILLA_AVISO_EQUIPO = { nombre: 'aviso_equipo_asistente', idioma: 'es', variables: 4 } as const;

/** Texto de la plantilla (como se mandó a Meta), para mostrarlo en el panel. */
export const TEXTO_PLANTILLA_AVISO =
  'Aviso del asistente de Natural Lodge: {{1}} necesita al equipo por {{2}}.\n\nMotivo: {{3}}\n\nConversación en el panel: {{4}}\n\nPueden contestarle desde la app de WhatsApp del lodge o desde el panel.';

/** Meta rechaza valores con saltos de línea, tabs o más de 4 espacios seguidos, y vacíos. */
export function limpiarParametro(texto: string, max: number): string {
  const t = String(texto ?? '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!t) return '-';
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t;
}

export interface DatosAviso {
  nombre: string;
  telefono: string | null;
  /** "WhatsApp", "Instagram"… */
  canal: string;
  motivo: string;
  resumen: string;
  urgente: boolean;
  /** Enlace absoluto a la conversación en el panel. */
  enlace: string;
}

/** Los cuatro valores de la plantilla: quién, canal, motivo (con el resumen) y enlace. */
export function parametrosAvisoEquipo(a: DatosAviso): string[] {
  const quien = a.telefono ? `${a.nombre} (${a.telefono})` : a.nombre;
  const motivo = `${a.urgente ? 'URGENTE. ' : ''}${a.motivo.replace(/\.\s*$/, '')}.${a.resumen.trim() ? ` ${a.resumen}` : ''}`;
  return [limpiarParametro(quien, 120), limpiarParametro(a.canal, 30), limpiarParametro(motivo, 600), limpiarParametro(a.enlace, 200)];
}

/** Teléfonos a los que mandar el aviso: normalizados, sin repetir y nunca el del propio contacto. */
export function telefonosParaAvisar(configurados: string[], telefonoContacto: string | null): string[] {
  const propio = normalizarTelefono(telefonoContacto);
  const vistos = new Set<string>();
  for (const t of configurados) {
    const n = normalizarTelefono(t);
    if (n && n !== propio && /^\+\d{8,15}$/.test(n)) vistos.add(n);
  }
  return [...vistos];
}

/**
 * Teléfonos del equipo: sus mensajes a la línea del lodge son coordinación interna y el bot no
 * les contesta. Los marcados "para probar" en /bot → Ajustes sí reciben respuesta, como un huésped.
 */
export function numerosDelEquipo(equipo: (string | null)[], avisos: string[], prueba: string[]): Set<string> {
  const dePrueba = new Set(prueba.map((t) => normalizarTelefono(t)).filter(Boolean));
  const numeros = new Set<string>();
  for (const t of [...equipo, ...avisos]) {
    const n = normalizarTelefono(t);
    if (n && !dePrueba.has(n)) numeros.add(n);
  }
  return numeros;
}
