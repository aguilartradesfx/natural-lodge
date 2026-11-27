import { describe, expect, it } from 'vitest';
import { bajadaDelDia, deltaPorcentual, plural, suma, ventanas } from './calculos';

const serie = (valores: number[]) => valores.map((n, i) => ({ dia: `2026-11-${String(i + 1).padStart(2, '0')}`, n }));

describe('deltaPorcentual', () => {
  it('calcula la variación redondeada', () => {
    expect(deltaPorcentual(150, 100)).toBe(50);
    expect(deltaPorcentual(50, 100)).toBe(-50);
    expect(deltaPorcentual(100, 100)).toBe(0);
    expect(deltaPorcentual(1, 3)).toBe(-67);
  });

  it('sin periodo anterior no hay variación', () => {
    expect(deltaPorcentual(10, 0)).toBeNull();
    expect(deltaPorcentual(10, null)).toBeNull();
    expect(deltaPorcentual(10, undefined)).toBeNull();
  });
});

describe('ventanas', () => {
  it('separa los últimos 7 días de los 7 anteriores', () => {
    const s = serie([1, 1, 1, 1, 1, 1, 1, 2, 2, 2, 2, 2, 2, 2]);
    expect(ventanas(s)).toEqual({ actuales: 14, previos: 7 });
  });

  it('con una serie corta no compara', () => {
    expect(ventanas(serie([3, 4, 5]))).toEqual({ actuales: 12, previos: null });
  });

  it('acepta otro largo de ventana', () => {
    expect(ventanas(serie([1, 2, 3, 4]), 2)).toEqual({ actuales: 7, previos: 3 });
  });
});

describe('plural y suma', () => {
  it('formatea en español de Costa Rica', () => {
    expect(plural(1, 'llega', 'llegan')).toBe('1 llega');
    expect(plural(2, 'llega', 'llegan')).toBe('2 llegan');
    expect(plural(0, 'tarea', 'tareas')).toBe('0 tareas');
    expect(suma([1, 2, 3])).toBe(6);
  });
});

describe('bajadaDelDia', () => {
  const nada = { llegan: 0, seVan: 0, personasEnCasa: 0, esperan: 0, vencidas: 0 };

  it('junta lo importante del día', () => {
    expect(bajadaDelDia({ ...nada, llegan: 2, seVan: 1, esperan: 5 })).toBe('2 llegan hoy · 1 se va · 5 esperan respuesta.');
  });

  it('usa singular y plural', () => {
    expect(bajadaDelDia({ ...nada, llegan: 1, esperan: 1 })).toBe('1 llega hoy · 1 espera respuesta.');
  });

  it('sin llegadas ni salidas cuenta a los huéspedes en casa', () => {
    expect(bajadaDelDia({ ...nada, personasEnCasa: 4, vencidas: 1 })).toBe('4 huéspedes en casa · 1 tarea vencida.');
  });

  it('como mucho tres cosas', () => {
    expect(bajadaDelDia({ llegan: 1, seVan: 1, personasEnCasa: 3, esperan: 2, vencidas: 4 })).toBe('1 llega hoy · 1 se va · 2 esperan respuesta.');
  });

  it('un día sin nada', () => {
    expect(bajadaDelDia(nada)).toBe('Todo tranquilo en el lodge.');
  });
});
