// Reglas de la secuencia de prospección (4 correos a 0/7/7/7 días que se detiene si la
// agencia responde). Lógica pura, sin base de datos: quién entra, en qué paso empieza,
// cuándo toca el siguiente y qué la detiene. La parte que lee y escribe está en secuencia.ts.

import { esRespuestaAutomatica } from './autorespuesta';

export interface PasoSecuencia {
  /** Id o nombre de la plantilla de correo. */
  plantilla: string;
  /** Días de espera desde el paso anterior (el primero, desde que entra). */
  esperar_dias: number;
}

export interface ConfigSecuencia {
  etiqueta: string;
  excluir_etiqueta: string;
  pasos: PasoSecuencia[];
  /** Días que sigue abierta después del último correo (una respuesta tardía todavía la detiene). */
  dias_espera_final: number;
  /** Máximo de correos por revisión diaria (Gmail corta a 200/día y pausa envíos masivos). */
  max_por_dia: number;
}

export const SECUENCIA_POR_DEFECTO: ConfigSecuencia = {
  etiqueta: 'secuencia-prospeccion',
  excluir_etiqueta: 'duplicado-revisar',
  pasos: [
    { plantilla: 'Correo 1 · Presentación', esperar_dias: 0 },
    { plantilla: 'Correo 2 · Seguimiento', esperar_dias: 7 },
    { plantilla: 'Correo 3 · Seguimiento día 14', esperar_dias: 7 },
    { plantilla: 'Correo 4 · Último intento', esperar_dias: 7 },
  ],
  dias_espera_final: 3,
  max_por_dia: 40,
};

const DIA = 86_400_000;

function entero(v: unknown, defecto: number, min: number, max: number): number {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() ? Number(v) : NaN;
  if (!Number.isFinite(n)) return defecto;
  return Math.min(max, Math.max(min, Math.round(n)));
}

/** La config guardada, completada con los valores por defecto y saneada. */
export function configSecuencia(raw: Record<string, unknown> | null | undefined): ConfigSecuencia {
  const r = raw ?? {};
  const pasosRaw = Array.isArray(r.pasos) ? (r.pasos as unknown[]) : SECUENCIA_POR_DEFECTO.pasos;
  const pasos = pasosRaw
    .map((p) => {
      const o = (p ?? {}) as Record<string, unknown>;
      return { plantilla: String(o.plantilla ?? '').trim(), esperar_dias: entero(o.esperar_dias, 7, 0, 90) };
    })
    .filter((p) => p.plantilla);
  return {
    etiqueta: String(r.etiqueta ?? SECUENCIA_POR_DEFECTO.etiqueta).trim() || SECUENCIA_POR_DEFECTO.etiqueta,
    excluir_etiqueta: String(r.excluir_etiqueta ?? SECUENCIA_POR_DEFECTO.excluir_etiqueta).trim(),
    pasos: pasos.length ? pasos : SECUENCIA_POR_DEFECTO.pasos,
    dias_espera_final: entero(r.dias_espera_final, SECUENCIA_POR_DEFECTO.dias_espera_final, 0, 60),
    max_por_dia: entero(r.max_por_dia, SECUENCIA_POR_DEFECTO.max_por_dia, 1, 200),
  };
}

export interface ContactoSecuencia {
  email: string | null;
  dnd: boolean;
  etiquetas: string[];
}

const minus = (xs: string[]) => new Set(xs.map((x) => x.trim().toLowerCase()));

/** ¿Puede entrar (o seguir) en la secuencia? */
export function puedeInscribirse(c: ContactoSecuencia, cfg: ConfigSecuencia): { ok: true } | { ok: false; motivo: string } {
  const tags = minus(c.etiquetas ?? []);
  if (!tags.has(cfg.etiqueta.toLowerCase())) return { ok: false, motivo: `Ya no tiene la etiqueta «${cfg.etiqueta}»` };
  if (cfg.excluir_etiqueta && tags.has(cfg.excluir_etiqueta.toLowerCase())) return { ok: false, motivo: `Tiene la etiqueta «${cfg.excluir_etiqueta}»` };
  if (c.dnd) return { ok: false, motivo: 'Está marcado como no contactar' };
  if (!c.email) return { ok: false, motivo: 'No tiene correo' };
  return { ok: true };
}

