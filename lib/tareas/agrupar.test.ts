import { describe, expect, it } from 'vitest';
import {
  agruparTareas,
  claveDiaCR,
  diaRelativo,
  filtrarPorResponsable,
  horaPasada,
  isoDesdeLocalCR,
  localCRDesdeIso,
  ordenarHechas,
  soloFecha,
} from './agrupar';
import { validarTarea } from './validar';
import type { TareaLista } from './tipos';

function tarea(over: Partial<TareaLista>): TareaLista {
  return {
    id: 't',
    titulo: 'Llamar',
    notas: null,
    vence_at: null,
    prioridad: 'normal',
    hecha: false,
    hecha_at: null,
    responsable_id: null,
    creada_por: 'x@y.com',
    contacto: null,
    oportunidad_id: null,
    created_at: '2026-11-01T12:00:00Z',
    ...over,
  };
}

// 11 nov 2026, 3:00 p. m. en Costa Rica (21:00 UTC).
const AHORA = new Date('2026-11-11T21:00:00Z');

describe('claveDiaCR', () => {
  it('usa el día de Costa Rica, no el de UTC', () => {
    // 12 nov 03:00 UTC = 11 nov 9:00 p. m. en Costa Rica
    expect(claveDiaCR('2026-11-12T03:00:00Z')).toBe('2026-11-11');
    expect(claveDiaCR('2026-11-12T06:00:00Z')).toBe('2026-11-12');
  });
});

describe('agruparTareas', () => {
  it('reparte en vencidas, hoy, próximas y sin fecha (hora de Costa Rica)', () => {
    const g = agruparTareas(
      [
        tarea({ id: 'ayer', vence_at: '2026-11-10T20:00:00Z' }),
        tarea({ id: 'hoy-temprano', vence_at: '2026-11-11T14:00:00Z' }), // 8 a. m. CR: pasó la hora pero sigue siendo hoy
        tarea({ id: 'hoy-noche', vence_at: '2026-11-12T03:00:00Z' }), // 9 p. m. CR del 11
        tarea({ id: 'manana', vence_at: '2026-11-12T15:00:00Z' }),
        tarea({ id: 'sin' }),
        tarea({ id: 'hecha', vence_at: '2026-11-10T20:00:00Z', hecha: true }),
      ],
      AHORA,
    );
    expect(g.vencidas.map((t) => t.id)).toEqual(['ayer']);
    expect(g.hoy.map((t) => t.id)).toEqual(['hoy-temprano', 'hoy-noche']);
    expect(g.proximas.map((t) => t.id)).toEqual(['manana']);
    expect(g.sin_fecha.map((t) => t.id)).toEqual(['sin']);
  });

  it('una tarea de GHL con solo fecha (medianoche CR) es "hoy" todo el día, no vencida', () => {
    const g = agruparTareas([tarea({ id: 'ghl', vence_at: '2026-11-11T06:00:00Z' })], AHORA);
    expect(g.hoy.map((t) => t.id)).toEqual(['ghl']);
    expect(g.vencidas).toEqual([]);
  });

  it('a la misma hora, la de prioridad alta primero; sin fecha: alta primero y luego la más nueva', () => {
    const g = agruparTareas(
      [
        tarea({ id: 'n', vence_at: '2026-11-13T15:00:00Z' }),
        tarea({ id: 'a', vence_at: '2026-11-13T15:00:00Z', prioridad: 'alta' }),
        tarea({ id: 'vieja', created_at: '2026-10-01T00:00:00Z' }),
        tarea({ id: 'nueva', created_at: '2026-11-10T00:00:00Z' }),
        tarea({ id: 'urgente', created_at: '2026-09-01T00:00:00Z', prioridad: 'alta' }),
      ],
      AHORA,
    );
    expect(g.proximas.map((t) => t.id)).toEqual(['a', 'n']);
    expect(g.sin_fecha.map((t) => t.id)).toEqual(['urgente', 'nueva', 'vieja']);
  });
});

