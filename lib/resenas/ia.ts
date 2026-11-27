import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { anthropic, ANTHROPIC_MODEL } from '@/lib/anthropic';
import type { AjustesResenasIa } from '@/lib/ajustes';
import { estrellasEfectivas, NOMBRE_RED_RESENA, type Resena } from './mapeo';

// IA de reseñas: Claude redacta una respuesta cálida y concreta, en el idioma de la reseña,
// con los datos reales del lodge (la sección "INFO DEL LODGE" del prompt del asistente de
// soporte, en nlcn_agent_prompts) y la voz del lodge. Lo que decide si se publica sola o
// queda como borrador es `decidirRespuestaIa` (ajuste resenas_ia).
//
// Las partes puras (datos del lodge, prompt, decisión, firma) se prueban en ia.test.ts.

/** Nunca se publica sola una reseña de menos estrellas que esto, aunque el ajuste diga otra cosa. */
export const PISO_AUTO = 4;

export type DecisionIa = 'nada' | 'borrador' | 'auto';

/**
 * Qué hace la IA con una reseña nueva sin respuesta: nada (apagada), borrador para que el
 * equipo lo apruebe, o publicar sola (modo auto y estrellas ≥ mínimo; las bajas, nunca).
 */
export function decidirRespuestaIa(ajustes: Pick<AjustesResenasIa, 'activa' | 'modo' | 'minimo_estrellas_auto'>, estrellas: number | null): DecisionIa {
  if (!ajustes.activa) return 'nada';
  if (ajustes.modo !== 'auto' || estrellas === null) return 'borrador';
  const minimo = Math.max(PISO_AUTO, Math.min(5, Math.round(Number(ajustes.minimo_estrellas_auto) || 5)));
  return estrellas >= minimo ? 'auto' : 'borrador';
}

const DATOS_BASE = `UBICACIÓN: Refugio de Vida Silvestre Caño Negro, entre Los Chiles y Upala, zona norte de Costa Rica. Sitio Ramsar y Reserva de Biosfera UNESCO. Lodge familiar, de naturaleza.
TOURS: avistamiento de aves y paseos en bote por los humedales.
RESTAURANTE GREEN HOUSE: cocina local e internacional.`;

/**
 * Los datos del lodge que puede usar la IA: la sección "INFO DEL LODGE" del prompt del
 * asistente, SIN el bloque de WiFi (contraseñas) ni líneas que parezcan credenciales.
 */
export function datosDelLodge(systemPrompt: string | null | undefined): string {
  const lineas = String(systemPrompt ?? '').split(/\r?\n/);
  const inicio = lineas.findIndex((l) => /INFO DEL LODGE/i.test(l));
  if (inicio < 0) return DATOS_BASE;
  const salida: string[] = [];
  let i = inicio + 1;
  if (/^[═=]{3,}/.test(lineas[i] ?? '')) i++;
  let enWifi = false;
  for (; i < lineas.length; i++) {
    const l = lineas[i];
    if (/^[═=]{3,}/.test(l.trim())) break;
    if (/^WIFI\b/.test(l.trim())) {
      enWifi = true;
      continue;
    }
    if (enWifi) {
      if (!l.trim()) enWifi = false;
      continue;
    }
    if (/contraseñ|password|clave:/i.test(l) || /^-\s*\S+\s*\/\s*\S+$/.test(l.trim())) continue;
    salida.push(l);
  }
  const texto = salida.join('\n').replace(/\n{3,}/g, '\n\n').trim();
  return texto || DATOS_BASE;
}

/** Agrega la firma una sola vez al final. */
export function agregarFirma(texto: string, firma: string | null | undefined): string {
  const t = texto.trim();
  const f = String(firma ?? '').trim();
  if (!f) return t;
  if (t.endsWith(f)) return t;
  return `${t}\n\n${f}`;
}

export interface PromptResena {
  system: string;
  usuario: string;
}

