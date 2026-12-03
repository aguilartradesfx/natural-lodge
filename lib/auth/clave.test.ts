import { describe, it, expect } from 'vitest';
import { claveCorregida } from './clave';

describe('clave escrita en el teléfono', () => {
  it('quita el espacio que se pega al copiarla de WhatsApp', () => {
    expect(claveCorregida('rx8m-6njg-bjjg ')).toBe('rx8m-6njg-bjjg');
    expect(claveCorregida(' rx8m-6njg-bjjg\n')).toBe('rx8m-6njg-bjjg');
  });

  it('cambia los guiones largos del autocorrector por guiones comunes', () => {
    expect(claveCorregida('rx8m–6njg—bjjg')).toBe('rx8m-6njg-bjjg');
  });

  it('sin nada que corregir, null (no se reintenta)', () => {
    expect(claveCorregida('rx8m-6njg-bjjg')).toBeNull();
    expect(claveCorregida('')).toBeNull();
  });

  it('no toca mayúsculas: la clave las respeta', () => {
    expect(claveCorregida('Rx8m-6njg-bjjg')).toBeNull();
  });
});
