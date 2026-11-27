import 'server-only';
import { anthropic, ANTHROPIC_MODEL } from '@/lib/anthropic';

// Variaciones con IA para "Comenta y recibe": a partir del DM (o de la respuesta pública)
// que escribió el equipo, Claude propone otras formas de decir lo mismo. Zernio las rota
// para que los mensajes no se vean repetidos (Meta castiga los textos idénticos). Nada se
// manda: el equipo las revisa y las guarda con la regla.

const SCHEMA = {
  type: 'object',
  properties: { variaciones: { type: 'array', items: { type: 'string' } } },
  required: ['variaciones'],
  additionalProperties: false,
} as const;

export function promptVariaciones(o: { tipo: 'dm' | 'publica'; base: string; palabras: string[]; cantidad: number }): { system: string; usuario: string } {
  const queEs =
    o.tipo === 'dm'
      ? 'el mensaje privado (DM) que recibe quien comenta una palabra clave en una publicación'
      : 'la respuesta pública que queda debajo del comentario (corta, una línea, avisa que le escribimos por mensaje privado)';
  return {
    system: [
      'Escribís para las redes de Natural Lodge Caño Negro, un lodge familiar de naturaleza en el Refugio de Vida Silvestre Caño Negro (Costa Rica).',
      `Te pasan ${queEs}. Escribí ${o.cantidad} variaciones que digan exactamente lo mismo con otras palabras.`,
      'Reglas: mismo idioma, mismo trato (vos o usted) y mismo tono que el original; conservá enlaces, datos, fechas y campos como {{first_name}} tal cual; no agregues información nueva, precios ni promesas; cada variación debe sonar natural y distinta de las otras; respetá el largo del original (±20 %).',
      o.tipo === 'publica' ? 'Las respuestas públicas: máximo 150 caracteres, sin datos personales ni precios.' : 'Los DM: máximo 640 caracteres.',
      'Devolvé un JSON con "variaciones": la lista de textos.',
    ].join('\n'),
    usuario: JSON.stringify({ original: o.base, palabras_clave: o.palabras }),
  };
}

export async function generarVariaciones(o: { tipo: 'dm' | 'publica'; base: string; palabras: string[]; cantidad: number }): Promise<string[]> {
  const p = promptVariaciones(o);
  const res = await anthropic.messages.create({
    model: ANTHROPIC_MODEL,
    max_tokens: 4096,
    system: p.system,
    output_config: { effort: 'low', format: { type: 'json_schema', schema: SCHEMA } },
    messages: [{ role: 'user', content: p.usuario }],
  });
  const bloque = res.content.find((b) => b.type === 'text');
  if (!bloque || bloque.type !== 'text') throw new Error('La IA no devolvió variaciones.');
  const lista = (JSON.parse(bloque.text) as { variaciones?: unknown }).variaciones;
  const max = o.tipo === 'dm' ? 640 : 300;
  return (Array.isArray(lista) ? lista : [])
    .map((v) => String(v ?? '').trim())
    .filter((v) => v && v !== o.base.trim())
    .map((v) => v.slice(0, max))
    .slice(0, o.cantidad);
}
