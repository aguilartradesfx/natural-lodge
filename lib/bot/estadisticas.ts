// Números del asistente para /bot, a partir de chatbot_logs. Lógica pura.

export interface FilaEstadistica {
  created_at: string;
  enviado: boolean | null;
  agente_usado: string | null;
  transferir_a_ventas: boolean | null;
  contact_id: string | null;
  phone: string | null;
}

export interface Estadisticas {
  /** Respuestas que salieron. */
  respuestas: number;
  /** Conversaciones que el bot pasó al equipo (escalamiento o traspaso). */
  alEquipo: number;
  /** Personas distintas atendidas. */
  personas: number;
  /** Respuestas por día, del más viejo al de hoy (hora de Costa Rica). */
  porDia: number[];
  /** Respuestas que no se pudieron enviar. */
  sinEnviar: number;
}

const TZ = 'America/Costa_Rica';
const diaCR = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(d);

export function calcularEstadisticas(filas: FilaEstadistica[], ahora: Date, dias = 7): Estadisticas {
  const claves: string[] = [];
  for (let i = dias - 1; i >= 0; i--) claves.push(diaCR(new Date(ahora.getTime() - i * 86_400_000)));
  const porDia = new Map(claves.map((k) => [k, 0]));
  const personas = new Set<string>();
  let respuestas = 0;
  let alEquipo = 0;
  let sinEnviar = 0;

  for (const f of filas) {
    const k = diaCR(new Date(f.created_at));
    if (!porDia.has(k)) continue;
    // Los logs viejos (GHL, antes de agosto) no tenían `enviado`: cuentan como enviados.
    const salio = f.enviado !== false;
    if (!salio) {
      sinEnviar++;
      continue;
    }
    respuestas++;
    porDia.set(k, (porDia.get(k) ?? 0) + 1);
    if (f.agente_usado === 'escalamiento' || f.transferir_a_ventas === true) alEquipo++;
    const quien = f.contact_id || f.phone;
    if (quien) personas.add(quien);
  }
  return { respuestas, alEquipo, personas: personas.size, porDia: claves.map((k) => porDia.get(k) ?? 0), sinEnviar };
}
