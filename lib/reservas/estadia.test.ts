import { describe, expect, it } from 'vitest';
import {
  agruparPorMes,
  canalReserva,
  claveDiaCR,
  diasEntre,
  duermeHoy,
  esPrueba,
  estadoEstadia,
  estadoOrbe,
  etiquetaHabitacion,
  etiquetaMes,
  filtroBusqueda,
  habitacionTexto,
  historialOrbe,
  inicioDiaCR,
  monto,
  noches,
  nombreHuesped,
  personasTexto,
  sumarDias,
  textoEstadia,
} from './estadia';

// Orbe guarda el check-in a las 15:00 y el check-out a las 11:00 de Costa Rica (UTC−6).
const ci = (dia: string) => `${dia}T15:00:00-06:00`;
const co = (dia: string) => `${dia}T11:00:00-06:00`;
const res = (entra: string | null, sale: string | null, estado = 'Book') => ({
  estado,
  check_in: entra ? ci(entra) : null,
  check_out: sale ? co(sale) : null,
});

describe('fechas de Costa Rica', () => {
  it('toma el día de Costa Rica, no el de UTC', () => {
    // 02:30 UTC del 12 = 20:30 del 11 en Costa Rica.
    expect(claveDiaCR('2026-11-12T02:30:00Z')).toBe('2026-11-11');
    expect(claveDiaCR('2026-11-12T06:00:00Z')).toBe('2026-11-12');
  });

  it('suma días cruzando meses y años', () => {
    expect(sumarDias('2026-11-30', 1)).toBe('2026-12-01');
    expect(sumarDias('2026-12-31', 1)).toBe('2027-01-01');
    expect(sumarDias('2026-03-01', -1)).toBe('2026-02-28');
  });

  it('cuenta días entre claves', () => {
    expect(diasEntre('2026-11-11', '2026-11-16')).toBe(5);
    expect(diasEntre('2026-11-16', '2026-11-11')).toBe(-5);
    expect(diasEntre('2026-12-30', '2027-01-02')).toBe(3);
  });

  it('arma la medianoche de Costa Rica', () => {
    expect(new Date(inicioDiaCR('2026-11-11')).toISOString()).toBe('2026-11-11T06:00:00.000Z');
  });
});

describe('estadoEstadia', () => {
  const hoy = '2026-11-11';

  it('clasifica cada momento de la estadía', () => {
    expect(estadoEstadia(res('2026-11-16', '2026-11-18'), hoy)).toBe('proxima');
    expect(estadoEstadia(res('2026-11-11', '2026-11-13'), hoy)).toBe('llega_hoy');
    expect(estadoEstadia(res('2026-11-09', '2026-11-13'), hoy)).toBe('en_casa');
    expect(estadoEstadia(res('2026-11-09', '2026-11-11'), hoy)).toBe('se_va_hoy');
    expect(estadoEstadia(res('2026-11-04', '2026-11-07'), hoy)).toBe('pasada');
  });

  it('las canceladas y las sin fechas no entran en el calendario', () => {
    expect(estadoEstadia(res('2026-11-11', '2026-11-13', 'Cancel'), hoy)).toBe('cancelada');
    expect(estadoEstadia(res(null, '2026-11-13'), hoy)).toBe('sin_fechas');
  });

  it('un día de uso (entra y sale el mismo día) cuenta como llegada', () => {
    expect(estadoEstadia(res('2026-11-11', '2026-11-11'), hoy)).toBe('llega_hoy');
    expect(duermeHoy(res('2026-11-11', '2026-11-11'), hoy)).toBe(false);
  });

  it('duerme hoy quien llega hoy o ya estaba, no quien se va hoy', () => {
    expect(duermeHoy(res('2026-11-11', '2026-11-13'), hoy)).toBe(true);
    expect(duermeHoy(res('2026-11-09', '2026-11-13'), hoy)).toBe(true);
    expect(duermeHoy(res('2026-11-09', '2026-11-11'), hoy)).toBe(false);
    expect(duermeHoy(res('2026-11-11', '2026-11-13', 'Cancel'), hoy)).toBe(false);
  });

  it('usa la fecha de Costa Rica aunque el check-in caiga en otro día en UTC', () => {
    // 21:00 del 10 en Costa Rica = 03:00 UTC del 11.
    const r = { estado: 'Commit', check_in: '2026-11-11T03:00:00Z', check_out: co('2026-11-12') };
    expect(estadoEstadia(r, '2026-11-10')).toBe('llega_hoy');
  });
});

