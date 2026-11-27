import type Anthropic from '@anthropic-ai/sdk';
import { requireApi, cuerpoJson, errorJson } from '@/lib/crm/panel';
import { ErrorCrm } from '@/lib/crm/contactos';
import type { Contacto, TipoContacto } from '@/lib/crm/tipos';
import { decideRoute, ESCALATION_RESPONSE, type AgentKey } from '@/lib/agent-router';
import { getEventAgent } from '@/lib/event-agent';
import { isRuleAgentKey } from '@/lib/review-constants';
import { correrAgente } from '@/lib/bot/agente';
import { armarContexto, type CanalBot, type DatosContexto, type ReservaContexto } from '@/lib/bot/contexto';
import { buscarReservaActiva, cargarDatosContexto, leerPrompt } from '@/lib/bot/datos';
import { idiomaDeRespuesta, type Idioma } from '@/lib/bot/idioma';
import { esSoloEmoji } from '@/lib/bot/rafaga';
import { debePausar, ESCALAMIENTO_EN, prometeTraspaso, type IntencionTraspaso } from '@/lib/bot/herramientas';
import { conNotaDeIdioma } from '@/lib/bot/historial';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

// Probador del panel: el mismo núcleo que el bot real (ruteo, contexto del CRM, prompt +
// reglas del sistema, herramientas), pero NO envía nada, NO escribe nada y las herramientas
// solo se muestran. Puede simular un contacto inventado o usar el contexto de uno real.

type Mensaje = { role: 'user' | 'assistant'; content: string };

interface Cuerpo {
  modo?: 'flujo' | 'aislado';
  agentKey?: string;
  mensajes?: Mensaje[];
  contactoId?: string | null;
  simulado?: { nombre?: string; tipo?: TipoContacto; canal?: CanalBot; conReserva?: boolean; idioma?: Idioma | null };
}

const CANALES: CanalBot[] = ['whatsapp', 'instagram', 'messenger'];
const TIPOS: TipoContacto[] = ['huesped', 'prospecto', 'agencia', 'proveedor', 'otro'];

function reservaDePrueba(): ReservaContexto {
  const hoy = new Date();
  const en = (d: number) => new Date(hoy.getTime() + d * 86_400_000).toISOString();
  return { id: 'PRUEBA-0001', check_in: en(-1), check_out: en(1), habitacion: 'Superior', adultos: 2, ninos: 0, estado: 'Commit', momento: 'en_casa' };
}

export async function POST(req: Request) {
  const s = await requireApi();
  if ('error' in s) return s.error;
  try {
    const b = await cuerpoJson<Cuerpo>(req);
    const mensajes = (Array.isArray(b.mensajes) ? b.mensajes : [])
      .filter((m) => (m?.role === 'user' || m?.role === 'assistant') && typeof m.content === 'string' && m.content.trim())
      .slice(-40)
      .map((m) => ({ role: m.role, content: m.content.slice(0, 4000) }));
    const ultimo = mensajes[mensajes.length - 1];
    if (!ultimo || ultimo.role !== 'user') throw new ErrorCrm('datos', 'Escribí un mensaje para probar.');
    const anteriorBot = [...mensajes].reverse().find((m) => m.role === 'assistant');

    // Un 👍 que cierra la conversación: el bot real no contesta.
    if (esSoloEmoji(ultimo.content) && !/\?\s*$/.test(anteriorBot?.content.trim() ?? '')) {
      return Response.json({ silencio: 'solo_reaccion' });
    }

    const sim = b.simulado ?? {};
    const canal: CanalBot = CANALES.includes(sim.canal as CanalBot) ? (sim.canal as CanalBot) : 'whatsapp';

    // El contacto: uno real (solo lectura) o uno inventado.
    let contacto: Contacto | null = null;
    if (b.contactoId) {
      const { data, error } = await s.db.from('contactos').select('*').eq('id', b.contactoId).maybeSingle();
      if (error) throw new Error(error.message);
      if (!data) throw new ErrorCrm('no_encontrado', 'Ese contacto ya no existe.');
      contacto = data as Contacto;
    }

    const idioma = idiomaDeRespuesta(ultimo.content, sim.idioma ?? contacto?.idioma ?? null);
    const reserva = contacto ? await buscarReservaActiva(s.db, contacto) : sim.conReserva ? reservaDePrueba() : null;
    const primeraVez = mensajes.filter((m) => m.role === 'user').length === 1;

    let datos: DatosContexto;
    if (contacto) {
      datos = await cargarDatosContexto(s.db, contacto, { canal, idioma, primeraVez, delEquipo: [], reserva });
    } else {
      datos = {
        ahora: new Date(),
        canal,
        nombre: sim.nombre?.trim() || null,
        tipo: TIPOS.includes(sim.tipo as TipoContacto) ? (sim.tipo as TipoContacto) : 'prospecto',
        empresa: null,
        pais: null,
        etiquetas: [],
        idioma,
        primeraVez,
        reserva,
        estadiasAnteriores: 0,
        ultimaEstadia: null,
        oportunidad: null,
        notas: [],
        delEquipo: [],
        tareaPendiente: false,
      };
    }
    const contexto = armarContexto(datos);

    // Ruteo: el mismo del bot real, o un agente elegido a mano.
    let agentKey: AgentKey;
    if (b.modo === 'aislado') {
      if (!b.agentKey || !isRuleAgentKey(b.agentKey)) throw new ErrorCrm('datos', 'Elegí un agente.');
      agentKey = b.agentKey;
    } else {
      const decision = decideRoute({ message: ultimo.content, hasReservation: !!reserva, eventAgent: await getEventAgent() });
      if (decision.kind === 'escalation') {
        const traspaso: IntencionTraspaso = { motivo: 'pidio_persona', resumen: '', urgente: false, via: 'escalamiento' };
        return Response.json({
          agente: 'escalamiento',
          respuesta: idioma === 'en' ? ESCALAMIENTO_EN : ESCALATION_RESPONSE,
          traspaso,
          pausaria: true,
          consulta: null,
          herramientas: [],
          idioma,
          reserva: !!reserva,
          contexto,
          uso: null,
          error: null,
        });
      }
      agentKey = decision.agent;
    }

    const prompt = await leerPrompt(s.db, agentKey);
    if (!prompt) throw new ErrorCrm('no_encontrado', `El agente "${agentKey}" no tiene prompt.`);
    const r = await correrAgente({ promptAgente: prompt, contexto, mensajes: conNotaDeIdioma(unir(mensajes), idioma) });
    const traspaso = r.traspaso ?? (r.texto && prometeTraspaso(r.texto) ? { motivo: 'otro', resumen: '', urgente: false, via: 'promesa' as const } : null);

    return Response.json({
      agente: agentKey,
      respuesta: r.texto,
      // El agente eligió no contestar (no_responder): el bot real no mandaría nada.
      noResponde: r.silencio,
      traspaso,
      pausaria: traspaso ? debePausar(traspaso, r.texto) : false,
      consulta: r.consulta,
      herramientas: r.herramientas,
      idioma,
      reserva: !!reserva,
      contexto,
      uso: r.uso,
      error: r.error,
    });
  } catch (e) {
    return errorJson(e);
  }
}

/** La API exige empezar con el huésped y prefiere turnos alternados. */
function unir(m: Mensaje[]): Anthropic.MessageParam[] {
  const salida: Mensaje[] = [];
  for (const x of m) {
    const u = salida[salida.length - 1];
    if (u && u.role === x.role) u.content = `${u.content}\n${x.content}`;
    else salida.push({ ...x });
  }
  while (salida[0]?.role === 'assistant') salida.shift();
  return salida;
}
