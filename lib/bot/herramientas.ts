// Herramientas del agente y reglas fijas del sistema.
//
// Por qué herramientas: el prompt de Ventas le pide al bot "trasladar la consulta al
// Departamento de Ventas y Reservaciones" en media docena de situaciones (agencias, precios
// sin tarifa cargada, Day Pass, lo que no sabe). Entre agosto y noviembre 114 de 602
// respuestas de Ventas prometieron ese traslado y NINGUNA marcó [TRANSFERIR_A_VENTAS] (el
// prompt de Ventas ni lo menciona), así que nunca se avisó a nadie: en la revisión hay
// huéspedes reclamando que "el equipo nunca contactó" (#47, #48, #149, #161, #171).
//
// Ahora el traslado es una acción: el agente llama `pasar_al_equipo` y el sistema avisa en
// la campana, deja una tarea, pausa al bot con esa persona y lo registra. Como red de
// seguridad, si la respuesta PROMETE un traslado sin llamar la herramienta, el sistema lo
// detecta y hace lo mismo (`prometeTraspaso`). Las dos vías quedan en chatbot_logs.
//
// Este archivo es puro (sin IA ni base): definiciones, textos fijos y detectores.

import type Anthropic from '@anthropic-ai/sdk';

export const HERRAMIENTA_TRASPASO = 'pasar_al_equipo';
export const HERRAMIENTA_CONSULTA = 'registrar_consulta';
export const HERRAMIENTA_SILENCIO = 'no_responder';

/**
 * Por qué el bot elige callar. Antes no podía: todo mensaje recibía respuesta, y el 11 de
 * noviembre contestó "Con gusto." a "Perfecto muchas gracias", "Igualmente…" a "que tenga
 * linda tarde" y "¡Buenas noches! Sí, todo bien por acá" a una candidata que le confirmaba
 * una llamada a Lorena.
 */
export const MOTIVOS_SILENCIO = ['cierre', 'conversacion_del_equipo', 'no_es_para_el_lodge', 'sin_contenido', 'otro'] as const;
export type MotivoNoResponder = (typeof MOTIVOS_SILENCIO)[number];

export interface IntencionSilencio {
  motivo: MotivoNoResponder;
  /** Para el equipo cuando hace falta que alguien mire (no se le manda a la persona). */
  nota: string;
}

