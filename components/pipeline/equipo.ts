import type { PersonaEquipo } from '@/lib/pipeline/tipos';

// Cómo se muestra a cada persona del equipo en los selectores y las tarjetas.

/** Nombre para los selectores; si dos personas se llaman igual, se distingue por el correo. */
export function nombresEquipo(personas: PersonaEquipo[]): Map<string, string> {
  const veces = new Map<string, number>();
  for (const p of personas) veces.set(p.nombre, (veces.get(p.nombre) ?? 0) + 1);
  return new Map(
    personas.map((p) => [p.id, (veces.get(p.nombre) ?? 0) > 1 && p.email ? `${p.nombre} (${p.email.split('@')[0]})` : p.nombre]),
  );
}

/** "Jessica Garcia" → "JG". */
export function inicialesPersona(nombre: string): string {
  const partes = nombre.trim().split(/\s+/).filter(Boolean);
  return ((partes[0]?.[0] ?? '') + (partes.length > 1 ? partes[partes.length - 1][0] : '')).toUpperCase() || '?';
}

/** La persona del equipo que está usando el panel (por su correo), si está en la lista. */
export function personaDeCorreo(personas: PersonaEquipo[], email: string): PersonaEquipo | null {
  const e = email.trim().toLowerCase();
  return (e && personas.find((p) => (p.email ?? '').toLowerCase() === e)) || null;
}