describe('textoEstadia', () => {
  const hoy = '2026-11-11';
  it('dice cuándo llega o se fue', () => {
    expect(textoEstadia(res('2026-11-12', '2026-11-14'), hoy)).toBe('Llega mañana');
    expect(textoEstadia(res('2026-11-16', '2026-11-18'), hoy)).toBe('Llega en 5 días');
    expect(textoEstadia(res('2026-12-02', '2026-12-04'), hoy)).toBe('Llega en 3 semanas');
    expect(textoEstadia(res('2027-08-03', '2027-08-05'), hoy)).toBe('Llega en 9 meses');
    expect(textoEstadia(res('2026-11-11', '2026-11-13'), hoy)).toBe('Llega hoy');
    expect(textoEstadia(res('2026-11-09', '2026-11-12'), hoy)).toBe('En casa · se va mañana');
    expect(textoEstadia(res('2026-11-09', '2026-11-11'), hoy)).toBe('Se va hoy');
    expect(textoEstadia(res('2026-11-04', '2026-11-10'), hoy)).toBe('Se fue ayer');
    expect(textoEstadia(res('2026-11-04', '2026-11-07'), hoy)).toBe('Se fue hace 4 días');
  });
});

describe('noches', () => {
  it('cuenta noches por fecha, no por horas', () => {
    expect(noches(res('2026-11-16', '2026-11-18'))).toBe(2);
    expect(noches(res('2026-11-16', '2026-11-16'))).toBe(0);
    expect(noches(res(null, '2026-11-16'))).toBe(0);
  });
});

describe('esPrueba y canalReserva', () => {
  it('reconoce las reservas de prueba', () => {
    expect(esPrueba({ agente_origen: 'Bralto CMS Test', id_reserva_principal: 'TEST-RES-001' })).toBe(true);
    expect(esPrueba({ agente_origen: 'Demo Reserva', id_reserva_principal: 'X' })).toBe(true);
    expect(esPrueba({ agente_origen: 'Bralto CMS', id_reserva_principal: 'MOCK-ALE-001' })).toBe(true);
    expect(esPrueba({ agente_origen: 'Bralto CMS', id_reserva_principal: 'OTA-2593976655-21' })).toBe(false);
    expect(esPrueba({ agente_origen: null, id_reserva_principal: 'DGTJOUS' })).toBe(false);
  });

  it('saca el canal del correo de relevo o del tipo de Orbe', () => {
    expect(canalReserva({ email: 'uhecke.692597@guest.booking.com', tipo_canal_venta: '7' })).toBe('booking');
    expect(canalReserva({ email: 'lbl39xo3h0@m.expediapartnercentral.com', tipo_canal_venta: '2' })).toBe('expedia');
    expect(canalReserva({ email: 'abrundige@gmail.com', tipo_canal_venta: '7' })).toBe('web');
    expect(canalReserva({ email: 'x@gmail.com', tipo_canal_venta: '1' })).toBe('gds');
    expect(canalReserva({ email: 'x@oxalis-logistics.com', tipo_canal_venta: '2' })).toBe('ota');
    expect(canalReserva({ email: null, tipo_canal_venta: null })).toBe('otro');
  });

  it('traduce el estado de Orbe', () => {
    expect(estadoOrbe('Commit')).toEqual({ label: 'Confirmada', tono: 'lima' });
    expect(estadoOrbe('Cancel').label).toBe('Cancelada');
    expect(estadoOrbe(null).label).toBe('Sin estado');
    expect(estadoOrbe('Raro').label).toBe('Raro');
  });
});

