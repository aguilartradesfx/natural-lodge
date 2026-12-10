// Estado del correo (Resend) para Sistema → Conexiones: de qué dominio sale, si ya recibe las
// respuestas, qué registros DNS faltan y si el webhook está puesto. Lógica pura; los datos los
// trae lib/correo/estado.ts de la API de Resend.

export interface RegistroResend {
  record: string;
  name: string;
  type: string;
  value: string;
  priority?: number | null;
  status: string;
}

export interface DominioResend {
  id: string;
  name: string;
  status: string;
  capabilities?: { sending?: string; receiving?: string };
  records?: RegistroResend[];
}

export interface WebhookResend {
  id: string;
  endpoint: string;
  events: string[];
  status?: string;
}

export interface RegistroFaltante {
  tipo: string;
  nombre: string;
  valor: string;
  prioridad: number | null;
}

export interface EstadoCorreo {
  configurado: boolean;
  desde: string | null;
  responderA: string | null;
  copiaA: string | null;
  envio: { dominio: string; verificado: boolean } | null;
  recepcion: { dominio: string; verificada: boolean; faltan: RegistroFaltante[] } | null;
  /** "Responder a" apunta al dominio que recibe Resend y ya está verificado. */
  respuestasEntran: boolean;
  webhook: { registrado: boolean; activo: boolean; faltan: string[] };
  secreto: boolean;
  urlWebhook: string;
  error: string | null;
}

/** Los eventos de Resend que usa el panel (lib/correo/resend-eventos.ts). */
export const EVENTOS_WEBHOOK_RESEND = ['email.received', 'email.bounced', 'email.complained'];

const dominioDe = (email: string | null) => (email ?? '').toLowerCase().split('@')[1] ?? '';

export function armarEstadoCorreo(e: {
  clave: boolean;
  desde: string | null;
  responderA: string | null;
  copiaA: string | null;
  secreto: boolean;
  dominios: DominioResend[];
  webhooks: WebhookResend[];
  urlWebhook: string;
  error: string | null;
}): EstadoCorreo {
  const deEnvio = e.dominios.find((d) => d.name.toLowerCase() === dominioDe(e.desde));
  const deRecepcion =
    e.dominios.find((d) => d.capabilities?.receiving === 'enabled' && d.name.toLowerCase() === dominioDe(e.responderA)) ??
    e.dominios.find((d) => d.capabilities?.receiving === 'enabled');
  const recepcionVerificada = !!deRecepcion && deRecepcion.status === 'verified';

  const w = e.webhooks.find((x) => x.endpoint === e.urlWebhook) ?? e.webhooks.find((x) => x.endpoint.endsWith('/api/webhooks/resend'));
  const faltanEventos = EVENTOS_WEBHOOK_RESEND.filter((ev) => !w?.events.includes(ev));

  return {
    configurado: e.clave && !!e.desde,
    desde: e.desde,
    responderA: e.responderA,
    copiaA: e.copiaA,
    envio: deEnvio ? { dominio: deEnvio.name, verificado: deEnvio.status === 'verified' } : null,
    recepcion: deRecepcion
      ? {
          dominio: deRecepcion.name,
          verificada: recepcionVerificada,
          faltan: (deRecepcion.records ?? [])
            .filter((r) => r.status !== 'verified')
            .map((r) => ({ tipo: r.type, nombre: r.name, valor: r.value, prioridad: r.priority ?? null })),
        }
      : null,
    respuestasEntran: recepcionVerificada && dominioDe(e.responderA) === deRecepcion!.name.toLowerCase(),
    webhook: { registrado: !!w, activo: !!w && (w.status ?? 'enabled') === 'enabled' && faltanEventos.length === 0, faltan: faltanEventos },
    secreto: e.secreto,
    urlWebhook: e.urlWebhook,
    error: e.error,
  };
}
