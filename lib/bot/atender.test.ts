import { describe, it, expect, vi, beforeEach } from 'vitest';

// El envío real por Zernio nunca corre en las pruebas.
vi.mock('@/lib/zernio/enviar', () => ({ enviarMensajeZernio: vi.fn(async () => ({ actividadId: 'salida-1' })) }));

import { enviarMensajeZernio } from '@/lib/zernio/enviar';
import { atenderTurno, dependenciasReales, palabrasDelHuesped, type Dependencias, type FilaLog, type TurnoBot } from './atender';
import type { FilaMensaje } from './rafaga';
import type { Contacto } from '@/lib/crm/tipos';
import type { ResultadoAgente } from './agente';
import { ESCALATION_RESPONSE } from '@/lib/agent-router';
import { CHATBOT_FALLBACK_MESSAGE } from '@/lib/review-constants';

const AHORA = Date.parse('2026-11-11T20:00:00Z');

const CONTACTO: Contacto = {
  id: 'c1',
  nombre: 'Ana',
  apellidos: 'Pérez',
  telefono: '+50688887777',
  email: null,
  empresa: null,
  tipo: 'prospecto',
  idioma: null,
  pais: null,
  ciudad: null,
  origen: 'whatsapp',
  atribucion: {},
  campos: {},
  etiquetas: [],
  responsable_id: null,
  foto_url: null,
  dnd: false,
  bot_pausado_hasta: null,
  bot_pausado_por: null,
  bandeja_leida_at: null,
  bandeja_archivada: false,
  ultimo_contacto_at: null,
  ultimo_entrante_at: null,
  ghl_id: null,
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
};

function entrante(id: string, contenido: string, segundos: number): FilaMensaje {
  return { id, tipo: 'whatsapp', direccion: 'entrante', contenido, datos: {}, autor: null, ocurrio_at: new Date(AHORA - 60_000 + segundos * 1000).toISOString() };
}

function respuesta(over: Partial<ResultadoAgente> = {}): ResultadoAgente {
  return {
    texto: 'Tenemos Estándar y Superior. ¿Para cuántas personas?',
    traspaso: null,
    consulta: null,
    herramientas: [],
    uso: { entrada: 100, cache_leidos: 2000, cache_escritos: 0, salida: 30, vueltas: 1 },
    error: null,
    silencio: null,
    notas: [],
    ...over,
  };
}

interface Fakes {
  deps: Dependencias;
  logs: FilaLog[];
  enviar: ReturnType<typeof vi.fn>;
  traspaso: ReturnType<typeof vi.fn>;
  consulta: ReturnType<typeof vi.fn>;
  agente: ReturnType<typeof vi.fn>;
  avisarFallo: ReturnType<typeof vi.fn>;
  avisarSinRespuesta: ReturnType<typeof vi.fn>;
  dormir: ReturnType<typeof vi.fn>;
}