export const HERRAMIENTAS: Anthropic.Tool[] = [
  {
    name: HERRAMIENTA_TRASPASO,
    description:
      'Avisa al equipo del lodge (Departamento de Ventas y Reservaciones) para que una persona continúe la conversación. ' +
      'Usala SIEMPRE que tu respuesta diga que trasladás, pasás o derivás la consulta al equipo o al departamento, que alguien lo va a contactar, ' +
      'o cuando la persona pide hablar con alguien, es una agencia u operador, tiene un problema urgente (llegó y está cerrado, un pago, una queja) ' +
      'o pregunta algo que no sabés. Si cerrás tu respuesta con una pregunta, seguís conversando con la persona hasta que alguien del equipo le escriba; ' +
      'si no, dejás de contestarle por unas horas y sigue el equipo. Llamala una sola vez por tema: si ya pasaste esta consulta, no la vuelvas a pasar ni repitas que lo van a contactar.',
    input_schema: {
      type: 'object',
      properties: {
        motivo: {
          type: 'string',
          enum: ['pidio_persona', 'agencia', 'cotizacion', 'reserva_existente', 'pago', 'urgente', 'queja', 'sin_informacion', 'otro'],
          description: 'Por qué pasa al equipo.',
        },
        resumen: {
          type: 'string',
          description: 'Lo que el equipo necesita saber para contestar sin volver a preguntar: qué pide, fechas, personas, datos que dio. 1 a 3 oraciones, en español.',
        },
        urgente: { type: 'boolean', description: 'true si hay que atenderlo ya (está en el lodge, viaja hoy, un problema en curso).' },
      },
      required: ['motivo', 'resumen', 'urgente'],
      additionalProperties: false,
    },
  },
  {
    name: HERRAMIENTA_CONSULTA,
    description:
      'Registra en el pipeline de ventas que un huésped (no una agencia) está consultando para hospedarse: cuando da fechas, cantidad de personas ' +
      'o pide precio o disponibilidad. No envía nada al huésped. Usala una vez por consulta, junto con tu respuesta.',
    input_schema: {
      type: 'object',
      properties: {
        fechas: { type: 'string', description: 'Fechas o mes que menciona, tal como las dijo (ej. "12 al 14 de octubre"). Vacío si no dio.' },
        personas: { type: 'string', description: 'Cantidad de personas o habitaciones, si la dio (ej. "2 adultos y 1 niño"). Vacío si no dio.' },
        interes: { type: 'string', description: 'Qué busca en pocas palabras (ej. "2 noches con tour de aves").' },
      },
      required: ['fechas', 'personas', 'interes'],
      additionalProperties: false,
    },
  },
  {
    name: HERRAMIENTA_SILENCIO,
    description:
      'No le contesta nada a la persona en este turno. Usala cuando contestar sobra o molesta: el mensaje solo cierra la conversación ' +
      '(gracias, ok, perfecto, está bien, listo, que tenga buen día, un emoji) y no queda nada pendiente de tu lado; la persona le está ' +
      'respondiendo a alguien del equipo (te lo dice el CONTEXTO DEL CRM) sobre algo que coordinan entre ellos; el tema no es del lodge ' +
      '(un trabajo o currículum, un proveedor, algo personal); o no hay nada que leer. Si la usás, no escribas ningún texto.',
    input_schema: {
      type: 'object',
      properties: {
        motivo: {
          type: 'string',
          enum: [...MOTIVOS_SILENCIO],
          description: 'cierre: solo agradece o se despide. conversacion_del_equipo: sigue algo que lleva una persona del equipo. no_es_para_el_lodge: trabajo, proveedor, personal. sin_contenido: no hay nada que leer (un saludo que abre la conversación sí se contesta).',
        },
        nota: {
          type: 'string',
          description: 'Solo para conversacion_del_equipo o no_es_para_el_lodge: una oración para el equipo con lo que dijo la persona (ej. "Pide que la llamen a las 4:40"). Vacío en un cierre.',
        },
      },
      required: ['motivo', 'nota'],
      additionalProperties: false,
    },
  },
];

/**
 * Reglas fijas que el sistema agrega después del prompt de cada agente. No son editables
 * desde el panel (el prompt sí): describen cómo funciona el canal y las herramientas.
 */
export const REGLAS_SISTEMA = `═══════════════════════════════════════
REGLAS DEL SISTEMA (las agrega el panel, no se editan)
═══════════════════════════════════════
- Escribís por WhatsApp, Instagram o Messenger. Texto plano: sin markdown, sin títulos, sin tablas.
- Todo lo que escribas le llega a la persona tal cual. Nunca escribas lo que vas a hacer ni por qué (que vas a usar una herramienta, el protocolo, en qué idioma contestás, si te parece una agencia): eso se resuelve llamando a la herramienta, sin texto. Escribí solo el mensaje para la persona.
- Si el huésped manda varios mensajes seguidos, llegan juntos (uno por línea): contestá todo en una sola respuesta.
- Respondé siempre en el idioma que indica el CONTEXTO DEL CRM.
- Cuando tu respuesta diga que trasladás o pasás la consulta al equipo o al Departamento de Ventas y Reservaciones, o que alguien lo va a contactar, llamá a la herramienta pasar_al_equipo en esa misma respuesta. Si no la llamás, nadie se entera.
- Cuando un huésped (no una agencia) da fechas o personas, o pide precio o disponibilidad, llamá a registrar_consulta.
- NO TODO MENSAJE SE CONTESTA. Usá no_responder (y no escribas nada) cuando:
  · el mensaje solo cierra la conversación (gracias, ok, perfecto, está bien, listo, dale, que tenga buen día, un emoji) y no quedó nada pendiente de tu lado. Si lo último que dijo el lodge fue una pregunta y "ok" o "sí" la contesta, eso sí se contesta;
  · la persona le responde a alguien del equipo sobre algo que coordinan entre ellos (una llamada, un pago, un detalle que prometió una persona): mirá en el CONTEXTO DEL CRM los mensajes que escribió una persona del equipo;
  · el tema no es del lodge: un trabajo o currículum, un proveedor que ofrece algo, algo personal con alguien del equipo, un contacto compartido sin pregunta;
  · no hay nada que leer.
  Ante la duda entre mandar una respuesta vacía de contenido ("Con gusto", "Igualmente") a un cierre o callar, callá.
- Un saludo que abre la conversación ("Hola", "Buenos días", "Buenas tardes") SÍ se contesta: saludá de vuelta y preguntá en qué le podés ayudar. No lo dejes sin respuesta esperando que escriba más.
- Si la persona comparte una publicación (llega como "[Compartió una publicación: «…»]"), contestá sobre lo que dice la publicación, con calidez y en su idioma.
- No des por hecho que alguien es una agencia u operador por el nombre de su perfil o de su empresa: tiene que decirlo o pedir tarifas para sus clientes o grupos.
- Leé la conversación completa antes de contestar: no vuelvas a preguntar algo que la persona ya dijo ni a ofrecer algo que ya se ofreció.
- Si llega "[imagen]", "[nota de voz]" o un adjunto que no podés ver, pedile con amabilidad que te cuente con palabras de qué se trata.
- Nunca inventes precios, disponibilidad ni datos de una reserva que no estén en el contexto.`;

