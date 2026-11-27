// Plantillas de WhatsApp aprobadas por Meta (las guarda Zernio en la cuenta de WhatsApp).
// Son la única forma de escribirle a alguien que nunca escribió o cuyo último mensaje tiene
// más de 24 horas. Esta parte es pura (leer la forma de Meta, contar variables y armar el
// texto que le llega a la persona); el listado y el envío están en enviar.ts.

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Obj = Record<string, any>;

export interface PlantillaWhatsapp {
  id: string;
  nombre: string;
  idioma: string;
  categoria: string;
  /** APPROVED, PENDING, REJECTED, PAUSED… (los de Meta). */
  estado: string;
  encabezado: string | null;
  cuerpo: string;
  pie: string | null;
  botones: string[];
  /** Cuántos datos hay que llenar ({{1}}, {{2}}…): encabezado de texto y cuerpo. */
  variables: number;
}

const VARIABLE = /\{\{\s*(\d+)\s*\}\}/g;

export function contarVariables(texto: string): number {
  let max = 0;
  for (const m of texto.matchAll(VARIABLE)) max = Math.max(max, Number(m[1]));
  return max;
}

/** Plantilla de Meta (componentes HEADER/BODY/FOOTER/BUTTONS) a lo que usa el panel. */
export function leerPlantilla(t: Obj): PlantillaWhatsapp {
  const comps: Obj[] = Array.isArray(t.components) ? t.components : [];
  const de = (tipo: string) => comps.find((c) => String(c.type ?? '').toUpperCase() === tipo);
  const header = de('HEADER');
  const body = de('BODY');
  const footer = de('FOOTER');
  const botones = (de('BUTTONS')?.buttons ?? []) as Obj[];
  const encabezado = header && String(header.format ?? 'TEXT').toUpperCase() === 'TEXT' ? String(header.text ?? '') || null : null;
  const cuerpo = String(body?.text ?? '');
  return {
    id: String(t.id ?? ''),
    nombre: String(t.name ?? ''),
    idioma: String(t.language ?? ''),
    categoria: String(t.category ?? ''),
    estado: String(t.status ?? '').toUpperCase(),
    encabezado,
    cuerpo,
    pie: footer ? String(footer.text ?? '') || null : null,
    botones: botones.map((b) => String(b.text ?? '')).filter(Boolean),
    variables: contarVariables(cuerpo) + (encabezado ? contarVariables(encabezado) : 0),
  };
}

/** El texto tal como le llega a la persona, para el historial. */
export function textoConVariables(p: Pick<PlantillaWhatsapp, 'encabezado' | 'cuerpo'>, parametros: string[]): string {
  const nh = p.encabezado ? contarVariables(p.encabezado) : 0;
  const llenar = (t: string, desde: number) => t.replace(VARIABLE, (_, i) => parametros[desde + Number(i) - 1] ?? `{{${i}}}`);
  return [p.encabezado ? llenar(p.encabezado, 0) : null, llenar(p.cuerpo, nh)].filter(Boolean).join('\n\n');
}

/** Aprobadas primero, después en revisión; dentro, por nombre. */
export function ordenarPlantillas(lista: PlantillaWhatsapp[]): PlantillaWhatsapp[] {
  const orden: Record<string, number> = { APPROVED: 0, PENDING: 1, IN_APPEAL: 1, PAUSED: 2, REJECTED: 3 };
  return [...lista].sort((a, b) => (orden[a.estado] ?? 4) - (orden[b.estado] ?? 4) || a.nombre.localeCompare(b.nombre));
}
