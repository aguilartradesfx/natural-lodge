import { describe, expect, it } from 'vitest';
import type { Contacto } from '@/lib/crm/tipos';
import { juntarEtiquetas, juntarObjeto, planUnion, vacio } from './unir';

const base = (x: Partial<Contacto> = {}): Contacto => ({
  id: 'p',
  nombre: null,
  apellidos: null,
  telefono: null,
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
  created_at: '2026-06-01T00:00:00Z',
  updated_at: '2026-06-01T00:00:00Z',
  ...x,
});

describe('vacio', () => {
  it('null, undefined, texto en blanco y arreglo vacío', () => {
    expect([null, undefined, '', '   ', []].every(vacio)).toBe(true);
    expect([0, false, 'x', ['a'], {}].some(vacio)).toBe(false);
  });
});

describe('juntarEtiquetas', () => {
  it('las del que queda primero, sin repetir sin importar mayúsculas', () => {
    expect(juntarEtiquetas(['VIP', 'usa'], ['vip', 'b2b', 'USA', ' '])).toEqual(['VIP', 'usa', 'b2b']);
  });
});

describe('juntarObjeto', () => {
  it('solo llena las claves vacías', () => {
    const r = juntarObjeto({ a: '1', b: '', c: null }, { a: '9', b: '2', c: '3', d: '4', e: '' });
    expect(r.valor).toEqual({ a: '1', b: '2', c: '3', d: '4' });
    expect(r.llenadas).toEqual(['b', 'c', 'd']);
  });
});

describe('planUnion', () => {
  it('dos fichas iguales no cambian nada', () => {
    const p = base({ nombre: 'Ana', email: 'a@x.com' });
    expect(planUnion(p, { ...p, id: 'o' }).cambios).toEqual({});
  });

  it('llena los vacíos y nunca pisa lo que ya tiene el que queda', () => {
    const p = base({ nombre: 'Ana', email: 'ana@x.com', telefono: null, pais: '' });
    const o = base({ id: 'o', nombre: 'Anita', email: 'otro@x.com', telefono: '+50688887777', pais: 'Costa Rica', empresa: 'Fora' });
    const plan = planUnion(p, o);
    expect(plan.cambios).toMatchObject({ telefono: '+50688887777', pais: 'Costa Rica', empresa: 'Fora' });
    expect(plan.cambios).not.toHaveProperty('nombre');
    expect(plan.cambios).not.toHaveProperty('email');
    expect(plan.completados).toEqual(['Teléfono', 'Empresa', 'País']);
  });

  it('un tipo concreto reemplaza a prospecto u otro, pero no a otro tipo concreto', () => {
    expect(planUnion(base({ tipo: 'prospecto' }), base({ id: 'o', tipo: 'huesped' })).cambios.tipo).toBe('huesped');
    expect(planUnion(base({ tipo: 'otro' }), base({ id: 'o', tipo: 'agencia' })).cambios.tipo).toBe('agencia');
    expect(planUnion(base({ tipo: 'agencia' }), base({ id: 'o', tipo: 'huesped' })).cambios).not.toHaveProperty('tipo');
    expect(planUnion(base({ tipo: 'huesped' }), base({ id: 'o', tipo: 'prospecto' })).cambios).not.toHaveProperty('tipo');
  });

  it('el origen "creado a mano" cede ante el origen real', () => {
    expect(planUnion(base({ origen: 'manual' }), base({ id: 'o', origen: 'instagram' })).cambios.origen).toBe('instagram');
    expect(planUnion(base({ origen: 'orbe' }), base({ id: 'o', origen: 'instagram' })).cambios).not.toHaveProperty('origen');
  });

  it('junta etiquetas y campos personalizados', () => {
    const plan = planUnion(
      base({ etiquetas: ['vip'], campos: { checkin: '2026-12-01', lead_score: '' } }),
      base({ id: 'o', etiquetas: ['VIP', 'usa'], campos: { checkin: '2027-01-01', lead_score: '9', priority: 'A' } }),
    );
    expect(plan.cambios.etiquetas).toEqual(['vip', 'usa']);
    expect(plan.etiquetasNuevas).toEqual(['usa']);
    expect(plan.cambios.campos).toEqual({ checkin: '2026-12-01', lead_score: '9', priority: 'A' });
    expect(plan.camposNuevos).toEqual(['lead_score', 'priority']);
  });

  it('"no contactar" gana si cualquiera lo tenía; nunca se apaga', () => {
    expect(planUnion(base({ dnd: false }), base({ id: 'o', dnd: true })).cambios.dnd).toBe(true);
    expect(planUnion(base({ dnd: true }), base({ id: 'o', dnd: false })).cambios).not.toHaveProperty('dnd');
  });

  it('fechas: el último contacto más reciente y el alta más vieja', () => {
    const plan = planUnion(
      base({ ultimo_contacto_at: '2026-10-01T00:00:00Z', ultimo_entrante_at: null, created_at: '2026-06-01T00:00:00Z' }),
      base({ id: 'o', ultimo_contacto_at: '2026-11-01T00:00:00Z', ultimo_entrante_at: '2026-09-01T00:00:00Z', created_at: '2025-03-01T00:00:00Z' }),
    );
    expect(plan.cambios.ultimo_contacto_at).toBe('2026-11-01T00:00:00Z');
    expect(plan.cambios.ultimo_entrante_at).toBe('2026-09-01T00:00:00Z');
    expect(plan.cambios.created_at).toBe('2025-03-01T00:00:00Z');

    const alReves = planUnion(base({ ultimo_contacto_at: '2026-11-01T00:00:00Z' }), base({ id: 'o', ultimo_contacto_at: '2026-10-01T00:00:00Z', created_at: '2026-07-01T00:00:00Z' }));
    expect(alReves.cambios).not.toHaveProperty('ultimo_contacto_at');
    expect(alReves.cambios).not.toHaveProperty('created_at');
  });

  it('la pausa del bot que dura más sigue valiendo', () => {
    const plan = planUnion(
      base({ bot_pausado_hasta: '2026-11-11T10:00:00Z', bot_pausado_por: 'a@x.com' }),
      base({ id: 'o', bot_pausado_hasta: '2026-11-12T10:00:00Z', bot_pausado_por: 'b@x.com' }),
    );
    expect(plan.cambios).toMatchObject({ bot_pausado_hasta: '2026-11-12T10:00:00Z', bot_pausado_por: 'b@x.com' });
    expect(planUnion(base({ bot_pausado_hasta: '2026-11-12T10:00:00Z' }), base({ id: 'o', bot_pausado_hasta: '2026-11-11T10:00:00Z' })).cambios).not.toHaveProperty('bot_pausado_hasta');
  });

  it('el ghl_id del otro pasa si el que queda no tiene (sin mostrarse como dato completado)', () => {
    const plan = planUnion(base(), base({ id: 'o', ghl_id: 'abc' }));
    expect(plan.cambios.ghl_id).toBe('abc');
    expect(plan.completados).toEqual([]);
  });

  it('el responsable del otro llena el vacío', () => {
    expect(planUnion(base(), base({ id: 'o', responsable_id: 'r1' })).cambios.responsable_id).toBe('r1');
    expect(planUnion(base({ responsable_id: 'r0' }), base({ id: 'o', responsable_id: 'r1' })).cambios).not.toHaveProperty('responsable_id');
  });
});