describe('hechas y filtros', () => {
  it('ordenarHechas: la más reciente arriba y solo las hechas', () => {
    const r = ordenarHechas([
      tarea({ id: 'p' }),
      tarea({ id: 'h1', hecha: true, hecha_at: '2026-11-01T00:00:00Z' }),
      tarea({ id: 'h2', hecha: true, hecha_at: '2026-11-05T00:00:00Z' }),
    ]);
    expect(r.map((t) => t.id)).toEqual(['h2', 'h1']);
  });
  it('filtrarPorResponsable: todo el equipo, una persona o sin asignar', () => {
    const lista = [tarea({ id: 'a', responsable_id: 'r1' }), tarea({ id: 'b', responsable_id: 'r2' }), tarea({ id: 'c' })];
    expect(filtrarPorResponsable(lista, '').map((t) => t.id)).toEqual(['a', 'b', 'c']);
    expect(filtrarPorResponsable(lista, 'r1').map((t) => t.id)).toEqual(['a']);
    expect(filtrarPorResponsable(lista, 'sin').map((t) => t.id)).toEqual(['c']);
  });
});

describe('fechas del formulario', () => {
  it('datetime-local en hora de Costa Rica ida y vuelta', () => {
    expect(isoDesdeLocalCR('2026-11-08T10:00')).toBe('2026-11-08T16:00:00.000Z');
    expect(localCRDesdeIso('2026-11-08T16:00:00.000Z')).toBe('2026-11-08T10:00');
    expect(isoDesdeLocalCR('mañana')).toBeNull();
  });
  it('soloFecha: medianoche en Costa Rica', () => {
    expect(soloFecha('2026-10-13T06:00:00Z')).toBe(true);
    expect(soloFecha('2026-10-13T15:30:00Z')).toBe(false);
  });
  it('horaPasada y diaRelativo', () => {
    expect(horaPasada(tarea({ vence_at: '2026-11-11T14:00:00Z' }), AHORA)).toBe(true);
    expect(horaPasada(tarea({ vence_at: '2026-11-11T23:00:00Z' }), AHORA)).toBe(false);
    expect(horaPasada(tarea({ vence_at: '2026-11-11T14:00:00Z', hecha: true }), AHORA)).toBe(false);
    expect(diaRelativo('2026-11-11T23:00:00Z', AHORA)).toBe('Hoy');
    expect(diaRelativo('2026-11-12T15:00:00Z', AHORA)).toBe('Mañana');
    expect(diaRelativo('2026-11-10T15:00:00Z', AHORA)).toBe('Ayer');
    expect(diaRelativo('2026-11-20T15:00:00Z', AHORA)).toBeNull();
  });
});

describe('validarTarea', () => {
  it('crear exige título; prioridad normal por defecto', () => {
    expect(() => validarTarea({}, false)).toThrow(/qué hay que hacer/);
    expect(validarTarea({ titulo: ' Llamar a Ana ' }, false)).toEqual({ titulo: 'Llamar a Ana', prioridad: 'normal' });
  });
  it('limpia ids vacíos y fechas', () => {
    expect(validarTarea({ contacto_id: '', responsable_id: null, vence_at: '' }, true)).toEqual({ contacto_id: null, responsable_id: null, vence_at: null });
    expect(validarTarea({ vence_at: '2026-11-08T10:00:00-06:00' }, true)).toEqual({ vence_at: '2026-11-08T16:00:00.000Z' });
  });
  it('rechaza datos raros', () => {
    expect(() => validarTarea({ prioridad: 'urgente' }, true)).toThrow(/Prioridad/);
    expect(() => validarTarea({ contacto_id: 'abc' }, true)).toThrow(/contacto/);
    expect(() => validarTarea({ hecha: 'si' }, true)).toThrow(/Estado/);
    expect(() => validarTarea({ vence_at: 'pronto' }, true)).toThrow(/fecha/);
  });
});
