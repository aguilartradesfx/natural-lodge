import { describe, expect, it } from 'vitest';
import { direccionYNombre, esDireccionPropia, etiqueta, htmlDeCopia, sinCitado } from './entrantes';

describe('direccionYNombre', () => {
  it('lee "Nombre <correo>", comillas, objetos y listas', () => {
    expect(direccionYNombre('Ana Mora <Ana@X.com>')).toEqual({ email: 'ana@x.com', nombre: 'Ana Mora' });
    expect(direccionYNombre('"Mora, Ana" <ana@x.com>')).toEqual({ email: 'ana@x.com', nombre: 'Mora, Ana' });
    expect(direccionYNombre('ana@x.com')).toEqual({ email: 'ana@x.com', nombre: null });
    expect(direccionYNombre({ email: 'ana@x.com', name: 'Ana' })).toEqual({ email: 'ana@x.com', nombre: 'Ana' });
    expect(direccionYNombre(['Ana <ana@x.com>', 'otro@y.com'])).toEqual({ email: 'ana@x.com', nombre: 'Ana' });
    expect(direccionYNombre('no es un correo')).toBeNull();
    expect(direccionYNombre(null)).toBeNull();
  });
});

describe('sinCitado', () => {
  it('corta el historial citado de Gmail en inglés y en español', () => {
    expect(sinCitado('Yes, we arrive at 4pm.\n\nOn Tue, Dec 9, 2026 at 9:00 AM Natural Lodge <reservaciones@x.com> wrote:\n> Dear Joe,\n> ...')).toBe('Yes, we arrive at 4pm.');
    expect(sinCitado('Llegamos a las 4.\n\nEl mar, 9 dic 2026 a las 9:00, Natural Lodge\n<reservaciones@x.com> escribió:\n> Hola')).toBe('Llegamos a las 4.');
  });

  it('corta el de Outlook y las líneas con ">"', () => {
    expect(sinCitado('Thanks!\r\n\r\nFrom: Natural Lodge <r@x.com>\r\nSent: Tuesday\r\nSubject: Welcome')).toBe('Thanks!');
    expect(sinCitado('Perfect\n-----Original Message-----\nFrom: x')).toBe('Perfect');
    expect(sinCitado('Great\n> quoted line\n> more')).toBe('Great');
  });

  it('si todo era cita, deja el texto entero', () => {
    expect(sinCitado('> solo cita')).toBe('> solo cita');
    expect(sinCitado('  Hola  ')).toBe('Hola');
  });
});

describe('esDireccionPropia', () => {
  const propias = ['canonegrocostarica.com', 'canonegrolodge.com'];
  it('el dominio del lodge y sus subdominios', () => {
    expect(esDireccionPropia('reservaciones@canonegrolodge.com', propias)).toBe(true);
    expect(esDireccionPropia('x@mail.canonegrocostarica.com', propias)).toBe(true);
    expect(esDireccionPropia('ana@gmail.com', propias)).toBe(false);
    expect(esDireccionPropia('ana@notcanonegrolodge.com', propias)).toBe(false);
  });
});

describe('etiqueta', () => {
  it('lee las etiquetas en lista o en objeto', () => {
    expect(etiqueta([{ name: 'contactoId', value: 'c1' }], 'contactoId')).toBe('c1');
    expect(etiqueta({ contactoId: 'c1' }, 'contactoId')).toBe('c1');
    expect(etiqueta(undefined, 'contactoId')).toBeNull();
    expect(etiqueta([{ name: 'otra', value: 'x' }], 'contactoId')).toBeNull();
  });
});

describe('htmlDeCopia', () => {
  it('pone quién respondió y el enlace al panel, escapando lo que viene de afuera', () => {
    const h = htmlDeCopia({ nombre: 'Ana <script>', email: 'ana@x.com', asunto: 'Re: Welcome', enlace: 'https://panel/contactos/c1', html: '<p>Hola</p>', texto: null, adjuntos: 0 });
    expect(h).toContain('Ana &lt;script&gt;');
    expect(h).toContain('ana@x.com');
    expect(h).toContain('href="https://panel/contactos/c1"');
    expect(h).toContain('<p>Hola</p>');
  });

  it('sin HTML usa el texto escapado y avisa de adjuntos que no se pudieron copiar', () => {
    const h = htmlDeCopia({ nombre: null, email: 'ana@x.com', asunto: null, enlace: 'https://panel/contactos/c1', html: null, texto: 'a < b\nlinea 2', adjuntos: 2 });
    expect(h).toContain('a &lt; b<br>linea 2');
    expect(h).toContain('2 adjuntos');
  });
});