function fakes(o: {
  mensajes?: FilaMensaje[] | (() => FilaMensaje[]);
  contacto?: Partial<Contacto> | (() => Partial<Contacto>);
  canales?: Partial<Record<'whatsapp' | 'instagram' | 'messenger', boolean>>;
  encendido?: boolean;
  agente?: ResultadoAgente;
  reclamar?: boolean;
  enviarFalla?: boolean;
  reserva?: boolean;
} = {}): Fakes {
  const logs: FilaLog[] = [];
  const enviar = vi.fn(async () => {
    if (o.enviarFalla) throw new Error('Zernio 403');
    return { actividadId: 'salida-1' };
  });
  const traspaso = vi.fn(async () => ({}));
  const consulta = vi.fn(async () => ({}));
  const agente = vi.fn(async () => o.agente ?? respuesta());
  const avisarFallo = vi.fn(async () => undefined);
  const avisarSinRespuesta = vi.fn(async () => undefined);
  const dormir = vi.fn(async () => undefined);
  const leerMensajes = () => (typeof o.mensajes === 'function' ? o.mensajes() : (o.mensajes ?? [entrante('m1', '¿Cuánto cuesta la noche?', 0)]));
  const leerContacto = () => ({ ...CONTACTO, ...(typeof o.contacto === 'function' ? o.contacto() : (o.contacto ?? {})) });
  const deps: Dependencias = {
    ahora: () => AHORA,
    dormir,
    botEncendido: async () => o.encendido ?? true,
    canales: async () => ({ whatsapp: true, instagram: false, messenger: false, ...(o.canales ?? {}) }),
    config: async () => ({ espera_segundos: 25, pausa_horas_traspaso: 12, crear_tarea: true, registrar_consultas: true, avisos_por_correo: false, silencio_tras_equipo_horas: 12, telefonos_prueba: [] }),
    contacto: async () => leerContacto(),
    mensajes: async () => leerMensajes(),
    respuestasRecientes: async () => 0,
    reclamar: async () => o.reclamar ?? true,
    textoDe: async (f) => f.contenido ?? '',
    reserva: async () =>
      o.reserva
        ? { id: 'R1', check_in: '2026-11-10T17:00:00Z', check_out: '2026-11-13T17:00:00Z', habitacion: 'Superior', adultos: 2, ninos: 0, estado: 'Book', momento: 'en_casa' as const }
        : null,
    evento: async () => ({ agentKey: 'bigday', isEnabled: true, keywords: ['big day'] }),
    prompt: async (k) => `PROMPT ${k}`,
    datosContexto: async (c, x) => ({
      ahora: new Date(AHORA),
      canal: x.canal,
      nombre: 'Ana Pérez',
      tipo: c.tipo,
      empresa: null,
      pais: null,
      etiquetas: [],
      idioma: x.idioma,
      primeraVez: x.primeraVez,
      reserva: x.reserva,
      estadiasAnteriores: 0,
      ultimaEstadia: null,
      oportunidad: null,
      notas: [],
      delEquipo: x.delEquipo,
      tareaPendiente: false,
    }),
    agente,
    enviar,
    registrarLog: async (f) => {
      logs.push(f);
    },
    traspaso,
    consulta,
    avisarFallo,
    avisarSinRespuesta,
    error: async () => undefined,
  };
  return { deps, logs, enviar, traspaso, consulta, agente, avisarFallo, avisarSinRespuesta, dormir };
}

const TURNO: TurnoBot = {
  db: {} as TurnoBot['db'],
  contacto: CONTACTO,
  canal: 'whatsapp',
  actividadId: 'm1',
  conversacionId: 'conv-1',
  cuentaId: 'cta-1',
};

beforeEach(() => vi.clearAllMocks());

describe('atenderTurno — puertas', () => {
  it('con el interruptor apagado no espera ni envía', async () => {
    const f = fakes({ encendido: false });
    expect(await atenderTurno(TURNO, f.deps)).toEqual({ estado: 'silencio', motivo: 'apagado' });
    expect(f.dormir).not.toHaveBeenCalled();
    expect(f.enviar).not.toHaveBeenCalled();
  });

  it('con el canal apagado (de fábrica) no contesta', async () => {
    const f = fakes({ canales: { whatsapp: false } });
    expect(await atenderTurno(TURNO, f.deps)).toEqual({ estado: 'silencio', motivo: 'canal_apagado' });
    expect(f.enviar).not.toHaveBeenCalled();
  });

  it('respeta la etiqueta "stop bot"', async () => {
    const f = fakes();
    const r = await atenderTurno({ ...TURNO, contacto: { ...CONTACTO, etiquetas: ['stop bot'] } }, f.deps);
    expect(r).toEqual({ estado: 'silencio', motivo: 'etiqueta' });
  });

  it('si el equipo pausó al bot durante la espera, no contesta', async () => {
    const f = fakes({ contacto: { bot_pausado_hasta: new Date(AHORA + 3600_000).toISOString() } });
    expect(await atenderTurno(TURNO, f.deps)).toEqual({ estado: 'silencio', motivo: 'pausado' });
    expect(f.dormir).toHaveBeenCalledWith(25_000);
    expect(f.agente).not.toHaveBeenCalled();
  });
});

