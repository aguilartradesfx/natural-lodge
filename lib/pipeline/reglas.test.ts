import { describe, expect, it } from 'vitest';
import {
  agruparPorEtapa,
  avanceEtapa,
  coincideFiltros,
  diasEnEtapa,
  estadoDeEtapa,
  indiceInsercion,
  ordenEntre,
  planMovimiento,
  textoCambioEtapa,
  textoDias,
  totalesPorMoneda,
  vecinasEn,
} from './reglas';
import { tinteEtapa, mezclar } from './colores';
import { validarAjustesPipeline, validarDatosOportunidad, validarMovimiento } from './validar';
import type { EtapaTablero, FiltrosTablero, TarjetaOportunidad } from './tipos';

const ETAPAS: EtapaTablero[] = [
  { id: 'e0', nombre: 'Prospecto nuevo', orden: 0, color: '#E7F0F6', tipo: 'abierta' },
  { id: 'e1', nombre: 'Contactado', orden: 1, color: '#EEF8D6', tipo: 'abierta' },
  { id: 'e2', nombre: 'Aliado activo', orden: 2, color: '#FCEAE2', tipo: 'ganada' },
  { id: 'e3', nombre: 'Sin interés', orden: 3, color: '#F0F1EC', tipo: 'perdida' },
  { id: 'e4', nombre: 'Por actualizar', orden: 4, color: '#E8EEFC', tipo: 'abierta' },
];

function tarjeta(over: Partial<TarjetaOportunidad>): TarjetaOportunidad {
  return {
    id: 'o1',
    pipeline_id: 'p1',
    etapa_id: 'e0',
    nombre: 'Viajes Caño Negro',
    valor: null,
    moneda: 'USD',
    estado: 'abierta',
    responsable_id: null,
    cierre_estimado: null,
    motivo_perdida: null,
    notas: null,
    orden: 0,
    etapa_cambiada_at: '2026-11-01T12:00:00Z',
    created_at: '2026-11-01T12:00:00Z',
    contacto: { id: 'c1', nombre: 'Ana', apellidos: 'Mora', empresa: 'Viajes Caño Negro', email: 'ana@x.com', telefono: '+50688887777', tipo: 'agencia' },
    etiquetas: ['priority-a'],
    totalEtiquetas: 1,
    ...over,
  };
}

const SIN_FILTROS: FiltrosTablero = { texto: '', responsable: '', estado: 'todas' };

describe('estadoDeEtapa', () => {
  it('sigue al tipo de la etapa', () => {
    expect(estadoDeEtapa('abierta')).toBe('abierta');
    expect(estadoDeEtapa('ganada')).toBe('ganada');
    expect(estadoDeEtapa('perdida')).toBe('perdida');
  });
});

describe('ordenEntre', () => {
  it('entre dos vecinas → el punto medio', () => {
    expect(ordenEntre(2, 3)).toBe(2.5);
  });
  it('solo con la de arriba → una más', () => {
    expect(ordenEntre(7, null)).toBe(8);
  });
  it('solo con la de abajo → una menos', () => {
    expect(ordenEntre(null, 4)).toBe(3);
  });
  it('sin vecinas → arriba de todo de la columna', () => {
    expect(ordenEntre(null, null, 10)).toBe(9);
  });
  it('columna vacía → 0', () => {
    expect(ordenEntre(null, null, null)).toBe(0);
  });
  it('se puede partir muchas veces sin desordenar', () => {
    let a = 0;
    const b = 1;
    for (let i = 0; i < 40; i++) {
      const m = ordenEntre(a, b);
      expect(m).toBeGreaterThan(a);
      expect(m).toBeLessThan(b);
      a = m;
    }
  });
});

