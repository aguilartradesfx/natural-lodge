// Idioma del huésped, por turno.
//
// Los prompts ya dicen "respondé en el idioma del huésped", pero en los registros de
// agosto a noviembre el bot contestó en español a mensajes en inglés una y otra vez
// ("Also does the standard room have a refrigerator?" → "No, la habitación Estándar…",
// "Hello we never received a quote…" → "Buenos días. Voy a dar seguimiento…"). El prompt
// y el historial están en español y le ganan a esa línea. Detectar el idioma del último
// mensaje y decírselo explícitamente en el contexto lo corrige.
//
// Heurística simple con palabras frecuentes: solo distingue español e inglés, que es lo
// que escribe la gente del lodge. Sin señal clara devuelve null y manda la ficha.

export type Idioma = 'es' | 'en';

const EN = new Set(
  'the and you your is are was were have has had do does did we our us i my me it this that there here for with from to of on in at be can could would should will please thanks thank hello hi hey good morning afternoon evening night room rooms available availability booking book booked price prices how much what when where which who why tour tours guide quote looking forward stay staying arrive arriving people adults kids children dinner breakfast tonight tomorrow today also just still yes no not any some get got need want would like'
    .split(' '),
);

const ES = new Set(
  'el la los las un una unos unas y o pero que qué de del al en con por para es son está están estoy estamos fue hay tiene tienen tengo quiero queremos quisiera necesito podría puede pueden me mi mis nos su sus le les lo se si sí no muy más gracias hola buenos buenas días tardes noches habitación habitaciones disponible disponibilidad reserva reservar precio precios cuánto cuanto cuesta cómo como cuándo cuando dónde donde personas adultos niños tour tours guía cotización fechas fecha mañana hoy noche desayuno también solo todavía bien favor usted ustedes'
    .split(' '),
);

/** Palabras de un texto, en minúscula, sin signos ni emojis. */
function palabras(texto: string): string[] {
  return (texto || '')
    .toLowerCase()
    .replace(/https?:\/\/\S+/g, ' ')
    .split(/[^a-záéíóúüñ']+/i)
    .filter(Boolean);
}

/**
 * 'en' o 'es' si el texto lo deja claro; null si es muy corto, mixto o no tiene palabras
 * (un emoji, un número, un enlace).
 */
export function detectarIdioma(texto: string): Idioma | null {
  const ps = palabras(texto);
  if (ps.length === 0) return null;
  let en = 0;
  let es = 0;
  for (const p of ps) {
    if (EN.has(p)) en++;
    if (ES.has(p)) es++;
  }
  // Letras que solo usa el español: decisivas aunque haya pocas palabras ("¿Qué tal?").
  if (/[ñ¿¡áéíóú]/i.test(texto)) es += 2;
  if (en === es) return null;
  const total = en + es;
  // Una sola palabra conocida alcanza ("Thanks!", "Gracias"), pero no si hay empate de señales.
  if (total === 0) return null;
  return en > es ? 'en' : 'es';
}

/** Idioma con el que contestar: el del mensaje si es claro, si no el de la ficha. */
export function idiomaDeRespuesta(texto: string, idiomaFicha: string | null | undefined): Idioma | null {
  const detectado = detectarIdioma(texto);
  if (detectado) return detectado;
  const f = (idiomaFicha || '').toLowerCase();
  if (f.startsWith('en') || f.startsWith('ing')) return 'en';
  if (f.startsWith('es')) return 'es';
  return null;
}