describe('atenderTurno — ráfaga', () => {
  it('si llegó otro mensaje después, se calla y deja que conteste ese', async () => {
    const f = fakes({ mensajes: [entrante('m1', 'Hola', 0), entrante('m2', '¿precio?', 5)] });
    expect(await atenderTurno(TURNO, f.deps)).toEqual({ estado: 'no_toca', motivo: 'llego_otro' });
    expect(f.agente).not.toHaveBeenCalled();
  });

  it('el último mensaje contesta todos juntos, en un solo turno', async () => {
    const f = fakes({ mensajes: [entrante('m1', 'Hola', 0), entrante('m2', '¿precio para el 12?', 5)] });
    await atenderTurno({ ...TURNO, actividadId: 'm2' }, f.deps);
    const llamada = f.agente.mock.calls[0][0] as { mensajes: { role: string; content: string }[]; promptAgente: string };
    expect(llamada.mensajes).toEqual([{ role: 'user', content: 'Hola\n¿precio para el 12?' }]);
    expect(llamada.promptAgente).toBe('PROMPT ventas');
    expect(f.enviar).toHaveBeenCalledTimes(1);
    expect(f.logs[0].message_in).toBe('Hola\n¿precio para el 12?');
  });

  it('no contesta dos veces el mismo mensaje', async () => {
    const f = fakes({ reclamar: false });
    expect(await atenderTurno(TURNO, f.deps)).toEqual({ estado: 'no_toca', motivo: 'ya_atendido' });
  });

  it('si la persona escribió otra vez mientras Claude pensaba, la respuesta no sale', async () => {
    let lecturas = 0;
    const f = fakes({
      mensajes: () => (++lecturas === 1 ? [entrante('m1', 'Hola', 0)] : [entrante('m1', 'Hola', 0), entrante('m2', 'perdón, otra cosa', 20)]),
    });
    expect(await atenderTurno(TURNO, f.deps)).toEqual({ estado: 'no_toca', motivo: 'superado' });
    expect(f.enviar).not.toHaveBeenCalled();
  });
});

