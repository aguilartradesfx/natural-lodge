import 'server-only';
import type Anthropic from '@anthropic-ai/sdk';
import { anthropic, ANTHROPIC_MODEL, NO_THINKING } from '@/lib/anthropic';
import { sanitizeAgentResponse } from '@/lib/prompt-sanitizer';
import {
  HERRAMIENTAS,
  HERRAMIENTA_CONSULTA,
  HERRAMIENTA_SILENCIO,
  HERRAMIENTA_TRASPASO,
  REGLAS_SISTEMA,
  leerConsulta,
  leerSilencio,
  leerTraspaso,
  type IntencionConsulta,
  type IntencionSilencio,
  type IntencionTraspaso,
} from './herramientas';
import { esSaludo, quitarNotasInternas } from './notas';

// El agente: un turno de Claude con el prompt del agente (editable en el panel) + las
// reglas fijas del sistema, cacheados juntos, y el contexto del CRM (cambia en cada turno)
// después del punto de caché. Lo usan el bot real (atender.ts) y el probador del panel.
//
// Las herramientas NO hacen nada acá: solo se anotan como intenciones. Quien llama decide
// si aplicarlas (el bot real, después de confirmar que la respuesta sale) o mostrarlas (el
// probador). Así el probador nunca avisa a nadie ni crea tareas.

export interface LlamadaHerramienta {
  nombre: string;
  entrada: unknown;
}

export interface ResultadoAgente {
  /** Texto para el huésped, ya limpio (sin markdown ni marcadores). Vacío si el modelo no contestó. */
  texto: string;
  traspaso: IntencionTraspaso | null;
  consulta: IntencionConsulta | null;
  herramientas: LlamadaHerramienta[];
  uso: { entrada: number; cache_leidos: number; cache_escritos: number; salida: number; vueltas: number };
  /** Mensaje del error si Claude falló o se negó. */
  error: string | null;
  /** El agente decidió no contestar (no_responder): no se envía nada aunque haya texto. */
  silencio: IntencionSilencio | null;
  /** Líneas que eran notas del modelo para sí mismo ("Voy a llamar a la herramienta…"): no salieron. */
  notas: string[];
}

const MAX_VUELTAS = 3;

const RESULTADO_TRASPASO =
  'Hecho: el equipo quedó avisado y va a seguir la conversación. Escribí ahora tu respuesta para el huésped en una o dos oraciones, sin prometer plazos.';
const RESULTADO_CONSULTA = 'Registrado. Escribí ahora tu respuesta para el huésped.';

/** Arma el `system`: lo estable primero y cacheado, el contexto del CRM después. */
export function armarSistema(promptAgente: string, contexto: string): Anthropic.TextBlockParam[] {
  return [
    { type: 'text', text: `${promptAgente.trim()}\n\n${REGLAS_SISTEMA}`, cache_control: { type: 'ephemeral' } },
    { type: 'text', text: contexto },
  ];
}