/** "Re: Following up — Caño Negro Lodge " → "following up — caño negro lodge". */
export function normalizarAsunto(a: string | null | undefined): string {
  let s = String(a ?? '').trim().toLowerCase();
  for (let i = 0; i < 4; i++) s = s.replace(/^(re|fw|fwd|rv|aw)\s*:\s*/i, '');
  return s.replace(/\s+/g, ' ').trim();
}

/**
 * En qué paso empieza alguien que ya recibió correos de la secuencia (por GHL, antes de la
 * migración): cuenta los primeros pasos cuyo asunto ya está en su historial de enviados.
 * Así nadie recibe dos veces el Correo 1.
 */
export function pasoInicialPorHistorial(
  asuntosPasos: (string | null)[],
  enviados: { asunto: string | null; at: string }[],
): { paso: number; ultimoEnvio: string | null } {
  const porAsunto = new Map<string, string>();
  for (const e of enviados) {
    const k = normalizarAsunto(e.asunto);
    if (!k) continue;
    const previo = porAsunto.get(k);
    if (!previo || previo < e.at) porAsunto.set(k, e.at);
  }
  let paso = 0;
  let ultimoEnvio: string | null = null;
  for (const a of asuntosPasos) {
    const k = normalizarAsunto(a);
    const at = k ? porAsunto.get(k) : undefined;
    if (!at) break;
    paso++;
    ultimoEnvio = at;
  }
  return { paso, ultimoEnvio };
}

/** Cuándo toca el primer envío de una inscripción nueva. */
export function primerEnvio(pasoInicial: number, ultimoEnvio: string | null, cfg: ConfigSecuencia, ahora: Date): Date {
  if (pasoInicial <= 0 || !ultimoEnvio) return new Date(ahora.getTime() + (cfg.pasos[0]?.esperar_dias ?? 0) * DIA);
  const espera = pasoInicial < cfg.pasos.length ? cfg.pasos[pasoInicial].esperar_dias : cfg.dias_espera_final;
  const t = Date.parse(ultimoEnvio) + espera * DIA;
  return new Date(Math.max(ahora.getTime(), Number.isFinite(t) ? t : ahora.getTime()));
}

/** Después de enviar el paso `indice` (0 = Correo 1): el paso siguiente y cuándo toca. */
export function siguienteProgramacion(indice: number, enviadoAt: Date, cfg: ConfigSecuencia): { paso: number; proximoAt: Date } {
  const paso = indice + 1;
  const espera = paso < cfg.pasos.length ? cfg.pasos[paso].esperar_dias : cfg.dias_espera_final;
  return { paso, proximoAt: new Date(enviadoAt.getTime() + espera * DIA) };
}

export type DecisionPaso = 'enviar' | 'esperar' | 'completar';

/** Qué hacer hoy con una inscripción activa. */
export function decidirPaso(i: { paso: number; proximo_at: string | null }, cfg: ConfigSecuencia, ahora: Date): DecisionPaso {
  const vence = i.proximo_at ? Date.parse(i.proximo_at) : 0;
  const toca = !Number.isFinite(vence) || vence <= ahora.getTime();
  if (i.paso >= cfg.pasos.length) return toca ? 'completar' : 'esperar';
  return toca ? 'enviar' : 'esperar';
}

export interface MensajeHistorial {
  id: string;
  tipo: string;
  direccion: 'entrante' | 'saliente' | null;
  ocurrio_at: string;
  asunto?: string | null;
  texto?: string | null;
}

const TIPOS_RESPUESTA = new Set(['correo', 'whatsapp', 'instagram', 'messenger', 'sms']);

/**
 * La primera respuesta real después de entrar a la secuencia (correo o cualquier mensaje
 * entrante), sin contar las automáticas. null si no respondió.
 */
export function primeraRespuesta(inscritoAt: string, mensajes: MensajeHistorial[]): MensajeHistorial | null {
  const desde = Date.parse(inscritoAt);
  return (
    [...mensajes]
      .filter((m) => m.direccion === 'entrante' && TIPOS_RESPUESTA.has(m.tipo) && Date.parse(m.ocurrio_at) > desde)
      .sort((a, b) => a.ocurrio_at.localeCompare(b.ocurrio_at))
      .find((m) => !(m.tipo === 'correo' && esRespuestaAutomatica({ asunto: m.asunto, texto: m.texto }))) ?? null
  );
}
