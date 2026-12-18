// Red de seguridad: el modelo a veces escribe lo que va a hacer antes de llamar una
// herramienta ("Voy a llamar a la herramienta…", "I'll reply in English since that's how
// she wrote", "…según el protocolo"). Todo texto de la respuesta le llega a la persona, así
// que esas líneas se sacan antes de enviar. Lógica pura.
//
// Casos reales: 2-dic (Instagram, a "Know this bird?"), 13-dic y 16-dic (WhatsApp).

const PATRONES: RegExp[] = [
  // Habla de sus herramientas, del protocolo o de sus instrucciones.
  /herramienta|\btools?\b|registrar_consulta|pasar_al_equipo|no_responder|protocolo|\bprotocol\b|instrucciones del sistema|system prompt|contexto del crm|crm context/i,
  // Habla de la persona en tercera persona.
  /(?<![a-záéíóúñ])(el|la) (usuari[oa]|hu[eé]sped|client[ea])(?![a-záéíóúñ])/i,
  /\bthe (user|customer)\b|\bthe guest (is|was|wrote|asked|wants|seems|might|may|has)\b/i,
  /\b(she|he) (wrote|writes|is asking|asked|seems|might be|may be)\b|that'?s how (she|he|they) wrote/i,
  // Decide en qué idioma contestar.
  /\b(reply|respond|answer|write)\b[^.\n]{0,25}\bin (english|spanish)\b|(respondo|contesto|responder[eé]?|contestar[eé]?)[^.\n]{0,25} en (ingl[eé]s|espa[nñ]ol)/i,
  // Clasifica a la persona.
  /podr[ií]a tratarse de|sugiere que (podr[ií]a|es)|(might|could|may) be an? (agency|tour operator)/i,
];

const esNota = (linea: string) => PATRONES.some((re) => re.test(linea));

/** El texto sin las líneas que son notas internas, y las que se quitaron (para el registro). */
export function quitarNotasInternas(texto: string): { texto: string; quitadas: string[] } {
  const quitadas: string[] = [];
  const lineas = texto.split('\n').filter((l) => {
    if (l.trim() && esNota(l)) {
      quitadas.push(l.trim());
      return false;
    }
    return true;
  });
  if (!quitadas.length) return { texto, quitadas };
  return { texto: lineas.join('\n').replace(/\n{3,}/g, '\n\n').trim(), quitadas };
}

// Un saludo solo ("Buenos días", "Hola", "Hi"): abre la conversación y se contesta. El 11-dic
// Diego escribió "Buenos dias" y el asistente calló "sin contenido".
const SALUDO = /^(hola+|holi|ola|buen[oa]s?( (dias?|tardes?|noches?))?|saludos|hi|hello|hey|good (morning|afternoon|evening))\b/;

/** ¿El mensaje es solo un saludo (con, a lo sumo, un par de palabras más)? */
export function esSaludo(texto: string): boolean {
  const t = texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!t || t.split(' ').length > 5) return false;
  return SALUDO.test(t);
}
