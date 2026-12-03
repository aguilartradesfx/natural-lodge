// Avisos al equipo cuando el asistente pasa una conversación (lógica pura, sin red ni base).
//
// El 30 de noviembre el bot le dijo a Jeff (agencia, urgente) y a Thomas que el Departamento
// de Ventas los contactaba, y nadie se enteró: solo sonaba la campana del panel. Ahora, además,
// le llega un WhatsApp a quien el lodge elija en Sistema → Avisos (/avisos): las personas de
// Usuarios con "Recibe los avisos" y los números sueltos que agreguen ahí con un nombre
// (Recepción, un celular de guardia…). WhatsApp solo deja escribirle primero a alguien con una
// plantilla aprobada por Meta: aviso_equipo_asistente, en la línea del lodge (se creó el
// 2026-12-01 y Meta la aprobó como MARKETING).

import { ErrorCrm, normalizarEmail, normalizarTelefono } from '@/lib/crm/contactos';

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

/** Un número que recibe avisos sin ser una persona de Usuarios (ajuste avisos_equipo.numeros). */
export interface NumeroAviso {
  id: string;
  /** Cómo lo reconoce el equipo: "Recepción", "Celular de guardia"… */
  nombre: string;
  /** E.164. */
  telefono: string;
  /** Apagado: queda en la lista pero no recibe avisos. */
  activo: boolean;
}

/** Lo que hace falta de una persona de Usuarios para saber si le llega el aviso. */
export interface PersonaAviso {
  telefono: string | null;
  email: string | null;
  activo: boolean;
  recibe_avisos: boolean;
}

export const MAXIMO_NUMEROS_AVISO = 20;

/**
 * A quién le llega el aviso: personas activas de Usuarios con "Recibe los avisos" (WhatsApp si
 * tienen teléfono, correo si tienen correo) y los números agregados que estén encendidos.
 * Sin repetir: un número que está en los dos lados recibe un solo aviso.
 */
export function destinatariosAviso(equipo: PersonaAviso[], numeros: NumeroAviso[]): { telefonos: string[]; correos: string[] } {
  const telefonos = new Set<string>();
  const correos = new Set<string>();
  for (const p of equipo) {
    if (!p.activo || !p.recibe_avisos) continue;
    const t = normalizarTelefono(p.telefono);
    if (t) telefonos.add(t);
    const e = normalizarEmail(p.email);
    if (e) correos.add(e);
  }
  for (const n of numeros) {
    if (n.activo === false) continue;
    const t = normalizarTelefono(n.telefono);
    if (t) telefonos.add(t);
  }
  return { telefonos: [...telefonos], correos: [...correos] };
}

function idNuevo(): string {
  return globalThis.crypto?.randomUUID?.() ?? `n-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/** Valida la lista que se guarda desde /avisos. Lanza ErrorCrm('datos') con un mensaje para el equipo. */
export function validarNumerosAviso(valor: unknown): NumeroAviso[] {
  if (!Array.isArray(valor)) throw new ErrorCrm('datos', 'La lista de números no es válida.');
  if (valor.length > MAXIMO_NUMEROS_AVISO) throw new ErrorCrm('datos', `Se pueden agregar hasta ${MAXIMO_NUMEROS_AVISO} números.`);
  const vistos = new Set<string>();
  return valor.map((crudo) => {
    const x = (crudo && typeof crudo === 'object' ? crudo : {}) as Record<string, unknown>;
    const nombre = String(x.nombre ?? '').replace(/\s+/g, ' ').trim();
    if (!nombre) throw new ErrorCrm('datos', 'Cada número necesita un nombre (por ejemplo, Recepción).');
    if (nombre.length > 60) throw new ErrorCrm('datos', `El nombre «${nombre.slice(0, 20)}…» es muy largo (máximo 60 letras).`);
    const telefono = normalizarTelefono(String(x.telefono ?? ''));
    if (!telefono || !/^\+\d{8,15}$/.test(telefono)) {
      throw new ErrorCrm('datos', `El teléfono de «${nombre}» no es válido. Escribilo con el código de país, por ejemplo +506 8888 8888.`);
    }
    if (vistos.has(telefono)) throw new ErrorCrm('datos', `El número de «${nombre}» está repetido en la lista.`);
    vistos.add(telefono);
    const id = typeof x.id === 'string' && /^[\w-]{1,64}$/.test(x.id) ? x.id : idNuevo();
    return { id, nombre, telefono, activo: x.activo !== false };
  });
}