// ── Red de seguridad: la respuesta promete un traslado ────────────────────────────

// Sin \b: en JavaScript \b no reconoce letras con tilde ("pondrá", "notifiqué"). Los
// bordes se marcan con lookarounds sobre letras del español.
const L = 'a-záéíóúüñ';
const VERBO_ES = new RegExp(
  `(?<![${L}])(` +
    [
      'traslad(o|[eé]|ar[eé]?|amos|aremos|ando|ada|ado)',
      'deriv(o|[eé]|ar[eé]?|amos|ando|ada|ado)',
      'remit(o|[ií]|ir[eé]?|ido|ida)',
      'pas(o|[eé]|ar[eé]?|amos|aremos|ando)',
      'solicit(o|[eé]|ar[eé]?) al',
      'har[aá]n? llegar',
      'quedo pendiente de que',
      'prefiero que (el|la|nuestro|nuestra|se lo|se la|le|lo|la)',
      'confirm(o|ar[eé]?|ando|arle|árselo|arselo)( [^ .]+){0,6} con (el|la|nuestro|nuestra|recepci)',
      'consult(o|ar[eé]?|ando)( [^ .]+){0,6} con (el|la|nuestro|nuestra|recepci)',
      'revis(o|ar[eé]?|ando|amos)( [^ .]+){0,6} con (el|la|nuestro|nuestra|recepci)',
      'verific(o|ar[eé]?|ando|amos)( [^ .]+){0,6} con (el|la|nuestro|nuestra|recepci)',
      '(le|les|lo|la) (confirme|confirmen|escriba|escriban|contacte|contacten|conteste|contesten|llame|llamen|env[ií]e|env[ií]en)',
      'reenv[ií](o|ar[eé]?|ado)',
      'reiter(o|ar[eé]?|amos)',
      'notifi(co|qu[eé]|car[eé]?|camos|cado|cada|cados|cadas|cando)',
      'avis(o|[eé]|ar[eé]?|amos|ado|ada|ados|ando)',
      'conect(o|[eé]|ar[eé]?|amos)',
      '(te|le|lo|la|les|los|las) contacta(n|r[aá]n?)',
      'comunic(o|ar[eé]?)',
      'consult(o|ar[eé]?|ando) con',
      'confirm(o|ar[eé]?|ando) con',
      'dar[eé]? seguimiento',
      'doy seguimiento',
      'darle seguimiento',
      '(le|lo|la|les|los|las) (contactar|escribir|llamar|responder|contestar)[aá]n?',
      '(le|lo|la|les|los|las) estar[aá]n? (escribiendo|contactando|llamando)',
      'para que (le|lo|la|les|los|las) (contact|escrib|llam|confirm|envi|compart|atiend|respond|contest)',
      'se (pondr|comunicar)[aá]n?',
    ].join('|') +
    `)(?![${L}])`,
  'i',
);
const DESTINO_ES = /(departamento|ventas|reservaciones|equipo|recepci[oó]n|un(a)? (asesor|persona|compa[ñn]er))/i;
const VERBO_EN =
  /(pass(ing)? (this|it|your|that|along)|forward(ing)?|let(ting)? (our|the) (team|sales)|notif(y|ying|ied)|flag(ged)? (your|this|it)|check(ing)? with (our|the)|confirm\w* (\w+ ){0,4}with (our|the)|(will|'ll) (contact|reach out|get back|be in touch)|someone (will|from))/i;
const DESTINO_EN = /(team|sales|reservations|department|someone|staff)/i;

/** ¿La respuesta le promete al huésped que una persona del equipo va a seguir? */
export function prometeTraspaso(texto: string): boolean {
  const t = texto || '';
  return (VERBO_ES.test(t) && DESTINO_ES.test(t)) || (VERBO_EN.test(t) && DESTINO_EN.test(t));
}

/**
 * ¿El traspaso deja al bot callado con esta persona? Sí si pidió hablar con alguien, o si la
 * respuesta cerró con "el equipo le contacta". Si termina con una pregunta ("Lo reviso con el
 * Departamento. ¿Para qué fechas?"), el bot sigue juntando datos: se avisa al equipo pero no
 * se pausa.
 */
export function debePausar(t: Pick<IntencionTraspaso, 'via'>, respuesta: string): boolean {
  // Pidió hablar con una persona: el bot se aparta.
  if (t.via === 'escalamiento') return true;
  // Si cerró preguntando algo, la persona va a contestar: el bot sigue la conversación hasta
  // que alguien del equipo escriba (rafaga.ts, equipoAtiende). Antes se pausaba igual y la
  // respuesta quedaba sin contestar (Thomas, 30 nov).
  return !/\?\s*$/.test((respuesta || '').trim());
}

// ── Textos fijos ───────────────────────────────────────────────────────────────────

export const ESCALAMIENTO_EN =
  'We understand your request. A member of our team will contact you personally very soon. Thank you for your patience!';

/** Cuando lo único que mandó es un adjunto que no se pudo leer y no hay nada más que decir. */
export const SIN_ADJUNTO_ES = 'Recibí su archivo, pero no logré abrirlo. ¿Me podría contar con palabras de qué se trata?';
export const SIN_ADJUNTO_EN = "I received your file but couldn't open it. Could you tell me in words what it's about?";

export interface IntencionTraspaso {
  motivo: string;
  resumen: string;
  urgente: boolean;
  /** 'herramienta' si la pidió el agente, 'promesa' si la detectó la red de seguridad, 'escalamiento' por palabras clave, 'marcador' por [TRANSFERIR_A_VENTAS]. */
  via: 'herramienta' | 'promesa' | 'escalamiento' | 'marcador';
}

export interface IntencionConsulta {
  fechas: string;
  personas: string;
  interes: string;
}

/** Lee la entrada de una herramienta sin confiar en que venga bien formada. */
export function leerTraspaso(input: unknown): Omit<IntencionTraspaso, 'via'> {
  const o = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
  return {
    motivo: typeof o.motivo === 'string' && o.motivo ? o.motivo : 'otro',
    resumen: typeof o.resumen === 'string' ? o.resumen.trim().slice(0, 600) : '',
    urgente: o.urgente === true,
  };
}

export function leerSilencio(input: unknown): IntencionSilencio {
  const o = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
  const motivo = (MOTIVOS_SILENCIO as readonly string[]).includes(String(o.motivo)) ? (o.motivo as MotivoNoResponder) : 'otro';
  return { motivo, nota: typeof o.nota === 'string' ? o.nota.trim().slice(0, 400) : '' };
}

export function leerConsulta(input: unknown): IntencionConsulta {
  const o = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
  const s = (v: unknown) => (typeof v === 'string' ? v.trim().slice(0, 200) : '');
  return { fechas: s(o.fechas), personas: s(o.personas), interes: s(o.interes) };
}

export const MOTIVO_TRASPASO: Record<string, string> = {
  pidio_persona: 'Pidió hablar con una persona',
  agencia: 'Agencia u operador',
  cotizacion: 'Pide cotización o disponibilidad',
  reserva_existente: 'Cambio en una reserva',
  pago: 'Pago o comprobante',
  urgente: 'Urgente',
  queja: 'Queja',
  sin_informacion: 'El bot no tenía la respuesta',
  otro: 'Necesita al equipo',
  promesa: 'El bot prometió que el equipo lo contacta',
  escalamiento: 'Pidió hablar con una persona',
  marcador: 'Cambio en una reserva',
};
