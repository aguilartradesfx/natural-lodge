import { describe, expect, it } from 'vitest';
import { bloqueosDe, buscarPlantilla, configEfectiva, requisitosDe, type PlantillaResumen } from './catalogo';
import { ErrorConfig, sanearConfig } from './config';

const PLANTILLAS: PlantillaResumen[] = [
  { id: 'p1', nombre: '1 Welcome', asunto: 'Welcome', canal: 'correo' },
  { id: 'c1', nombre: 'Correo 1 · Presentación', asunto: 'A different side', canal: 'correo' },
  { id: 'c2', nombre: 'Correo 2 · Seguimiento', asunto: 'Following up', canal: 'correo' },
  { id: 'c3', nombre: 'Correo 3 · Seguimiento día 14', asunto: null, canal: 'correo' },
  { id: 'c4', nombre: 'Correo 4 · Último intento', asunto: '', canal: 'correo' },
  { id: 'r1', nombre: 'Pedir reseña', asunto: 'How was your stay?', canal: 'correo' },
];
const TODO = { correo: true, whatsapp: true, google: true };
const NADA = { correo: false, whatsapp: false, google: false };

describe('configEfectiva y requisitos', () => {
  it('los defectos del catálogo completan una fila con config vacía', () => {
    expect(configEfectiva('checkin_manana', {}).plantilla_correo).toBe('4 Arrival');
    expect(configEfectiva('checkin_manana', { plantilla_correo: 'p9' }).plantilla_correo).toBe('p9');
  });

  it('los requisitos salen de lo configurado', () => {
    expect(requisitosDe('checkin_hoy', configEfectiva('checkin_hoy', {}))).toEqual(['correo']);
    expect(requisitosDe('checkin_hoy', { plantilla_correo: null, plantilla_whatsapp: { nombre: 'llegada', idioma: 'es', parametros: [] } })).toEqual(['whatsapp']);
    expect(requisitosDe('pedir_resena', configEfectiva('pedir_resena', {}))).toEqual(['correo', 'google']);
    expect(requisitosDe('reserva_cancelada', configEfectiva('reserva_cancelada', {}))).toEqual([]);
    expect(requisitosDe('desconocida', {}, ['correo', 'otra'])).toEqual(['correo']);
  });

  it('busca plantillas por id o por nombre', () => {
    expect(buscarPlantilla(PLANTILLAS, 'p1')?.nombre).toBe('1 Welcome');
    expect(buscarPlantilla(PLANTILLAS, '1 Welcome')?.id).toBe('p1');
    expect(buscarPlantilla(PLANTILLAS, 'nada')).toBeNull();
  });
});

describe('bloqueosDe', () => {
  it('falta conectar el correo', () => {
    const b = bloqueosDe('reserva_confirmada', configEfectiva('reserva_confirmada', {}), NADA, PLANTILLAS);
    expect(b).toEqual([{ tipo: 'conexion', texto: 'Falta conectar: correo', enlace: '/conexiones' }]);
  });

  it('la secuencia avisa que los correos 3 y 4 no tienen asunto', () => {
    const b = bloqueosDe('prospeccion_secuencia', configEfectiva('prospeccion_secuencia', {}), TODO, PLANTILLAS);
    expect(b.map((x) => x.texto)).toEqual([
      'Correo 3: «Correo 3 · Seguimiento día 14» no tiene asunto y no se envía',
      'Correo 4: «Correo 4 · Último intento» no tiene asunto y no se envía',
    ]);
  });

  it('una plantilla que no existe', () => {
    const b = bloqueosDe('checkin_hoy', { plantilla_correo: 'Borrada' }, TODO, PLANTILLAS);
    expect(b[0].texto).toBe('Correo: la plantilla «Borrada» no existe');
  });

  it('pedir reseña necesita Google Business y el enlace', () => {
    const b = bloqueosDe('pedir_resena', { ...configEfectiva('pedir_resena', {}), enlace_resena: '' }, { ...TODO, google: false }, PLANTILLAS);
    expect(b.map((x) => x.texto)).toEqual(['Falta conectar: Google Business', 'Falta el enlace de reseñas de Google']);
  });

  it('las que maneja otra pantalla no muestran bloqueos', () => {
    expect(bloqueosDe('bot_responde', {}, NADA, PLANTILLAS)).toEqual([]);
  });

  it('sin bloqueos cuando todo está', () => {
    expect(bloqueosDe('checkout', { plantilla_correo: '1 Welcome' }, TODO, PLANTILLAS)).toEqual([]);
  });
});

describe('sanearConfig', () => {
  it('mensajes: guarda solo plantillas', () => {
    const c = sanearConfig('checkin_hoy', { plantilla_correo: ' p1 ', plantilla_whatsapp: { nombre: 'llegada', parametros: ['{{contact.first_name}}'] }, otra: 1 }, { vieja: true });
    expect(c).toEqual({ vieja: true, plantilla_correo: 'p1', plantilla_whatsapp: { nombre: 'llegada', idioma: 'es', parametros: ['{{contact.first_name}}'] } });
  });

  it('mensajes: plantilla de WhatsApp sin nombre queda en null', () => {
    expect(sanearConfig('checkin_hoy', { plantilla_correo: null, plantilla_whatsapp: { nombre: ' ' } }, {}).plantilla_whatsapp).toBeNull();
  });

  it('reseña: valida días y enlace', () => {
    expect(() => sanearConfig('pedir_resena', { dias_despues_checkout: 0 }, {})).toThrow(ErrorConfig);
    expect(() => sanearConfig('pedir_resena', { dias_despues_checkout: 3, enlace_resena: 'g.page/x' }, {})).toThrow('https://');
    expect(sanearConfig('pedir_resena', { dias_despues_checkout: '5', enlace_resena: 'https://g.page/x' }, {}).dias_despues_checkout).toBe(5);
  });

  it('secuencia: exige etiqueta y pasos con plantilla', () => {
    expect(() => sanearConfig('prospeccion_secuencia', { etiqueta: '', pasos: [] }, {})).toThrow('etiqueta');
    expect(() => sanearConfig('prospeccion_secuencia', { etiqueta: 'x', pasos: [{ plantilla: '', esperar_dias: 0 }] }, {})).toThrow('Correo 1');
    const c = sanearConfig('prospeccion_secuencia', { etiqueta: 'x', pasos: [{ plantilla: 'c1', esperar_dias: 0 }], max_por_dia: 10 }, {});
    expect(c.pasos).toEqual([{ plantilla: 'c1', esperar_dias: 0 }]);
    expect(c.max_por_dia).toBe(10);
  });

  it('sin respuesta: horario coherente y al menos un canal', () => {
    expect(() => sanearConfig('lead_sin_respuesta', { hora_inicio: 19, hora_fin: 7, canales: ['whatsapp'] }, {})).toThrow('cierre');
    expect(() => sanearConfig('lead_sin_respuesta', { canales: ['fax'] }, {})).toThrow('canal');
    expect(sanearConfig('lead_sin_respuesta', { horas: 6, canales: ['whatsapp', 'fax'] }, {})).toMatchObject({ horas: 6, canales: ['whatsapp'], prioridad: 'alta' });
  });

  it('las que no tienen editor no se configuran acá', () => {
    expect(() => sanearConfig('bot_responde', {}, {})).toThrow(ErrorConfig);
    expect(() => sanearConfig('reservas_orbe', {}, {})).toThrow(ErrorConfig);
  });
});
