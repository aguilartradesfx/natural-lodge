import { describe, expect, it } from 'vitest';
import { ErrorCrm } from '@/lib/crm/contactos';
import { limpiarEtiqueta, listaHumana, resumenCambios, soloDistintos, validarCampo, validarDatos } from './cambios';

const R = '866e2e85-f204-4e99-aef5-7cc031d75c43';
const equipo = new Set([R]);

describe('validarDatos', () => {
  it('solo devuelve lo que viene, limpio', () => {
    expect(validarDatos({ nombre: '  Ana   María ', apellidos: '' }, equipo)).toEqual({ nombre: 'Ana María', apellidos: null });
  });

  it('normaliza correo y teléfono', () => {
    expect(validarDatos({ email: ' Ana@Example.COM ', telefono: '8547 0437' }, equipo)).toEqual({ email: 'ana@example.com', telefono: '+50685470437' });
    expect(validarDatos({ email: '', telefono: '' }, equipo)).toEqual({ email: null, telefono: null });
  });

  it('correo o teléfono que no se entienden son un error claro', () => {
    expect(() => validarDatos({ email: 'ana@' }, equipo)).toThrow(ErrorCrm);
    expect(() => validarDatos({ telefono: '123' }, equipo)).toThrow(/teléfono/);
  });

  it('tipo e idioma válidos', () => {
    expect(validarDatos({ tipo: 'agencia', idioma: 'en' }, equipo)).toEqual({ tipo: 'agencia', idioma: 'en' });
    expect(() => validarDatos({ tipo: 'cliente' }, equipo)).toThrow(ErrorCrm);
    expect(() => validarDatos({ idioma: 'inglés' }, equipo)).toThrow(ErrorCrm);
  });

  it('responsable: alguien del equipo o nadie', () => {
    expect(validarDatos({ responsable_id: R }, equipo)).toEqual({ responsable_id: R });
    expect(validarDatos({ responsable_id: '' }, equipo)).toEqual({ responsable_id: null });
    expect(() => validarDatos({ responsable_id: '00000000-0000-0000-0000-000000000000' }, equipo)).toThrow(/equipo/);
  });

  it('"no contactar" tiene que ser booleano', () => {
    expect(validarDatos({ dnd: true }, equipo)).toEqual({ dnd: true });
    expect(() => validarDatos({ dnd: 'sí' }, equipo)).toThrow(ErrorCrm);
  });

  it('ignora campos que no se pueden editar desde acá', () => {
    expect(validarDatos({ id: 'x', origen: 'web', ghl_id: 'y' }, equipo)).toEqual({});
  });
});

describe('soloDistintos', () => {
  it('quita lo que no cambió (null y undefined cuentan igual)', () => {
    const antes = { nombre: 'Ana', apellidos: null, email: 'a@x.com', telefono: null, empresa: null, tipo: 'prospecto' as const, idioma: null, pais: null, ciudad: null, responsable_id: null, dnd: false };
    expect(soloDistintos(antes, { nombre: 'Ana', apellidos: null, email: 'b@x.com', dnd: false })).toEqual({ email: 'b@x.com' });
  });
});

describe('resumenCambios', () => {
  it('lista los datos que cambiaron', () => {
    expect(resumenCambios({ telefono: '+1', email: 'x' })).toBe('Cambió el teléfono y el correo.');
    expect(resumenCambios({ nombre: 'a', telefono: '+1', email: 'x' })).toBe('Cambió el nombre, el teléfono y el correo.');
  });

  it('asignaciones y "no contactar" con su propio texto', () => {
    expect(resumenCambios({ responsable_id: R }, () => 'Marina')).toBe('Asignado a Marina.');
    expect(resumenCambios({ responsable_id: null })).toBe('Quedó sin responsable.');
    expect(resumenCambios({ dnd: true })).toBe('Marcado como "no contactar".');
  });
});

describe('listaHumana', () => {
  it('une con comas y "y"', () => {
    expect(listaHumana([])).toBe('');
    expect(listaHumana(['a'])).toBe('a');
    expect(listaHumana(['a', 'b', 'c'])).toBe('a, b y c');
  });
});

describe('limpiarEtiqueta', () => {
  it('recorta espacios y largo', () => {
    expect(limpiarEtiqueta('  b2b   agency ')).toBe('b2b agency');
    expect(limpiarEtiqueta('x'.repeat(80))).toHaveLength(60);
    expect(() => limpiarEtiqueta('  ')).toThrow(ErrorCrm);
    expect(() => limpiarEtiqueta(5)).toThrow(ErrorCrm);
  });
});

describe('validarCampo', () => {
  it('vacío borra el valor', () => {
    expect(validarCampo({ nombre: 'X', tipo: 'texto', opciones: [] }, '  ')).toBeNull();
  });

  it('número y moneda', () => {
    expect(validarCampo({ nombre: 'Monto', tipo: 'moneda', opciones: [] }, '1,250.5')).toBe(1250.5);
    expect(() => validarCampo({ nombre: 'Monto', tipo: 'numero', opciones: [] }, 'mil')).toThrow(/número/);
  });

  it('fecha AAAA-MM-DD', () => {
    expect(validarCampo({ nombre: 'Check-In', tipo: 'fecha', opciones: [] }, '2026-12-01')).toBe('2026-12-01');
    expect(() => validarCampo({ nombre: 'Check-In', tipo: 'fecha', opciones: [] }, '01/12/2026')).toThrow(/fecha/);
  });

  it('lista: una de sus opciones', () => {
    const def = { nombre: 'Prioridad', tipo: 'lista' as const, opciones: ['A', 'B'] };
    expect(validarCampo(def, 'A')).toBe('A');
    expect(() => validarCampo(def, 'C')).toThrow(/opción/);
  });

  it('url: solo http(s)', () => {
    expect(validarCampo({ nombre: 'Web', tipo: 'url', opciones: [] }, 'https://lodge.cr')).toBe('https://lodge.cr');
    expect(() => validarCampo({ nombre: 'Web', tipo: 'url', opciones: [] }, 'javascript:alert(1)')).toThrow(/enlace/);
  });
});
