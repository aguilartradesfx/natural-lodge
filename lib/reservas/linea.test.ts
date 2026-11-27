import { describe, expect, it } from 'vitest';
import { diaDeFecha, esSoloFecha, lineaDeTiempo, type EntradaLinea } from './linea';

describe('esSoloFecha', () => {
  it('reconoce las fechas sin hora que manda Orbe', () => {
    expect(esSoloFecha('2026-11-02T00:00:00+00:00')).toBe(true);
    expect(esSoloFecha('2026-07-16T12:00:00Z')).toBe(true);
    expect(esSoloFecha('2026-07-16T13:55:00Z')).toBe(false);
    expect(esSoloFecha('2026-11-04T15:00:00-06:00')).toBe(false);
    expect(esSoloFecha(null)).toBe(false);
    expect(esSoloFecha('no es fecha')).toBe(false);
  });

  it('una fecha sin hora conserva su día (no el anterior de Costa Rica)', () => {
    expect(diaDeFecha('2026-11-02T00:00:00Z')).toBe('2026-11-02');
    // Con hora real manda Costa Rica: 03:00 UTC del 12 = 21:00 del 11.
    expect(diaDeFecha('2026-11-12T03:00:00Z')).toBe('2026-11-11');
  });
});

const base: EntradaLinea = {
  reserva: { estado: 'Commit', check_in: '2026-11-16T15:00:00-06:00', check_out: '2026-11-18T11:00:00-06:00', fecha_creacion_reserva: '2026-11-02T00:00:00Z' },
  avisosOrbe: [],
  etiquetas: [],
  ejecuciones: [],
};

describe('lineaDeTiempo', () => {
  it('ordena creación, avisos, etiquetas, automatizaciones y estadía', () => {
    const ev = lineaDeTiempo(
      {
        ...base,
        avisosOrbe: [
          { created_at: '2026-11-02T20:00:00Z', estado: 'Book', check_in: base.reserva.check_in, check_out: base.reserva.check_out, monto_total: 300, repeticiones: 1 },
          { created_at: '2026-11-05T20:00:00Z', estado: 'Modify', check_in: base.reserva.check_in, check_out: base.reserva.check_out, monto_total: 321, repeticiones: 2 },
        ],
        etiquetas: [{ id: 7, etiqueta_anterior: '🏨 reserva activa', etiqueta_nueva: '⏳ check-in: 3 días', fecha_envio: '2026-11-13T21:00:00Z' }],
        ejecuciones: [{ id: 'a', estado: 'ok', detalle: 'Correo enviado', created_at: '2026-11-13T21:00:05Z', automatizacion: { nombre: 'Recordatorio de llegada' } }],
      },
      new Date('2026-11-17T12:00:00Z'),
    );
    expect(ev.map((e) => e.tipo)).toEqual(['creada', 'orbe', 'orbe', 'etiqueta', 'automatizacion', 'checkin', 'checkout']);
    expect(ev[0].soloFecha).toBe(true);
    expect(ev[1].titulo).toBe('Orbe avisó la reserva · reservada');
    expect(ev[2].titulo).toBe('Orbe la marcó modificada');
    expect(ev[2].detalle).toBe('Cambió el monto · Orbe lo mandó 2 veces');
    expect(ev[3].titulo).toBe('Etiqueta: ⏳ check-in: 3 días');
    expect(ev[3].detalle).toBe('Antes: 🏨 reserva activa');
    expect(ev[4].titulo).toBe('Recordatorio de llegada');
    // A mitad de la estadía: ya llegó, todavía no se va.
    expect(ev[5]).toMatchObject({ titulo: 'Llegó (check-in)', futuro: false });
    expect(ev[6]).toMatchObject({ titulo: 'Se va (check-out)', futuro: true });
  });

  it('la creación sin hora va al principio de su día aunque en Costa Rica caiga el anterior', () => {
    const ev = lineaDeTiempo(
      {
        ...base,
        avisosOrbe: [{ created_at: '2026-11-02T08:00:00Z', estado: 'Book', check_in: null, check_out: null, monto_total: null, repeticiones: 1 }],
      },
      new Date('2026-11-03T12:00:00Z'),
    );
    expect(ev.slice(0, 2).map((e) => e.tipo)).toEqual(['creada', 'orbe']);
  });

  it('marca las automatizaciones que fallaron o no se enviaron', () => {
    const ev = lineaDeTiempo(
      {
        ...base,
        ejecuciones: [
          { id: '1', estado: 'error', detalle: 'Sin correo', created_at: '2026-11-03T10:00:00Z', automatizacion: { nombre: 'Bienvenida' } },
          { id: '2', estado: 'omitida', detalle: null, created_at: '2026-11-03T11:00:00Z', automatizacion: null },
        ],
      },
      new Date('2026-11-03T12:00:00Z'),
    );
    const autos = ev.filter((e) => e.tipo === 'automatizacion');
    expect(autos.map((e) => [e.titulo, e.tono])).toEqual([
      ['Bienvenida · falló', 'rojo'],
      ['Automatización · no se envió', 'gris'],
    ]);
  });

  it('una cancelada no muestra check-in ni check-out', () => {
    const ev = lineaDeTiempo({ ...base, reserva: { ...base.reserva, estado: 'Cancel' } }, new Date('2026-11-03T12:00:00Z'));
    expect(ev.map((e) => e.tipo)).toEqual(['creada']);
  });

  it('cambio de fechas entre avisos', () => {
    const ev = lineaDeTiempo(
      {
        ...base,
        avisosOrbe: [
          { created_at: '2026-11-02T20:00:00Z', estado: 'Book', check_in: '2026-11-16T15:00:00-06:00', check_out: '2026-11-18T11:00:00-06:00', monto_total: 300, repeticiones: 1 },
          { created_at: '2026-11-04T20:00:00Z', estado: 'Modify', check_in: '2026-11-17T15:00:00-06:00', check_out: '2026-11-19T11:00:00-06:00', monto_total: 300, repeticiones: 1 },
        ],
      },
      new Date('2026-11-05T12:00:00Z'),
    );
    expect(ev.find((e) => e.titulo === 'Orbe la marcó modificada')?.detalle).toBe('Cambiaron las fechas');
  });
});