describe('atenderTurno — respuesta, registro y traspaso', () => {
  it('envía por la misma conversación y deja el log que lee la revisión', async () => {
    const f = fakes();
    const r = await atenderTurno(TURNO, f.deps);
    expect(r).toMatchObject({ estado: 'contestado', enviado: true, agente: 'ventas' });
    expect(f.enviar).toHaveBeenCalledWith({ contactoId: 'c1', canal: 'whatsapp', texto: respuesta().texto, conversacionId: 'conv-1', cuentaId: 'cta-1' });
    expect(f.logs[0]).toMatchObject({
      phone: '+50688887777',
      contact_id: 'c1',
      conversation_id: 'conv-1',
      canal: 'whatsapp',
      agente_usado: 'ventas',
      enviado: true,
      transferir_a_ventas: false,
      has_reservation: false,
    });
    expect(f.traspaso).not.toHaveBeenCalled();
  });

  it('un contacto sin teléfono queda con una identidad propia en el log (no "")', async () => {
    const f = fakes({ contacto: { telefono: null } });
    await atenderTurno({ ...TURNO, contacto: { ...CONTACTO, telefono: null } }, f.deps);
    expect(f.logs[0].phone).toBe('contacto:c1');
  });

  it('con reserva activa contesta Soporte', async () => {
    const f = fakes({ reserva: true });
    await atenderTurno(TURNO, f.deps);
    expect((f.agente.mock.calls[0][0] as { promptAgente: string }).promptAgente).toBe('PROMPT soporte');
    expect(f.logs[0].has_reservation).toBe(true);
  });

  it('pedir una persona: texto de escalamiento, sin Claude, y pasa al equipo', async () => {
    const f = fakes({ mensajes: [entrante('m1', 'quiero hablar con una persona', 0)] });
    const r = await atenderTurno(TURNO, f.deps);
    expect(f.agente).not.toHaveBeenCalled();
    expect(f.enviar.mock.calls[0][0]).toMatchObject({ texto: ESCALATION_RESPONSE });
    expect(r).toMatchObject({ agente: 'escalamiento' });
    expect(f.traspaso).toHaveBeenCalledTimes(1);
    expect(f.traspaso.mock.calls[0][0]).toMatchObject({ intencion: { via: 'escalamiento' }, claveUnica: 'traspaso:m1' });
    expect(f.logs[0].agente_usado).toBe('escalamiento');
  });

  it('escalamiento en inglés para quien escribe en inglés', async () => {
    const f = fakes({ mensajes: [entrante('m1', 'Can I talk to a human please?', 0)] });
    await atenderTurno(TURNO, f.deps);
    expect(String(f.enviar.mock.calls[0][0].texto)).toContain('team will contact you');
  });

  it('el agente llamó pasar_al_equipo: pausa, aviso y tarea después de enviar', async () => {
    const f = fakes({ agente: respuesta({ texto: 'Traslado su consulta al Departamento.', traspaso: { motivo: 'agencia', resumen: 'Agencia Swiss', urgente: false, via: 'herramienta' } }) });
    await atenderTurno(TURNO, f.deps);
    expect(f.traspaso).toHaveBeenCalledTimes(1);
    expect(f.logs[0].transferir_a_ventas).toBe(true);
    expect(f.enviar.mock.invocationCallOrder[0]).toBeLessThan(f.traspaso.mock.invocationCallOrder[0]);
  });

  it('red de seguridad: prometió el traslado sin llamar la herramienta', async () => {
    const f = fakes({ agente: respuesta({ texto: 'Voy a dar seguimiento con el Departamento de Ventas y Reservaciones.' }) });
    await atenderTurno(TURNO, f.deps);
    expect(f.traspaso.mock.calls[0][0]).toMatchObject({ intencion: { via: 'promesa' }, pausar: true });
    expect(f.logs[0].transferir_a_ventas).toBe(true);
  });

  it('si prometió pero sigue preguntando, avisa sin pausar', async () => {
    const f = fakes({ agente: respuesta({ texto: 'Lo reviso con el Departamento de Ventas y Reservaciones. ¿Buscan solo hospedaje?' }) });
    await atenderTurno(TURNO, f.deps);
    expect(f.traspaso.mock.calls[0][0]).toMatchObject({ intencion: { via: 'promesa' }, pausar: false });
  });

  it('en inglés el agente recibe la nota de idioma junto al mensaje', async () => {
    const f = fakes({ mensajes: [entrante('m1', 'Also does the standard room have a refrigerator?', 0)] });
    await atenderTurno(TURNO, f.deps);
    const llamada = f.agente.mock.calls[0][0] as { mensajes: { content: string }[] };
    expect(llamada.mensajes[0].content).toContain('Reply only in English');
    expect(f.logs[0].message_in).toBe('Also does the standard room have a refrigerator?');
  });

  it('registra la consulta si el agente la pidió', async () => {
    const f = fakes({ agente: respuesta({ consulta: { fechas: '12 al 14 dic', personas: '2', interes: 'hospedaje' } }) });
    await atenderTurno(TURNO, f.deps);
    expect(f.consulta).toHaveBeenCalledTimes(1);
  });

  it('si Claude falla manda la disculpa de siempre (la revisión la detecta) y avisa al equipo', async () => {
    const f = fakes({ agente: respuesta({ texto: '', error: 'overloaded' }) });
    await atenderTurno(TURNO, f.deps);
    expect(f.enviar.mock.calls[0][0]).toMatchObject({ texto: CHATBOT_FALLBACK_MESSAGE });
    expect(f.avisarFallo).toHaveBeenCalledTimes(1);
    expect(f.traspaso).not.toHaveBeenCalled();
  });

  it('si Zernio no deja enviar: log con enviado=false, aviso en la campana y sin pausar', async () => {
    const f = fakes({ enviarFalla: true, agente: respuesta({ traspaso: { motivo: 'agencia', resumen: '', urgente: false, via: 'herramienta' } }) });
    const r = await atenderTurno(TURNO, f.deps);
    expect(r).toMatchObject({ enviado: false });
    expect(f.logs[0].enviado).toBe(false);
    expect(f.logs[0].detalle.error_envio).toContain('403');
    expect(f.avisarFallo).toHaveBeenCalledTimes(1);
    expect(f.traspaso).not.toHaveBeenCalled();
  });

  it('pasa el historial con lo que escribió el equipo (fuera de la ventana en que el equipo atiende)', async () => {
    const f = fakes({
      mensajes: [
        entrante('m0', '¿Me mandan la cotización?', -14 * 3600),
        { id: 's0', tipo: 'whatsapp', direccion: 'saliente', contenido: 'Se la envío hoy.', datos: {}, autor: 'reservaciones@canonegrolodge.com', ocurrio_at: new Date(AHORA - 13 * 3600_000).toISOString() },
        entrante('m1', '¿ya la tienen?', 0),
      ],
    });
    await atenderTurno(TURNO, f.deps);
    const llamada = f.agente.mock.calls[0][0] as { mensajes: { role: string; content: string }[]; contexto: string };
    expect(llamada.mensajes.map((m) => m.role)).toEqual(['user', 'assistant', 'user']);
    expect(llamada.contexto).toContain('«Se la envío hoy.»');
  });
});