export async function correrAgente(e: {
  promptAgente: string;
  contexto: string;
  mensajes: Anthropic.MessageParam[];
}): Promise<ResultadoAgente> {
  const system = armarSistema(e.promptAgente, e.contexto);
  const mensajes: Anthropic.MessageParam[] = [...e.mensajes];
  const herramientas: LlamadaHerramienta[] = [];
  const textos: string[] = [];
  const notas: string[] = [];
  const uso = { entrada: 0, cache_leidos: 0, cache_escritos: 0, salida: 0, vueltas: 0 };
  let traspaso: IntencionTraspaso | null = null;
  let consulta: IntencionConsulta | null = null;
  let silencio: IntencionSilencio | null = null;
  let error: string | null = null;
  // Un saludo que abre la conversación se contesta: si calla "sin contenido", se le pide una vez.
  const ultimo = [...e.mensajes].reverse().find((x) => x.role === 'user');
  const textoUltimo = typeof ultimo?.content === 'string' ? ultimo.content : (ultimo?.content ?? []).map((b) => ('text' in b ? b.text : '')).join(' ');
  let saludoReclamado = false;

  try {
    for (let vuelta = 0; vuelta < MAX_VUELTAS; vuelta++) {
      const res = await anthropic.messages.create({
        model: ANTHROPIC_MODEL,
        max_tokens: 2048,
        // Sin razonamiento: la latencia importa (el huésped espera) y las respuestas son cortas.
        thinking: NO_THINKING,
        system,
        tools: HERRAMIENTAS,
        tool_choice: { type: 'auto' },
        messages: mensajes,
      });
      uso.vueltas++;
      uso.entrada += res.usage.input_tokens ?? 0;
      uso.cache_leidos += res.usage.cache_read_input_tokens ?? 0;
      uso.cache_escritos += res.usage.cache_creation_input_tokens ?? 0;
      uso.salida += res.usage.output_tokens ?? 0;

      if (res.stop_reason === 'refusal') {
        error = 'El modelo se negó a contestar';
        break;
      }

      // Las notas que el modelo se escribe a sí mismo no salen (notas.ts). Si era todo lo que
      // escribió junto a una herramienta, cuenta como que no contestó: se sigue otra vuelta y
      // escribe la respuesta de verdad.
      const crudoVuelta = res.content
        .filter((b): b is Anthropic.TextBlock => b.type === 'text')
        .map((b) => b.text)
        .join('\n')
        .trim();
      const { texto, quitadas } = quitarNotasInternas(crudoVuelta);
      notas.push(...quitadas);
      if (texto) textos.push(texto);

      const usos = res.content.filter((b): b is Anthropic.ToolUseBlock => b.type === 'tool_use');
      if (res.stop_reason !== 'tool_use' || usos.length === 0) break;

      // Escribió la respuesta Y pidió la herramienta en el mismo turno: alcanza. Si se le
      // devuelve el resultado, suele agregar un segundo párrafo que repite o contradice el
      // primero ("¿le parece si lo consulto?" + "ya avisé al equipo"). Solo se sigue la
      // conversación con el modelo cuando llamó la herramienta sin escribir nada.
      const yaContesto = texto.length > 0;

      const resultados: Anthropic.ToolResultBlockParam[] = usos.map((u) => {
        herramientas.push({ nombre: u.name, entrada: u.input });
        if (u.name === HERRAMIENTA_TRASPASO) {
          traspaso = { ...leerTraspaso(u.input), via: 'herramienta' };
          return { type: 'tool_result', tool_use_id: u.id, content: RESULTADO_TRASPASO };
        }
        if (u.name === HERRAMIENTA_CONSULTA) {
          consulta = leerConsulta(u.input);
          return { type: 'tool_result', tool_use_id: u.id, content: RESULTADO_CONSULTA };
        }
        if (u.name === HERRAMIENTA_SILENCIO) {
          const s = leerSilencio(u.input);
          if (s.motivo === 'sin_contenido' && !saludoReclamado && esSaludo(textoUltimo)) {
            saludoReclamado = true;
            return {
              type: 'tool_result',
              tool_use_id: u.id,
              is_error: true,
              content: 'No: un saludo que abre la conversación se contesta. Saludá de vuelta y preguntá en qué le podés ayudar, como dice tu prompt para el primer mensaje.',
            };
          }
          silencio = s;
          return { type: 'tool_result', tool_use_id: u.id, content: 'Hecho: no se envía nada.' };
        }
        return { type: 'tool_result', tool_use_id: u.id, content: 'Esa herramienta no existe.', is_error: true };
      });
      // Decidió callar: no hace falta otra vuelta (y lo que haya escrito no sale).
      if (yaContesto || silencio) break;
      mensajes.push({ role: 'assistant', content: res.content }, { role: 'user', content: resultados });
    }
  } catch (err) {
    error = err instanceof Error ? err.message : String(err);
  }

  const crudo = dedupe(textos).join('\n\n');
  const limpio = crudo ? sanitizeAgentResponse(crudo) : { message: '', transferToSales: false };
  // El marcador viejo [TRANSFERIR_A_VENTAS] (está en el prompt de Soporte) sigue valiendo.
  if (limpio.transferToSales && !traspaso) {
    traspaso = { motivo: 'reserva_existente', resumen: '', urgente: false, via: 'marcador' };
  }

  if (silencio) return { texto: '', traspaso: null, consulta, herramientas, uso, error, silencio, notas };
  return { texto: limpio.message, traspaso, consulta, herramientas, uso, error, silencio: null, notas };
}

/** Si el modelo repite el mismo párrafo antes y después de la herramienta, va una vez. */
function dedupe(textos: string[]): string[] {
  const vistos = new Set<string>();
  return textos.filter((t) => {
    const k = t.replace(/\s+/g, ' ').trim().toLowerCase();
    if (vistos.has(k)) return false;
    vistos.add(k);
    return true;
  });
}
