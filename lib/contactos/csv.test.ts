import { describe, expect, it } from 'vitest';
import { celdaCsv, csvContactos, nombreArchivoCsv, type FilaCsv } from './csv';

const fila = (x: Partial<FilaCsv> = {}): FilaCsv => ({
  nombre: 'Ana',
  apellidos: 'Mora',
  telefono: '+50685470437',
  email: 'ana@example.com',
  empresa: null,
  tipo: 'huesped',
  idioma: 'es',
  pais: 'Costa Rica',
  ciudad: null,
  origen: 'whatsapp',
  etiquetas: ['vip', 'usa'],
  responsable_id: 'r1',
  dnd: false,
  campos: { checkin: '2026-12-01' },
  created_at: '2026-11-01T10:00:00Z',
  ultimo_contacto_at: null,
  ...x,
});

describe('celdaCsv', () => {
  it('vacíos y arreglos', () => {
    expect(celdaCsv(null)).toBe('');
    // El ";" va entre comillas: Excel en español separa columnas con punto y coma.
    expect(celdaCsv(['a', 'b'])).toBe('"a; b"');
    expect(celdaCsv(['solo'])).toBe('solo');
  });

  it('comillas, comas y saltos de línea van entre comillas', () => {
    expect(celdaCsv('Hola, "mundo"')).toBe('"Hola, ""mundo"""');
    expect(celdaCsv('a\nb')).toBe('"a\nb"');
  });

  it('nada que Excel pueda ejecutar como fórmula', () => {
    expect(celdaCsv('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`);
    expect(celdaCsv('+50685470437')).toBe("'+50685470437");
    expect(celdaCsv('@algo')).toBe("'@algo");
    expect(celdaCsv('-1')).toBe("'-1");
  });
});

describe('csvContactos', () => {
  it('BOM, cabecera en español y una línea por contacto con \\r\\n', () => {
    const csv = csvContactos([fila(), fila({ nombre: 'Juan', tipo: 'agencia', dnd: true, responsable_id: null })], new Map([['r1', 'Marina Zanirato']]));
    expect(csv.startsWith('﻿')).toBe(true);
    const lineas = csv.slice(1).split('\r\n');
    expect(lineas).toHaveLength(3);
    expect(lineas[0].split(',').slice(0, 4)).toEqual(['Nombre', 'Apellidos', 'Teléfono', 'Correo']);
    expect(lineas[1]).toContain('Huésped');
    expect(lineas[1]).toContain('WhatsApp');
    expect(lineas[1]).toContain('Marina Zanirato');
    expect(lineas[1]).toContain('"vip; usa"');
    expect(lineas[2]).toContain('Agencia');
    expect(lineas[2]).toContain(',Sí,');
  });

  it('agrega una columna por campo personalizado, con su nombre', () => {
    const csv = csvContactos([fila()], new Map(), [{ clave: 'checkin', nombre: 'Check-In' }]);
    const [cab, l1] = csv.slice(1).split('\r\n');
    expect(cab.endsWith(',Check-In')).toBe(true);
    expect(l1.endsWith(',2026-12-01')).toBe(true);
  });

  it('origen desconocido sale tal cual', () => {
    expect(csvContactos([fila({ origen: 'feria_2026' })], new Map())).toContain('feria_2026');
  });
});

describe('nombreArchivoCsv', () => {
  it('usa la fecha de Costa Rica', () => {
    // 3 a. m. UTC del 12 = 9 p. m. del 11 en Costa Rica.
    expect(nombreArchivoCsv(new Date('2026-11-12T03:00:00Z'))).toBe('contactos-natural-lodge-2026-11-11.csv');
  });
});