describe('planMovimiento', () => {
  const ahora = new Date('2026-11-11T15:00:00Z');
  const actual = { etapa_id: 'e0', estado: 'abierta' as const, motivo_perdida: null };

  it('reordenar en la misma etapa solo cambia la posición', () => {
    const r = planMovimiento(actual, ETAPAS[0], 3.5, { ahora });
    expect(r.cambioEtapa).toBe(false);
    expect(r.cambios).toEqual({ etapa_id: 'e0', orden: 3.5 });
  });

  it('cambiar a otra etapa abierta reinicia los días en la etapa', () => {
    const r = planMovimiento(actual, ETAPAS[1], 1, { ahora });
    expect(r.cambioEtapa).toBe(true);
    expect(r.cambios.etapa_cambiada_at).toBe(ahora.toISOString());
    expect(r.cambios.estado).toBe('abierta');
    expect(r.cambios.motivo_perdida).toBeNull();
  });

  it('a una etapa ganada → estado ganada', () => {
    expect(planMovimiento(actual, ETAPAS[2], 0, { ahora }).cambios.estado).toBe('ganada');
  });

  it('a una etapa perdida → estado perdida con el motivo (recortado)', () => {
    const r = planMovimiento(actual, ETAPAS[3], 0, { ahora, motivoPerdida: '  Ya trabajan con otro lodge  ' });
    expect(r.cambios.estado).toBe('perdida');
    expect(r.cambios.motivo_perdida).toBe('Ya trabajan con otro lodge');
  });

  it('a una etapa perdida sin motivo → motivo vacío (es opcional)', () => {
    expect(planMovimiento(actual, ETAPAS[3], 0, { ahora, motivoPerdida: '   ' }).cambios.motivo_perdida).toBeNull();
  });

  it('salir de una etapa perdida reabre la oportunidad y borra el motivo', () => {
    const perdida = { etapa_id: 'e3', estado: 'perdida' as const, motivo_perdida: 'Sin presupuesto' };
    const r = planMovimiento(perdida, ETAPAS[4], 0, { ahora, motivoPerdida: 'no debería quedar' });
    expect(r.cambios.estado).toBe('abierta');
    expect(r.cambios.motivo_perdida).toBeNull();
  });
});

describe('textoCambioEtapa', () => {
  it('describe el cambio con el pipeline', () => {
    expect(textoCambioEtapa('Travel Agency Partnerships', 'Prospecto nuevo', 'Contactado')).toBe(
      'Prospecto nuevo → Contactado (Travel Agency Partnerships)',
    );
  });
  it('al crear (sin etapa anterior) y con motivo', () => {
    expect(textoCambioEtapa('Ventas', null, 'Consulta nueva')).toBe('Entró a Consulta nueva (Ventas)');
    expect(textoCambioEtapa('Ventas', 'Negociando', 'No reservó', 'Precio')).toBe('Negociando → No reservó (Ventas). Motivo: Precio');
  });
});

describe('avanceEtapa', () => {
  it('las abiertas se reparten antes del 100 %', () => {
    expect(avanceEtapa('e0', ETAPAS)).toBeCloseTo(1 / 4);
    expect(avanceEtapa('e1', ETAPAS)).toBeCloseTo(2 / 4);
    expect(avanceEtapa('e4', ETAPAS)).toBeCloseTo(3 / 4);
  });
  it('ganada = 100 %, perdida sin barra', () => {
    expect(avanceEtapa('e2', ETAPAS)).toBe(1);
    expect(avanceEtapa('e3', ETAPAS)).toBeNull();
    expect(avanceEtapa('nada', ETAPAS)).toBeNull();
  });
});

describe('días en la etapa', () => {
  it('cuenta días completos', () => {
    const ahora = new Date('2026-11-11T12:00:00Z');
    expect(diasEnEtapa('2026-11-11T08:00:00Z', ahora)).toBe(0);
    expect(diasEnEtapa('2026-11-10T11:00:00Z', ahora)).toBe(1);
    expect(diasEnEtapa('2026-10-11T12:00:00Z', ahora)).toBe(31);
    expect(diasEnEtapa('no es fecha', ahora)).toBe(0);
  });
  it('texto', () => {
    expect(textoDias(0)).toBe('Hoy');
    expect(textoDias(1)).toBe('1 día');
    expect(textoDias(12)).toBe('12 días');
  });
});

