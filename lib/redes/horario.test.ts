import { describe, expect, it } from 'vitest';
import {
  crAUtc,
  cuadriculaMes,
  desfaseCrMin,
  diaCr,
  diasDeSemana,
  fechaValida,
  inicioSemana,
  moverADia,
  problemaProgramacion,
  sumarDias,
  sumarMeses,
  utcACr,
} from './horario';

describe('hora de Costa Rica ↔ UTC', () => {
  it('Costa Rica está a UTC−6 (sin horario de verano)', () => {
    expect(desfaseCrMin(new Date('2026-01-15T12:00:00Z'))).toBe(-360);
    expect(desfaseCrMin(new Date('2026-07-15T12:00:00Z'))).toBe(-360);
  });

  it('convierte la hora de pared de Costa Rica al instante UTC', () => {
    expect(crAUtc('2026-11-20', '09:30')).toBe('2026-11-20T15:30:00.000Z');
    expect(crAUtc('2026-11-20', '00:00')).toBe('2026-11-20T06:00:00.000Z');
  });

  it('las 7 p. m. del 31 de diciembre en Costa Rica ya son 1 de enero en UTC', () => {
    expect(crAUtc('2026-12-31', '19:00')).toBe('2027-01-01T01:00:00.000Z');
    expect(utcACr('2027-01-01T01:00:00.000Z')).toEqual({ fecha: '2026-12-31', hora: '19:00' });
  });

  it('ida y vuelta da lo mismo', () => {
    for (const [f, h] of [['2026-03-08', '02:15'], ['2026-11-01', '23:59'], ['2027-06-30', '12:00']]) {
      expect(utcACr(crAUtc(f, h))).toEqual({ fecha: f, hora: h });
    }
  });

  it('el día de Costa Rica de un instante de madrugada en UTC es el anterior', () => {
    expect(diaCr('2026-11-12T03:00:00Z')).toBe('2026-11-11');
  });

  it('rechaza fechas y horas inválidas', () => {
    expect(fechaValida('2026-02-30')).toBe(false);
    expect(() => crAUtc('2026-02-30', '10:00')).toThrow();
    expect(() => crAUtc('2026-02-10', '24:00')).toThrow();
    expect(() => crAUtc('2026-02-10', '9:30')).toThrow();
  });
});

describe('calendario', () => {
  it('suma días y meses cruzando años', () => {
    expect(sumarDias('2026-12-30', 3)).toBe('2027-01-02');
    expect(sumarMeses('2026-11-20', 2)).toBe('2027-01-01');
    expect(sumarMeses('2026-01-31', -1)).toBe('2025-12-01');
  });

  it('la semana empieza el lunes', () => {
    expect(inicioSemana('2026-11-11')).toBe('2026-11-09'); // miércoles → lunes 9
    expect(inicioSemana('2026-11-15')).toBe('2026-11-09'); // domingo → lunes anterior
    expect(diasDeSemana('2026-11-11')).toEqual(['2026-11-09', '2026-11-10', '2026-11-11', '2026-11-12', '2026-11-13', '2026-11-14', '2026-11-15']);
  });

  it('la cuadrícula del mes son semanas completas de lunes a domingo', () => {
    const nov = cuadriculaMes('2026-11-11');
    expect(nov[0]).toBe('2026-10-26');
    expect(nov.length % 7).toBe(0);
    expect(nov).toContain('2026-11-30');
    expect(nov[nov.length - 1]).toBe('2026-12-06');
    // Febrero 2027 empieza lunes y tiene 28 días: 4 semanas exactas.
    expect(cuadriculaMes('2027-02-01')).toHaveLength(28);
  });

  it('arrastrar a otro día conserva la hora de Costa Rica', () => {
    const original = crAUtc('2026-11-20', '09:30');
    expect(moverADia(original, '2026-11-24')).toBe(crAUtc('2026-11-24', '09:30'));
    expect(moverADia(original, '2026-11-24', '18:00')).toBe('2026-11-25T00:00:00.000Z');
  });
});

describe('problemaProgramacion', () => {
  const ahora = new Date('2026-11-11T18:00:00Z');
  it('acepta una hora futura con margen', () => {
    expect(problemaProgramacion('2026-11-12T15:00:00Z', ahora)).toBeNull();
  });
  it('rechaza el pasado y los próximos minutos', () => {
    expect(problemaProgramacion('2026-11-11T17:00:00Z', ahora)).toMatch(/futuro/);
    expect(problemaProgramacion('2026-11-11T18:02:00Z', ahora)).toMatch(/futuro/);
  });
  it('rechaza más de un año y fechas inválidas', () => {
    expect(problemaProgramacion('2028-01-01T00:00:00Z', ahora)).toMatch(/un año/);
    expect(problemaProgramacion('mañana', ahora)).toMatch(/no es válida/);
  });
});
