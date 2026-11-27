import 'server-only';
import Anthropic from '@anthropic-ai/sdk';
import { anthropic, ANTHROPIC_MODEL } from '@/lib/anthropic';
import { ErrorCrm } from '@/lib/crm/contactos';
import { LIMITE_TEXTO, type RedPublicable, type TipoInstagram } from './payload';

// "Escribir con IA" del compositor: redacta o mejora el texto de una publicación con la voz
// del lodge y hashtags que tengan sentido. Usa el modelo configurado del panel
// (ANTHROPIC_MODEL en lib/anthropic.ts). No publica nada: devuelve el texto para que la
// persona lo revise y lo edite.

export type AccionIa = 'redactar' | 'mejorar' | 'acortar' | 'traducir';
export type IdiomaIa = 'es' | 'en' | 'ambos';

export interface PedidoIa {
  accion: AccionIa;
  idioma: IdiomaIa;
  /** Idea o notas sueltas (redactar) o el texto actual (mejorar, acortar, traducir). */
  texto: string;
  redes: RedPublicable[];
  tipoInstagram?: TipoInstagram;
  /** Cantidad de fotos y videos adjuntos, para que el texto no los contradiga. */
  medios?: { fotos: number; videos: number };
}

const SISTEMA = `Sos quien escribe las publicaciones de redes sociales de Natural Lodge Caño Negro, un eco-lodge familiar en Caño Negro, Los Chiles (Alajuela, Costa Rica), junto al Refugio Nacional de Vida Silvestre Caño Negro y el río Frío, cerca de la frontera con Nicaragua.

Lo que vive el huésped: humedales y lagunas, avistamiento de aves (garzas, martín pescador, jabirú, espátula rosada y muchas más), caimanes, monos y perezosos, paseos en bote por el río Frío y los canales del refugio, pesca deportiva (sábalo y gaspar), caminatas, fotografía de naturaleza, piscina rodeada de jardines, comida típica costarricense, y una comunidad rural tranquila. Atiende a viajeros nacionales, turistas extranjeros (Estados Unidos, Canadá, Europa) y agencias de viaje.

La voz: cálida, cercana y natural, como alguien del lodge que invita a venir. Concreta y sensorial (lo que se ve, se oye, se siente al amanecer en el río). Orgullo por la naturaleza y la conservación, sin sermonear. Nada de exageraciones vacías ("increíble experiencia única"), nada de mayúsculas sostenidas, como mucho 2 o 3 emojis bien puestos.

Reglas:
- No inventes precios, descuentos, promociones, fechas, horarios ni servicios que no aparezcan en lo que te pasan. Si hace falta un llamado a la acción, invitá a escribir por WhatsApp o mensaje directo, o a reservar, sin datos inventados.
- Español de Costa Rica natural, tratando al lector de usted como se acostumbra con clientes (podés usar "pura vida" con moderación); en inglés, natural y cálido para viajeros.
- Emojis solo si corresponden a lo que se nombra (un ave real, el río, el sol), nunca animales que no viven en Caño Negro.
- Hashtags: entre 5 y 12 relevantes al final, en un bloque aparte (por ejemplo #CañoNegro #CostaRica #PuraVida #Birdwatching #EcoLodge #RíoFrío #VidaSilvestre #NaturalLodge). En Instagram nunca más de 30. Para Facebook alcanzan 3 a 5.
- Devolvé SOLO el texto final de la publicación, listo para pegar: sin comillas, sin títulos, sin explicar lo que hiciste, sin markdown.`;

function instruccion(p: PedidoIa): string {
  const redes = p.redes.length ? p.redes.map((r) => (r === 'googlebusiness' ? 'Google Business Profile' : r === 'instagram' ? 'Instagram' : 'Facebook')).join(' y ') : 'Instagram y Facebook';
  const limite = Math.min(...(p.redes.length ? p.redes : (['instagram'] as RedPublicable[])).map((r) => LIMITE_TEXTO[r]));
  const idioma =
    p.idioma === 'en' ? 'en inglés' : p.idioma === 'ambos' ? 'en español y debajo la versión en inglés (separadas por una línea en blanco, los hashtags una sola vez al final)' : 'en español de Costa Rica';
  const formato =
    p.tipoInstagram === 'reel' ? ' Es un Reel: arranque corto que enganche en la primera línea.' : p.tipoInstagram === 'story' ? ' Es una historia de Instagram: el texto no se muestra, así que escribí algo muy breve.' : '';
  const medios = p.medios ? ` Lleva ${p.medios.fotos} foto(s) y ${p.medios.videos} video(s).` : '';
  const base = `Para ${redes}, ${idioma}. Máximo ${Math.min(limite, 2000)} caracteres; ideal entre 400 y 900, con la idea principal en los primeros 125.${formato}${medios}`;
  switch (p.accion) {
    case 'redactar':
      return `${base}\n\nEscribí una publicación a partir de esta idea o notas:\n${p.texto}`;
    case 'mejorar':
      return `${base}\n\nMejorá este texto: más claro, con la voz del lodge y buenos hashtags. Conservá los datos que trae y no agregues ninguno inventado:\n${p.texto}`;
    case 'acortar':
      return `${base}\n\nAcortá este texto a menos de la mitad, sin perder lo importante ni los hashtags más relevantes:\n${p.texto}`;
    case 'traducir':
      return `${base}\n\nAdaptá este texto (no una traducción literal) manteniendo el sentido, los datos y los hashtags:\n${p.texto}`;
  }
}

export async function escribirConIa(p: PedidoIa): Promise<string> {
  if (!p.texto.trim()) {
    throw new ErrorCrm('datos', p.accion === 'redactar' ? 'Contale a la IA de qué se trata la publicación (una idea, un par de notas).' : 'Primero escribí un texto para mejorar.');
  }
  if (!process.env.ANTHROPIC_API_KEY) throw new ErrorCrm('conexion', 'La IA no está configurada en el servidor (falta ANTHROPIC_API_KEY).');
  try {
    const r = await anthropic.messages.create({
      model: ANTHROPIC_MODEL,
      max_tokens: 4000,
      // Tarea corta y creativa: esfuerzo bajo para que conteste rápido.
      output_config: { effort: 'low' },
      system: SISTEMA,
      messages: [{ role: 'user', content: instruccion(p) }],
    });
    if (r.stop_reason === 'refusal') throw new ErrorCrm('datos', 'La IA no quiso escribir ese texto. Probá con otra idea.');
    const texto = r.content
      .filter((b): b is Anthropic.TextBlock => b.type === 'text')
      .map((b) => b.text)
      .join('')
      .trim()
      .replace(/^["“]|["”]$/g, '');
    if (!texto) throw new ErrorCrm('conexion', 'La IA no devolvió texto. Probá de nuevo.');
    return texto;
  } catch (e) {
    if (e instanceof ErrorCrm) throw e;
    if (e instanceof Anthropic.RateLimitError) throw new ErrorCrm('ocupado', 'La IA está ocupada. Probá de nuevo en un momento.');
    if (e instanceof Anthropic.APIError) throw new ErrorCrm('conexion', `La IA no respondió (${e.status ?? 'sin conexión'}). Probá de nuevo.`);
    throw e;
  }
}