describe('textos', () => {
  const base = { email: 'a@b.com', id_reserva_principal: 'ABC' };
  it('pasa a nombre propio los nombres en mayúsculas', () => {
    expect(nombreHuesped({ ...base, nombre: 'FRANKY', apellido: 'VERLINDEN' })).toBe('Franky Verlinden');
    expect(nombreHuesped({ ...base, nombre: 'REMKO', apellido: 'DEN HARTOG' })).toBe('Remko Den Hartog');
    expect(nombreHuesped({ ...base, nombre: 'KAREN', apellido: 'CLüSSERATH' })).toBe('Karen Clüsserath');
    expect(nombreHuesped({ ...base, nombre: 'JEAN-PAUL', apellido: null })).toBe('Jean-Paul');
  });

  it('respeta los nombres que ya vienen bien escritos', () => {
    expect(nombreHuesped({ ...base, nombre: 'Britta', apellido: 'McDonald' })).toBe('Britta McDonald');
    expect(nombreHuesped({ ...base, nombre: 'A', apellido: 'B' })).toBe('A B');
  });

  it('sin nombre usa el correo o el código', () => {
    expect(nombreHuesped({ ...base, nombre: ' ', apellido: null })).toBe('a@b.com');
    expect(nombreHuesped({ email: null, id_reserva_principal: 'ABC', nombre: null, apellido: null })).toBe('ABC');
  });

  it('habitación y personas', () => {
    expect(etiquetaHabitacion('STAN')).toBe('Estándar');
    expect(etiquetaHabitacion('WETL')).toBe('WETL');
    expect(etiquetaHabitacion('')).toBe('Sin habitación');
    expect(habitacionTexto({ tipo_habitacion: 'SUP', cantidad_habitaciones: 2 })).toBe('Superior × 2');
    expect(habitacionTexto({ tipo_habitacion: 'SUP_DOUBLE', cantidad_habitaciones: 1 })).toBe('Superior doble');
    expect(personasTexto(2, 0)).toBe('2 adultos');
    expect(personasTexto(1, 1)).toBe('1 adulto · 1 niño');
    expect(personasTexto(0, 0)).toBe('Sin datos de huéspedes');
  });

  it('monto acepta número o texto', () => {
    expect(monto({ monto_total: '355.54' })).toBe(355.54);
    expect(monto({ monto_total: 603.08 })).toBe(603.08);
    expect(monto({ monto_total: null })).toBeNull();
  });
});

describe('agruparPorMes', () => {
  it('agrupa por mes de Costa Rica y conserva el orden', () => {
    const filas = [
      { id: 1, f: ci('2026-11-16') },
      { id: 2, f: ci('2026-11-30') },
      // 21:00 del 30 nov en Costa Rica: sigue siendo noviembre aunque en UTC ya sea diciembre.
      { id: 3, f: '2026-12-01T03:00:00Z' },
      { id: 4, f: ci('2026-12-02') },
      { id: 5, f: null },
    ];
    const g = agruparPorMes(filas, (x) => x.f);
    expect(g.map((x) => [x.clave, x.filas.map((f) => f.id)])).toEqual([
      ['2026-11', [1, 2, 3]],
      ['2026-12', [4]],
      ['sin-fecha', [5]],
    ]);
    expect(g[0].etiqueta).toBe('Noviembre 2026');
  });

  it('nombra el mes en español', () => {
    expect(etiquetaMes('2027-01')).toBe('Enero 2027');
  });
});

describe('filtroBusqueda', () => {
  it('busca en nombre, correo, teléfono y códigos', () => {
    expect(filtroBusqueda('OTA-25')).toBe(
      'nombre.ilike."*OTA-25*",apellido.ilike."*OTA-25*",email.ilike."*OTA-25*",telefono.ilike."*OTA-25*",id_reserva_principal.ilike."*OTA-25*",id_reserva_secundario.ilike."*OTA-25*"',
    );
  });

  it('con dos palabras también prueba nombre + apellido', () => {
    expect(filtroBusqueda('franky  verlinden')).toContain('and(nombre.ilike."*franky*",apellido.ilike."*verlinden*")');
  });

  it('quita lo que rompe el filtro y no busca con menos de 2 letras', () => {
    expect(filtroBusqueda('a,(b)*')).toContain('"*a b*"');
    expect(filtroBusqueda(' x ')).toBeNull();
    expect(filtroBusqueda('"),')).toBeNull();
  });
});

describe('historialOrbe', () => {
  it('ordena y junta los avisos repetidos seguidos', () => {
    const a = (at: string, estado: string, monto_total: string | number = '350.00') => ({
      created_at: at,
      estado,
      check_in: ci('2026-03-30'),
      check_out: co('2026-04-01'),
      monto_total,
    });
    const pasos = historialOrbe([
      a('2026-03-23T14:12:05Z', 'Commit'),
      a('2026-03-23T13:14:00Z', 'Commit', 350),
      a('2026-03-23T14:14:20Z', 'Cancel'),
      a('2026-03-23T14:14:59Z', 'Cancel'),
      a('2026-03-23T14:22:59Z', 'Commit'),
    ]);
    expect(pasos.map((p) => [p.estado, p.repeticiones])).toEqual([
      ['Commit', 2],
      ['Cancel', 2],
      ['Commit', 1],
    ]);
    expect(pasos[0].created_at).toBe('2026-03-23T13:14:00Z');
  });
});
