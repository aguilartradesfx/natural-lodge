import { describe, expect, it } from 'vitest';
import {
  ETIQUETA_3DIAS,
  ETIQUETA_CHECKOUT,
  ETIQUETA_HOY,
  ETIQUETA_MANANA,
  calcularEtapa,
  decidirAccion,
  fechaCR,
  hoyCR,
  noches,
  reservaActiva,
  sumarDias,
} from './ciclo';

// Orbe guarda check-in a las 15:00 y check-out a las 11:00, hora de Costa Rica.
const ci = (d: string) => `${d}T15:00:00-06:00`;
const co = (d: string) => `${d}T11:00:00-06:00`;

describe('calcularEtapa', () => {
  const hoy = '2026-11-11';

  it('check-in en 3 días, mañana y hoy', () => {
    expect(calcularEtapa(ci('2026-11-14'), co('2026-11-16'), hoy)).toBe(ETIQUETA_3DIAS);
    expect(calcularEtapa(ci('2026-11-12'), co('2026-11-14'), hoy)).toBe(ETIQUETA_MANANA);
    expect(calcularEtapa(ci('2026-11-11'), co('2026-11-13'), hoy)).toBe(ETIQUETA_HOY);
  });

  it('check-out ayer', () => {
    expect(calcularEtapa(ci('2026-11-08'), co('2026-11-10'), hoy)).toBe(ETIQUETA_CHECKOUT);
  });

  it('nada los demás días', () => {
    expect(calcularEtapa(ci('2026-11-13'), co('2026-11-15'), hoy)).toBeNull(); // 2 días
    expect(calcularEtapa(ci('2026-11-20'), co('2026-11-22'), hoy)).toBeNull();
    expect(calcularEtapa(ci('2026-11-09'), co('2026-11-12'), hoy)).toBeNull(); // en casa
    expect(calcularEtapa(null, null, hoy)).toBeNull();
  });

  it('el check-in manda sobre el check-out (estadía de una noche que empieza hoy)', () => {
    expect(calcularEtapa(ci('2026-11-11'), co('2026-11-10'), hoy)).toBe(ETIQUETA_HOY);
  });

  it('usa la fecha de Costa Rica aunque en UTC ya sea otro día', () => {
    // 2026-11-11 23:30 en Costa Rica = 2026-11-12 05:30 UTC.
    expect(fechaCR('2026-11-12T05:30:00Z')).toBe('2026-11-11');
    expect(hoyCR(new Date('2026-11-12T05:30:00Z'))).toBe('2026-11-11');
    expect(calcularEtapa('2026-11-12T05:30:00Z', null, '2026-11-08')).toBe(ETIQUETA_3DIAS);
  });
});

describe('utilidades del ciclo', () => {
  it('sumarDias cruza meses y años', () => {
    expect(sumarDias('2026-12-30', 3)).toBe('2027-01-02');
    expect(sumarDias('2026-03-01', -1)).toBe('2026-02-28');
  });

  it('noches', () => {
    expect(noches(ci('2027-01-07'), co('2027-01-10'))).toBe(3);
    expect(noches(null, co('2027-01-10'))).toBe(0);
  });

  it('Book, Commit y Modify son reservas vivas; Cancel no', () => {
    expect(['Book', 'Commit', 'Modify'].every(reservaActiva)).toBe(true);
    expect(reservaActiva('Cancel')).toBe(false);
    expect(reservaActiva(null)).toBe(false);
  });
});

describe('decidirAccion (webhook de Orbe)', () => {
  it('nueva reserva', () => {
    expect(decidirAccion(null, 'Book')).toBe('crear');
    expect(decidirAccion(null, 'Commit')).toBe('crear');
  });
  it('cambio de una reserva viva', () => {
    expect(decidirAccion('Book', 'Modify')).toBe('actualizar');
    expect(decidirAccion('Commit', 'Commit')).toBe('actualizar');
  });
  it('cancelación', () => {
    expect(decidirAccion('Commit', 'Cancel')).toBe('cancelar');
    expect(decidirAccion(null, 'Cancel')).toBe('cancelar');
  });
  it('una cancelada que se repite no hace nada; una cancelada que vuelve es nueva', () => {
    expect(decidirAccion('Cancel', 'Cancel')).toBe('sin_accion');
    expect(decidirAccion('Cancel', 'Book')).toBe('crear');
  });
  it('estado desconocido', () => {
    expect(decidirAccion('Book', 'Pending')).toBe('sin_accion');
  });
});
