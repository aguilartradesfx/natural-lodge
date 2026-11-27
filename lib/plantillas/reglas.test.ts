import { describe, expect, it } from 'vitest';
import { cantidadDatos, componentesWhatsApp, nombreCopia, nombreMeta, revisarPlantillaWhatsApp, validarPlantillaCorreo, type BorradorWhatsApp } from './reglas';

describe('validarPlantillaCorreo', () => {
  it('limpia y acepta una plantilla válida; asunto vacío queda null', () => {
    const v = validarPlantillaCorreo({ nombre: '  Bienvenida ', categoria: 'huesped', idioma: 'EN', asunto: '  ', cuerpo: '<p>Hi</p>' });
    expect(v).toEqual({ ok: true, datos: { nombre: 'Bienvenida', categoria: 'huesped', idioma: 'en', asunto: null, cuerpo: '<p>Hi</p>' } });
  });
  it('rechaza sin nombre, categoría rara o cuerpo vacío', () => {
    expect(validarPlantillaCorreo({ nombre: '', cuerpo: 'x' }).ok).toBe(false);
    expect(validarPlantillaCorreo({ nombre: 'A b', categoria: 'otra', cuerpo: 'x' }).ok).toBe(false);
    expect(validarPlantillaCorreo({ nombre: 'A b', cuerpo: '   ' }).ok).toBe(false);
  });
});

describe('nombreCopia', () => {
  it('no repite nombres', () => {
    expect(nombreCopia('1 Welcome', ['1 Welcome'])).toBe('1 Welcome (copia)');
    expect(nombreCopia('1 Welcome', ['1 Welcome', '1 Welcome (copia)'])).toBe('1 Welcome (copia 2)');
    expect(nombreCopia('1 Welcome (copia)', ['1 Welcome (copia)'])).toBe('1 Welcome (copia 2)');
  });
});

describe('plantillas de WhatsApp', () => {
  const b: BorradorWhatsApp = { nombre: 'Recordatorio de llegada', categoria: 'UTILITY', idioma: 'es', encabezado: '', cuerpo: 'Hola {{1}}, te esperamos el {{2}} en el lodge.', ejemplos: ['Ana', '7 de enero'], pie: '' };

  it('nombre como lo pide Meta', () => {
    expect(nombreMeta('Recordatorio de llegada ✅')).toBe('recordatorio_de_llegada');
    expect(nombreMeta('3 días antes')).toBe('dias_antes');
  });

  it('cuenta los datos', () => {
    expect(cantidadDatos(b.cuerpo)).toBe(2);
  });

  it('una plantilla bien hecha pasa', () => {
    expect(revisarPlantillaWhatsApp(b).valida).toBe(true);
  });

  it('reglas de Meta', () => {
    expect(revisarPlantillaWhatsApp({ ...b, cuerpo: '{{1}} hola mundo' }).cuerpo).toMatch(/empezar/);
    expect(revisarPlantillaWhatsApp({ ...b, cuerpo: 'Hola {{1}}' }).cuerpo).toMatch(/terminar/);
    expect(revisarPlantillaWhatsApp({ ...b, cuerpo: 'Hola {{2}} y adiós' }).cuerpo).toMatch(/falta \{\{1\}\}/);
    expect(revisarPlantillaWhatsApp({ ...b, ejemplos: ['Ana'] }).ejemplos).toEqual([null, 'Escribí un ejemplo.']);
    expect(revisarPlantillaWhatsApp(b, [{ nombre: 'recordatorio_de_llegada', idioma: 'es' }]).nombre).toMatch(/Ya hay/);
  });

  it('arma los componentes con los ejemplos', () => {
    expect(componentesWhatsApp({ ...b, pie: 'Natural Lodge' })).toEqual([
      { type: 'BODY', text: b.cuerpo, example: { body_text: [['Ana', '7 de enero']] } },
      { type: 'FOOTER', text: 'Natural Lodge' },
    ]);
  });
});
