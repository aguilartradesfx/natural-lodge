// Arma un correo a partir de una plantilla y los datos de un contacto: asunto y HTML con las
// variables llenas y, en prospección, el pie de baja si la plantilla no lo trae. Lógica pura:
// el motor la usa para enviar y la vista previa para mostrar exactamente lo mismo.

import { agregarPieBaja, renderizar, tieneEnlaceBaja, type FuentesVariables } from './variables';

export interface PlantillaCorreo {
  id: string;
  nombre: string;
  asunto: string | null;
  cuerpo: string;
  categoria: string;
  idioma: string;
}

export interface CorreoArmado {
  /** Vacío si la plantilla no tiene asunto (entonces no se envía). */
  asunto: string;
  html: string;
  faltantes: string[];
  /** Se agregó el pie de baja porque la plantilla de prospección no lo traía. */
  pieAgregado: boolean;
}

export function armarCorreo(p: PlantillaCorreo, f: FuentesVariables): CorreoArmado {
  const fuentes = { ...f, idioma: p.idioma || f.idioma || 'en' };
  const asunto = renderizar(p.asunto ?? '', fuentes);
  const cuerpo = renderizar(p.cuerpo ?? '', fuentes, { html: true });
  let html = cuerpo.texto;
  let pieAgregado = false;
  if (p.categoria === 'prospeccion' && !tieneEnlaceBaja(p.cuerpo ?? '') && f.enlaceBaja) {
    html = agregarPieBaja(html, f.enlaceBaja);
    pieAgregado = true;
  }
  return {
    asunto: asunto.texto.replace(/\s+/g, ' ').trim(),
    html,
    faltantes: [...new Set([...asunto.faltantes, ...cuerpo.faltantes])],
    pieAgregado,
  };
}