describe('filtros del tablero', () => {
  it('busca por contacto, empresa o etiqueta, sin tildes ni mayúsculas', () => {
    const t = tarjeta({});
    expect(coincideFiltros(t, { ...SIN_FILTROS, texto: 'cano negro' })).toBe(true);
    expect(coincideFiltros(t, { ...SIN_FILTROS, texto: 'ANA mora' })).toBe(true);
    expect(coincideFiltros(t, { ...SIN_FILTROS, texto: 'priority-a' })).toBe(true);
    expect(coincideFiltros(t, { ...SIN_FILTROS, texto: 'toronto' })).toBe(false);
  });
  it('por responsable y sin responsable', () => {
    const conResp = tarjeta({ responsable_id: 'r1' });
    const sinResp = tarjeta({ responsable_id: null });
    expect(coincideFiltros(conResp, { ...SIN_FILTROS, responsable: 'r1' })).toBe(true);
    expect(coincideFiltros(sinResp, { ...SIN_FILTROS, responsable: 'r1' })).toBe(false);
    expect(coincideFiltros(sinResp, { ...SIN_FILTROS, responsable: 'sin' })).toBe(true);
    expect(coincideFiltros(conResp, { ...SIN_FILTROS, responsable: 'sin' })).toBe(false);
  });
  it('por estado', () => {
    const ganada = tarjeta({ estado: 'ganada' });
    expect(coincideFiltros(ganada, { ...SIN_FILTROS, estado: 'ganadas' })).toBe(true);
    expect(coincideFiltros(ganada, { ...SIN_FILTROS, estado: 'abiertas' })).toBe(false);
    expect(coincideFiltros(ganada, { ...SIN_FILTROS, estado: 'todas' })).toBe(true);
    expect(coincideFiltros(tarjeta({ estado: 'perdida' }), { ...SIN_FILTROS, estado: 'perdidas' })).toBe(true);
  });
});

describe('agruparPorEtapa', () => {
  it('toda etapa tiene su lista, ordenada por posición', () => {
    const m = agruparPorEtapa(ETAPAS, [tarjeta({ id: 'b', orden: 2 }), tarjeta({ id: 'a', orden: -1 }), tarjeta({ id: 'c', etapa_id: 'e2', orden: 0 })]);
    expect(m.get('e0')!.map((t) => t.id)).toEqual(['a', 'b']);
    expect(m.get('e2')!.map((t) => t.id)).toEqual(['c']);
    expect(m.get('e3')).toEqual([]);
  });
});

describe('totalesPorMoneda', () => {
  it('suma por moneda e ignora los vacíos', () => {
    expect(
      totalesPorMoneda([
        { valor: 100, moneda: 'USD' },
        { valor: null, moneda: 'USD' },
        { valor: 50, moneda: 'USD' },
        { valor: 20000, moneda: 'CRC' },
      ]),
    ).toEqual([
      { moneda: 'CRC', total: 20000 },
      { moneda: 'USD', total: 150 },
    ]);
    expect(totalesPorMoneda([{ valor: null, moneda: 'USD' }])).toEqual([]);
  });
});

describe('arrastrar y soltar', () => {
  it('indiceInsercion: la primera tarjeta cuyo centro queda debajo del puntero', () => {
    expect(indiceInsercion([100, 200, 300], 50)).toBe(0);
    expect(indiceInsercion([100, 200, 300], 150)).toBe(1);
    expect(indiceInsercion([100, 200, 300], 999)).toBe(3);
    expect(indiceInsercion([], 10)).toBe(0);
  });

  const col = [
    { id: 'a', orden: 0 },
    { id: 'b', orden: 1 },
    { id: 'c', orden: 2 },
  ];
  it('vecinasEn: soltar una tarjeta de otra columna entre a y b', () => {
    const v = vecinasEn(col, 1, 'x');
    expect(v.anterior?.id).toBe('a');
    expect(v.siguiente?.id).toBe('b');
    expect(v.sinCambio).toBe(false);
  });
  it('vecinasEn: bajar a de la posición 0 hasta después de b', () => {
    const v = vecinasEn(col, 2, 'a');
    expect(v.anterior?.id).toBe('b');
    expect(v.siguiente?.id).toBe('c');
  });
  it('vecinasEn: soltarla donde ya estaba no cambia nada', () => {
    expect(vecinasEn(col, 1, 'b').sinCambio).toBe(true);
    expect(vecinasEn(col, 2, 'b').sinCambio).toBe(true);
  });
  it('vecinasEn: al final y en una columna vacía', () => {
    expect(vecinasEn(col, 3, 'x')).toMatchObject({ anterior: { id: 'c' }, siguiente: null });
    expect(vecinasEn([], 0, 'x')).toMatchObject({ anterior: null, siguiente: null });
  });
});