describe('atenderTurno — cuándo NO contestar (11 nov: Dixie y las despedidas)', () => {
  it('si una persona del equipo escribió hace poco, el bot no se mete ni llama a Claude', async () => {
    const f = fakes({
      mensajes: [
        { id: 's0', tipo: 'whatsapp', direccion: 'saliente', contenido: 'Me gustaría conversar con usted sobre el currículo', datos: {}, autor: 'ghl', ocurrio_at: new Date(AHORA - 33 * 60_000).toISOString() },
        entrante('m1', 'Buenos días me podia llamar tipo 4 y 40', 0),
      ],
    });
    const r = await atenderTurno(TURNO, f.deps);
    expect(r).toEqual({ estado: 'no_toca', motivo: 'equipo_atiende' });
    expect(f.agente).not.toHaveBeenCalled();
    expect(f.enviar).not.toHaveBeenCalled();
  });

  it('una despedida: el agente decide no contestar, no sale nada y queda en el registro', async () => {
    const f = fakes({
      mensajes: [entrante('m1', 'Perfecto muchas gracias', 0)],
      agente: respuesta({ texto: '', silencio: { motivo: 'cierre', nota: '' } }),
    });
    const r = await atenderTurno(TURNO, f.deps);
    expect(r).toEqual({ estado: 'no_toca', motivo: 'no_requiere' });
    expect(f.enviar).not.toHaveBeenCalled();
    expect(f.avisarFallo).not.toHaveBeenCalled();
    expect(f.avisarSinRespuesta).not.toHaveBeenCalled();
    expect(f.logs[0]).toMatchObject({ enviado: false, agente_usado: 'sin_respuesta', message_out: '' });
  });

  it('si el agente calla y además escribió algo, igual no sale nada', async () => {
    const f = fakes({ agente: respuesta({ texto: 'Con gusto.', silencio: { motivo: 'cierre', nota: '' } }) });
    await atenderTurno(TURNO, f.deps);
    expect(f.enviar).not.toHaveBeenCalled();
  });

  it('un tema que no es del lodge (currículum, proveedor): no contesta y avisa al equipo', async () => {
    const f = fakes({ agente: respuesta({ texto: '', silencio: { motivo: 'no_es_para_el_lodge', nota: 'Candidata a un puesto: pide que la llamen a las 4:40' } }) });
    await atenderTurno(TURNO, f.deps);
    expect(f.enviar).not.toHaveBeenCalled();
    expect(f.avisarSinRespuesta).toHaveBeenCalledWith(expect.objectContaining({ id: 'c1' }), 'whatsapp', 'Candidata a un puesto: pide que la llamen a las 4:40');
  });
});

describe('dependenciasReales', () => {
  it('envía con enviarMensajeZernio y autor "bot"', async () => {
    const db = {} as TurnoBot['db'];
    await dependenciasReales(db).enviar({ contactoId: 'c1', canal: 'instagram', texto: 'hola', conversacionId: 'cv', cuentaId: 'ct' });
    expect(enviarMensajeZernio).toHaveBeenCalledWith({ db, contactoId: 'c1', canal: 'instagram', texto: 'hola', autor: 'bot', conversacionId: 'cv', cuentaId: 'ct' });
  });
});

describe('palabrasDelHuesped', () => {
  it('usa lo escrito y lo transcrito, no la descripción de una foto', () => {
    const filas: FilaMensaje[] = [
      { ...entrante('a', '', 0), contenido: null },
      entrante('b', 'Is this the right road?', 1),
    ];
    const t = palabrasDelHuesped(filas, ['[El usuario envió una imagen. Descripción]: Un camino de lastre con un rótulo', 'Is this the right road?']);
    expect(t).toBe('\nIs this the right road?');
  });
});
