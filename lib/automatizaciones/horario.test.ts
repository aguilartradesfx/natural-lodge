import { describe, expect, it } from 'vitest';
import { horasHabilesEntre } from './horario';

// Costa Rica es UTC-6: las 7:00 de CR son las 13:00 UTC.
const cr = (fechaHora: string) => new Date(`${fechaHora}-06:00`);
const H = { inicio: 7, fin: 19 };

describe('horasHabilesEntre', () => {
  it('dentro del mismo día hábil', () => {
    expect(horasHabilesEntre(cr('2026-11-11T09:00:00'), cr('2026-11-11T13:30:00'), H)).toBe(4.5);
  });

  it('la noche no cuenta', () => {
    // 17:00 → 9:00 del día siguiente = 2 h (17–19) + 2 h (7–9).
    expect(horasHabilesEntre(cr('2026-11-11T17:00:00'), cr('2026-11-12T09:00:00'), H)).toBe(4);
  });

  it('un mensaje de madrugada empieza a contar a la hora de abrir', () => {
    expect(horasHabilesEntre(cr('2026-11-11T02:00:00'), cr('2026-11-11T08:00:00'), H)).toBe(1);
  });

  it('varios días', () => {
    expect(horasHabilesEntre(cr('2026-11-10T19:00:00'), cr('2026-11-12T19:00:00'), H)).toBe(24);
  });

  it('cero si el fin es antes que el inicio', () => {
    expect(horasHabilesEntre(cr('2026-11-12T09:00:00'), cr('2026-11-11T09:00:00'), H)).toBe(0);
  });
});