describe('colores de las columnas', () => {
  it('mezclar en los extremos devuelve cada color', () => {
    expect(mezclar('#000000', '#FFFFFF', 0)).toBe('#000000');
    expect(mezclar('#000000', '#FFFFFF', 1)).toBe('#FFFFFF');
  });
  it('el título es bastante más oscuro que el fondo y un color inválido no rompe', () => {
    const t = tinteEtapa('#E7F0F6');
    const luz = (h: string) => parseInt(h.slice(1, 3), 16) + parseInt(h.slice(3, 5), 16) + parseInt(h.slice(5, 7), 16);
    expect(luz(t.texto)).toBeLessThan(luz(t.fondo) / 2);
    expect(tinteEtapa('rojo').chip).toBe('#F0F1EC');
  });
});

describe('validar', () => {
  it('crear exige nombre y etapa', () => {
    expect(() => validarDatosOportunidad({ etapa_id: '5f432a8b-e968-4329-8da4-fb3b11e0ee2b' }, false)).toThrow(/nombre/);
    expect(() => validarDatosOportunidad({ nombre: 'X' }, false)).toThrow(/etapa/);
  });
  it('limpia el valor, la moneda y la fecha', () => {
    const d = validarDatosOportunidad(
      { nombre: ' Grupo Toronto ', etapa_id: '5f432a8b-e968-4329-8da4-fb3b11e0ee2b', valor: '1,250.5', moneda: 'cad', cierre_estimado: '2026-12-01', contacto_id: '' },
      false,
    );
    expect(d).toMatchObject({ nombre: 'Grupo Toronto', valor: 1250.5, moneda: 'CAD', cierre_estimado: '2026-12-01', contacto_id: null });
  });
  it('rechaza valores raros', () => {
    expect(() => validarDatosOportunidad({ valor: -5 }, true)).toThrow(/positivo/);
    expect(() => validarDatosOportunidad({ moneda: 'BTC' }, true)).toThrow(/Moneda/);
    expect(() => validarDatosOportunidad({ cierre_estimado: 'mañana' }, true)).toThrow(/fecha/);
    expect(() => validarDatosOportunidad({ responsable_id: 'abc' }, true)).toThrow(/responsable/);
  });
  it('editar acepta solo lo que viene', () => {
    expect(validarDatosOportunidad({ notas: '  hola ' }, true)).toEqual({ notas: 'hola' });
  });
  it('movimiento', () => {
    expect(() => validarMovimiento({})).toThrow(/etapa/);
    expect(validarMovimiento({ etapa_id: '5f432a8b-e968-4329-8da4-fb3b11e0ee2b', motivo_perdida: '  ' })).toMatchObject({
      anterior_id: null,
      siguiente_id: null,
      motivo_perdida: null,
    });
  });
  it('ajustes: nombres únicos, al menos una etapa en proceso y colores válidos', () => {
    const ok = { nombre: 'Ventas', etapas: [{ nombre: 'Nueva', color: '#e7f0f6', tipo: 'abierta' }], borrar: [] };
    expect(validarAjustesPipeline(ok).etapas[0].color).toBe('#E7F0F6');
    expect(() => validarAjustesPipeline({ ...ok, etapas: [...ok.etapas, { nombre: 'nueva', color: '#E7F0F6', tipo: 'ganada' }] })).toThrow(/dos etapas/);
    expect(() => validarAjustesPipeline({ ...ok, etapas: [{ nombre: 'Reservó', color: '#E7F0F6', tipo: 'ganada' }] })).toThrow(/En proceso/);
    expect(() => validarAjustesPipeline({ ...ok, etapas: [{ nombre: 'X', color: 'rojo', tipo: 'abierta' }] })).toThrow(/color/);
    expect(() => validarAjustesPipeline({ ...ok, etapas: [] })).toThrow(/al menos una/);
  });
});
