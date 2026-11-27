// Reglas de las plantillas (correo y WhatsApp). Lógica pura: la usan las rutas de /api/plantillas
// para validar y el editor del panel para avisar antes de guardar.

export type CategoriaPlantilla = 'huesped' | 'prospeccion' | 'general' | 'equipo';

export const CATEGORIAS_PLANTILLA: { id: CategoriaPlantilla; label: string }[] = [
  { id: 'huesped', label: 'Huéspedes' },
  { id: 'prospeccion', label: 'Prospección' },
  { id: 'general', label: 'General' },
  { id: 'equipo', label: 'Equipo' },
];

export const IDIOMAS_PLANTILLA: { id: string; label: string }[] = [
  { id: 'en', label: 'Inglés' },
  { id: 'es', label: 'Español' },
];

export interface DatosPlantillaCorreo {
  nombre: string;
  categoria: CategoriaPlantilla;
  idioma: string;
  asunto: string | null;
  cuerpo: string;
}

/** Valida y limpia lo que llega del editor. Devuelve el error en palabras o los datos. */
export function validarPlantillaCorreo(e: Record<string, unknown>): { ok: true; datos: DatosPlantillaCorreo } | { ok: false; error: string } {
  const nombre = String(e.nombre ?? '').trim();
  if (nombre.length < 2) return { ok: false, error: 'Ponele un nombre a la plantilla.' };
  if (nombre.length > 120) return { ok: false, error: 'El nombre no puede pasar de 120 caracteres.' };
  const categoria = String(e.categoria ?? 'general') as CategoriaPlantilla;
  if (!CATEGORIAS_PLANTILLA.some((c) => c.id === categoria)) return { ok: false, error: 'La categoría no es válida.' };
  const idioma = String(e.idioma ?? 'en').trim().toLowerCase().slice(0, 5) || 'en';
  const asuntoTexto = String(e.asunto ?? '').trim();
  if (asuntoTexto.length > 998) return { ok: false, error: 'El asunto es demasiado largo.' };
  const cuerpo = String(e.cuerpo ?? '');
  if (!cuerpo.trim()) return { ok: false, error: 'El correo está vacío: escribí el HTML.' };
  if (cuerpo.length > 500_000) return { ok: false, error: 'El HTML es demasiado grande (máximo 500 KB).' };
  return { ok: true, datos: { nombre, categoria, idioma, asunto: asuntoTexto || null, cuerpo } };
}

/** "Correo 1 · Presentación" → "Correo 1 · Presentación (copia)", sin repetir nombres. */
export function nombreCopia(nombre: string, existentes: string[]): string {
  const base = `${nombre.replace(/\s*\(copia(?: \d+)?\)$/, '')} (copia)`;
  if (!existentes.includes(base)) return base;
  for (let i = 2; i < 100; i++) {
    const n = base.replace(/\(copia\)$/, `(copia ${i})`);
    if (!existentes.includes(n)) return n;
  }
  return `${base} ${Date.now()}`;
}

// ── WhatsApp (reglas de Meta, como en el panel de EcoViva) ───────

const VARIABLE = /\{\{\s*(\d+)\s*\}\}/g;
export const MAX_CUERPO_WA = 1024;
export const MAX_CORTO_WA = 60;

/** "Recordatorio de llegada" → "recordatorio_de_llegada" (lo que exige Meta). */
export function nombreMeta(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .replace(/^[0-9_]+/, '')
    .slice(0, 60);
}

function numerosDe(texto: string): number[] {
  return [...texto.matchAll(VARIABLE)].map((m) => Number(m[1]));
}

/** Cuántos datos ({{1}}, {{2}}…) lleva el texto: el número más alto. */
export function cantidadDatos(texto: string): number {
  return numerosDe(texto).reduce((a, b) => Math.max(a, b), 0);
}

export interface BorradorWhatsApp {
  nombre: string;
  categoria: 'MARKETING' | 'UTILITY';
  idioma: string;
  encabezado: string;
  cuerpo: string;
  ejemplos: string[];
  pie: string;
}

export interface RevisionWhatsApp {
  nombre: string | null;
  cuerpo: string | null;
  ejemplos: (string | null)[];
  encabezado: string | null;
  pie: string | null;
  valida: boolean;
}

export function revisarPlantillaWhatsApp(b: BorradorWhatsApp, existentes: { nombre: string; idioma: string }[] = []): RevisionWhatsApp {
  const meta = nombreMeta(b.nombre);
  let nombre: string | null = null;
  if (meta.length < 3) nombre = b.nombre.trim() ? 'Usá al menos 3 letras o números.' : 'Ponele un nombre a la plantilla.';
  else if (existentes.some((p) => p.nombre === meta && p.idioma === b.idioma)) nombre = `Ya hay una plantilla «${meta}» en ese idioma: usá otro nombre.`;

  const c = b.cuerpo.trim();
  const n = cantidadDatos(c);
  let cuerpo: string | null = null;
  if (!c) cuerpo = 'Escribí el mensaje.';
  else if (c.length > MAX_CUERPO_WA) cuerpo = `El mensaje no puede pasar de ${MAX_CUERPO_WA} caracteres.`;
  else if (/\{\{(?!\s*[1-9]\d*\s*\}\})/.test(c)) cuerpo = 'Los datos se escriben {{1}}, {{2}}…';
  else {
    const nums = numerosDe(c);
    const falta = Array.from({ length: n }, (_, i) => i + 1).find((i) => !nums.includes(i));
    if (falta) cuerpo = `Los datos van en orden: falta {{${falta}}}.`;
    else if (/^\s*\{\{/.test(c)) cuerpo = 'No puede empezar con un dato: escribí algo antes, como «Hola {{1}}».';
    else if (/\{\{\s*\d+\s*\}\}\s*\{\{/.test(c)) cuerpo = 'Dos datos no pueden ir pegados: separalos con texto.';
    else if (/\}\}\s*[.!?…]?\s*$/.test(c)) cuerpo = 'No puede terminar con un dato: agregá unas palabras después.';
  }
  const ejemplos = Array.from({ length: n }, (_, i) => ((b.ejemplos[i] ?? '').trim() ? null : 'Escribí un ejemplo.'));
  const h = b.encabezado.trim();
  const encabezado = h.length > MAX_CORTO_WA ? `Máximo ${MAX_CORTO_WA} caracteres.` : /\{\{/.test(h) ? 'El título no puede llevar datos.' : null;
  const f = b.pie.trim();
  const pie = f.length > MAX_CORTO_WA ? `Máximo ${MAX_CORTO_WA} caracteres.` : /\{\{/.test(f) ? 'El pie no puede llevar datos.' : null;
  return { nombre, cuerpo, ejemplos, encabezado, pie, valida: !nombre && !cuerpo && ejemplos.every((e) => !e) && !encabezado && !pie };
}

/** Los componentes que pide Meta (POST /v1/whatsapp/templates de Zernio). */
export function componentesWhatsApp(b: BorradorWhatsApp): Record<string, unknown>[] {
  const cuerpo = b.cuerpo.trim();
  const n = cantidadDatos(cuerpo);
  const componentes: Record<string, unknown>[] = [];
  if (b.encabezado.trim()) componentes.push({ type: 'HEADER', format: 'TEXT', text: b.encabezado.trim() });
  componentes.push({
    type: 'BODY',
    text: cuerpo,
    ...(n ? { example: { body_text: [Array.from({ length: n }, (_, i) => (b.ejemplos[i] ?? '').trim())] } } : {}),
  });
  if (b.pie.trim()) componentes.push({ type: 'FOOTER', text: b.pie.trim() });
  return componentes;
}
