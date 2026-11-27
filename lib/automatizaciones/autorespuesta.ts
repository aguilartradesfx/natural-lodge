// ¿Es una respuesta automática? (fuera de oficina, vacaciones, acuse de recibo). Lógica pura.
//
// La secuencia de prospección se detiene cuando la agencia responde, pero un "Out of office"
// no es una respuesta: el WF2 de GHL filtraba esos textos y acá se hace lo mismo. Ante la
// duda (sin texto que revisar), cuenta como respuesta: es mejor dejar de escribir que insistir.

export interface MensajeEntrante {
  asunto?: string | null;
  texto?: string | null;
  /** Cabeceras del correo si vienen (Auto-Submitted, X-Autoreply, Precedence). */
  cabeceras?: Record<string, string | null | undefined> | null;
  /** Remitente, si se conoce. */
  de?: string | null;
}

const ASUNTO_AUTOMATICO: RegExp[] = [
  /^\s*(auto(matic)?[\s_-]*(reply|response|antwort|r[eé]ponse|risposta|respuesta)\b)/i,
  /^\s*automatic\s+reply/i,
  /^\s*autoreply\b/i,
  /\bout\s+of\s+(the\s+)?office\b/i,
  /^\s*ooo\b/i,
  /\babsence\s+(notice|notification)\b/i,
  /\babwesenheit/i,
  /\bvacation\s+(reply|response|notice)\b/i,
  /\bon\s+(annual\s+)?leave\b/i,
  /\baway\s+from\s+(the\s+|my\s+)?(office|desk)\b/i,
  /respuesta\s+autom[aá]tica/i,
  /fuera\s+de\s+(la\s+)?oficina/i,
  /r[eé]ponse\s+automatique/i,
  /\bautosvar\b/i,
  /\bdelivery\s+status\s+notification\b/i,
  /\bundeliver(able|ed)\b/i,
  /\bmail\s+delivery\s+(failed|failure|subsystem)\b/i,
  /\breturned\s+mail\b/i,
  /\bread:\s/i,
  /\bthank\s+you\s+for\s+(contacting|your\s+(email|message|inquiry))\b.*\b(received|we\s+will)\b/i,
];

const TEXTO_AUTOMATICO: RegExp[] = [
  /\b(i\s+am|i'm|i\s+will\s+be)\s+(currently\s+)?(out\s+of\s+(the\s+)?office|away|on\s+(vacation|holiday|leave|annual\s+leave|maternity|paternity))\b/i,
  /\bi\s+(will\s+)?(return|be\s+back)\s+(to\s+the\s+office\s+)?on\b/i,
  /\b(limited|no)\s+access\s+to\s+(my\s+)?e-?mail\b/i,
  /\bthis\s+is\s+an\s+auto(mated|matic)?(-generated)?\s+(response|reply|message|email|notification)\b/i,
  /\bauto(mated|matic)\s+(response|reply)\b/i,
  /\bplease\s+do\s+not\s+reply\s+to\s+this\s+(e-?mail|message)\b/i,
  /\bwe\s+have\s+received\s+your\s+(e-?mail|message|inquiry)\s+and\s+will\b/i,
  /\bestoy\s+fuera\s+de\s+(la\s+)?oficina\b/i,
  /\bno\s+estar[eé]\s+disponible\b/i,
  /\brespuesta\s+autom[aá]tica\b/i,
  /\bje\s+suis\s+absent/i,
];

const REMITENTE_AUTOMATICO = /^(mailer-daemon|postmaster|no-?reply|do-?not-?reply|notifications?)@/i;

export function esRespuestaAutomatica(m: MensajeEntrante): boolean {
  const cab = Object.fromEntries(Object.entries(m.cabeceras ?? {}).map(([k, v]) => [k.toLowerCase(), String(v ?? '').toLowerCase()]));
  const autoSubmitted = cab['auto-submitted'];
  if (autoSubmitted && autoSubmitted !== 'no') return true;
  if (cab['x-autoreply'] || cab['x-autorespond'] || cab['x-auto-response-suppress']?.includes('all')) return true;
  if (['auto_reply', 'bulk', 'junk', 'list'].includes(cab['precedence'] ?? '')) return true;

  if (m.de && REMITENTE_AUTOMATICO.test(m.de.trim())) return true;

  const asunto = (m.asunto ?? '').trim();
  if (asunto && ASUNTO_AUTOMATICO.some((r) => r.test(asunto))) return true;

  // Solo el comienzo del texto: una respuesta real puede citar un "out of office" viejo abajo.
  const texto = (m.texto ?? '').slice(0, 1200);
  if (texto && TEXTO_AUTOMATICO.some((r) => r.test(texto))) return true;
  return false;
}

/** ¿Pide que no le escriban más? (CASL: hay que respetarlo). */
export function pideBaja(m: MensajeEntrante): boolean {
  const t = `${m.asunto ?? ''}\n${(m.texto ?? '').slice(0, 600)}`;
  return /\b(unsubscribe|remove\s+me|take\s+me\s+off|stop\s+(e-?mailing|sending|contacting)|do\s+not\s+(e-?mail|contact)\s+me|darme\s+de\s+baja|no\s+me\s+escriban)\b/i.test(t);
}