/** El prompt para redactar la respuesta a una reseña (puro). */
export function construirPromptResena(o: {
  resena: Pick<Resena, 'plataforma' | 'autor' | 'calificacion' | 'texto' | 'publicada_at' | 'datos'>;
  datosLodge: string;
  instrucciones?: string | null;
}): PromptResena {
  const estrellas = estrellasEfectivas(o.resena);
  const baja = estrellas !== null && estrellas <= 3;
  const reglas = [
    'Respondés reseñas públicas de Natural Lodge Caño Negro en nombre del equipo del lodge. La respuesta se publica tal cual en Google o Facebook, a la vista de futuros huéspedes.',
    '',
    'CÓMO RESPONDÉS',
    '- En el MISMO idioma de la reseña (español, inglés, alemán, francés…). Si la reseña no tiene texto, en español.',
    '- En español, trato de usted, cálido y cercano, sin frases de plantilla ("Estimado cliente", "Quedamos atentos", "No dude en contactarnos").',
    '- Concreto: nombrá una o dos cosas que la persona mencionó (el tour en bote, las aves, el guía por su nombre si lo dio, la comida, la habitación). Si suma, agregá un dato real del lodge relacionado.',
    '- Corto: de 2 a 4 oraciones (40 a 90 palabras). Sin listas, sin hashtags, como mucho un emoji y solo si la reseña los usa.',
    '- Empezá saludando por el primer nombre, si parece un nombre real, con el saludo natural de ese idioma ("Hola Ana", "Hi Karon", "Hallo Nicole"). Nunca abras con una fórmula de despedida.',
    '- Variá las frases: no repitas la misma expresión de agradecimiento o alegría dos veces.',
    '- No firmes ni te despidas con el nombre del lodge: la firma se agrega sola.',
    '- Nunca inventes datos, precios, promociones, nombres del personal ni compensaciones. Usá solo los datos del lodge de abajo y lo que dice la reseña.',
    '- No compartas teléfonos, correos ni contraseñas.',
    baja
      ? '- Esta reseña es negativa o tibia: agradecé que se tomara el tiempo, pedí disculpas de forma sincera y específica por lo que no salió bien (sin excusas ni culpar a nadie), contá que el equipo lo toma en cuenta y ofrecé conversarlo por mensaje privado. No discutas ni contradigas a la persona en público.'
      : '- Si la reseña es positiva: agradecé con calidez y, si cabe, invitá a volver (por ejemplo, en otra temporada de aves).',
    '',
    'DATOS DEL LODGE (para no inventar; no los recites)',
    o.datosLodge,
  ];
  if (o.instrucciones?.trim()) reglas.push('', 'INDICACIONES DEL EQUIPO (tienen prioridad sobre el tono, nunca sobre los datos)', o.instrucciones.trim());
  reglas.push('', 'Devolvé un JSON con "respuesta" (el texto a publicar) e "idioma" (código ISO de dos letras del idioma de la respuesta).');

  const usuario = JSON.stringify(
    {
      red: NOMBRE_RED_RESENA[o.resena.plataforma] ?? o.resena.plataforma,
      estrellas: o.resena.calificacion,
      recomienda: o.resena.datos?.recomendacion === 'positive' ? true : o.resena.datos?.recomendacion === 'negative' ? false : null,
      autor: o.resena.autor ?? null,
      fecha: o.resena.publicada_at ? o.resena.publicada_at.slice(0, 10) : null,
      resena: o.resena.texto ?? '(sin texto, solo la calificación)',
    },
    null,
    2,
  );
  return { system: reglas.join('\n'), usuario };
}

const SCHEMA = {
  type: 'object',
  properties: {
    respuesta: { type: 'string' },
    idioma: { type: 'string' },
  },
  required: ['respuesta', 'idioma'],
  additionalProperties: false,
} as const;

/** El prompt del asistente con los datos del lodge (soporte o, si no, ventas). */
export async function leerDatosLodge(db: SupabaseClient): Promise<string> {
  const { data, error } = await db.from('nlcn_agent_prompts').select('agent_key, system_prompt').in('agent_key', ['soporte', 'ventas']);
  if (error) console.error('resenas: no se pudo leer el prompt del lodge', error);
  const filas = (data ?? []) as { agent_key: string; system_prompt: string }[];
  const prompt = filas.find((f) => f.agent_key === 'soporte')?.system_prompt ?? filas.find((f) => f.agent_key === 'ventas')?.system_prompt ?? null;
  return datosDelLodge(prompt);
}

/** Claude redacta la respuesta (con la firma al final). Lanza si la IA no devuelve nada. */
export async function redactarRespuestaResena(
  db: SupabaseClient,
  resena: Pick<Resena, 'plataforma' | 'autor' | 'calificacion' | 'texto' | 'publicada_at' | 'datos'>,
  ajustes: Pick<AjustesResenasIa, 'instrucciones' | 'firma'>,
): Promise<{ respuesta: string; idioma: string }> {
  const datosLodge = await leerDatosLodge(db);
  const p = construirPromptResena({ resena, datosLodge, instrucciones: ajustes.instrucciones });
  const res = await anthropic.messages.create({
    model: ANTHROPIC_MODEL,
    max_tokens: 4096,
    system: p.system,
    output_config: { effort: 'low', format: { type: 'json_schema', schema: SCHEMA } },
    messages: [{ role: 'user', content: p.usuario }],
  });
  if (res.stop_reason === 'refusal') throw new Error('La IA no quiso redactar esta respuesta. Escribila a mano.');
  const bloque = res.content.find((b) => b.type === 'text');
  if (!bloque || bloque.type !== 'text') throw new Error('La IA devolvió una respuesta vacía.');
  const bruto = JSON.parse(bloque.text) as { respuesta?: string; idioma?: string };
  const texto = String(bruto.respuesta ?? '').trim();
  if (!texto) throw new Error('La IA devolvió una respuesta vacía.');
  return { respuesta: agregarFirma(texto, ajustes.firma), idioma: String(bruto.idioma ?? '').slice(0, 5) || 'es' };
}
