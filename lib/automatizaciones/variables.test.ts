import { describe, expect, it } from 'vitest';
import { agregarPieBaja, diccionario, fechaLegible, htmlATexto, renderizar, variablesUsadas, type FuentesVariables } from './variables';
import { armarCorreo } from './armado';

const ANA: FuentesVariables = {
  contacto: { nombre: 'Ana', apellidos: 'Mora', email: 'ana@x.com', telefono: '+50685470437', empresa: 'Maple Travel', campos: { iata: '123' } },
  reserva: { id_reserva_principal: 'HERXCNQ', check_in: '2027-01-07T15:00:00-06:00', check_out: '2027-01-10T11:00:00-06:00', tipo_habitacion: 'DBL', adultos: 2, ninos: 1 },
  extra: { enlace_resena: 'https://g.page/r/x' },
  enlaceBaja: 'https://panel/baja?c=1&f=2',
};

describe('renderizar (variables estilo GHL)', () => {
  it('llena las variables del contacto', () => {
    expect(renderizar('Hi {{contact.first_name}} {{ contact.last_name }} ({{contact.email}})', ANA).texto).toBe('Hi Ana Mora (ana@x.com)');
    expect(renderizar('{{contact.name}} · {{contact.company_name}}', ANA).texto).toBe('Ana Mora · Maple Travel');
  });

  it('llena los campos de la reserva con los nombres de GHL y fechas legibles', () => {
    const r = renderizar('#{{contact.id_de_reserva}} {{contact.tipo_de_habitacin}} {{contact.checkin}} → {{contact.checkout}}', ANA);
    expect(r.texto).toBe('#HERXCNQ DBL January 7, 2027 → January 10, 2027');
    expect(r.faltantes).toEqual([]);
  });

  it('nombres en mayúsculas (como llegan de Orbe) salen con mayúscula inicial', () => {
    const gritado: FuentesVariables = { contacto: { ...ANA.contacto!, nombre: 'JOE', apellidos: "DE LA CRUZ-O'NEIL" } };
    expect(renderizar('Dear {{contact.first_name}} / {{contact.name}}', gritado).texto).toBe("Dear Joe / Joe De La Cruz-O'Neil");
    expect(diccionario({ contacto: { ...ANA.contacto!, nombre: 'maría josé' } })['contact.first_name']).toBe('María José');
    // Si ya viene con mayúsculas y minúsculas, se respeta tal cual.
    expect(diccionario({ contacto: { ...ANA.contacto!, nombre: 'McKenzie' } })['contact.first_name']).toBe('McKenzie');
  });

  it('la habitación sale con su nombre, no con el código de Orbe', () => {
    const con = (tipo_habitacion: string, idioma?: string): FuentesVariables => ({ ...ANA, reserva: { ...ANA.reserva!, tipo_habitacion }, idioma });
    expect(diccionario(con('STAN'))['contact.tipo_de_habitacin']).toBe('Standard Room');
    expect(diccionario(con('SUP'))['reserva.habitacion']).toBe('Superior Room');
    expect(diccionario(con('SUP_DOUBLE'))['contact.tipo_de_habitacion']).toBe('Superior Room (two double beds)');
    expect(diccionario(con('SUPR'))['reserva.habitacion']).toBe('Superior Room');
    expect(diccionario(con('STAN', 'es'))['reserva.habitacion']).toBe('Habitación Estándar');
    expect(diccionario(con('SUP_DOUBLE', 'es'))['reserva.habitacion']).toBe('Habitación Superior (dos camas dobles)');
    // Un código que no conocemos queda como viene.
    expect(diccionario(con('WETL'))['reserva.habitacion']).toBe('WETL');
  });

  it('fechas en español si la plantilla es en español', () => {
    expect(fechaLegible('2027-01-07T15:00:00-06:00', 'es')).toBe('7 de enero de 2027');
  });

  it('noches y huéspedes', () => {
    expect(diccionario(ANA)['reserva.noches']).toBe('3');
    expect(diccionario(ANA)['reserva.huespedes']).toBe('3');
  });

  it('lo que no tiene dato queda vacío y se informa', () => {
    const r = renderizar('Hi {{contact.first_name}}, check-in {{contact.checkin}}', { contacto: { ...ANA.contacto!, nombre: null } });
    expect(r.texto).toBe('Hi , check-in ');
    expect(r.faltantes).toEqual(['contact.first_name', 'contact.checkin']);
  });

  it('acepta un valor por defecto', () => {
    const sinNombre = { contacto: { ...ANA.contacto!, nombre: null } };
    expect(renderizar('Dear {{ contact.first_name | default: "friend" }}', sinNombre).texto).toBe('Dear friend');
    expect(renderizar("Dear {{contact.first_name | default: 'friend'}}", ANA).texto).toBe('Dear Ana');
    expect(renderizar('Dear {{ contact.first_name | default: "friend" }}', sinNombre).faltantes).toEqual([]);
  });

  it('campos personalizados por su clave', () => {
    expect(renderizar('IATA {{contact.iata}}', ANA).texto).toBe('IATA 123');
  });

  it('en HTML escapa los valores y reemplaza #UNSUBSCRIBE#', () => {
    const malo = { ...ANA, contacto: { ...ANA.contacto!, nombre: '<b>Ana</b>' } };
    const r = renderizar('<p>Hi {{contact.first_name}}</p><a href="#UNSUBSCRIBE#">Unsubscribe</a>', malo, { html: true });
    expect(r.texto).toBe('<p>Hi &lt;b&gt;Ana&lt;/b&gt;</p><a href="https://panel/baja?c=1&amp;f=2">Unsubscribe</a>');
  });

  it('sin enlace de baja, #UNSUBSCRIBE# queda como faltante', () => {
    expect(renderizar('<a href="#UNSUBSCRIBE#">x</a>', { contacto: ANA.contacto }, { html: true }).faltantes).toContain('#UNSUBSCRIBE#');
  });

  it('lista las variables usadas', () => {
    expect(variablesUsadas('{{contact.first_name}} {{ contact.first_name }} {{enlace_resena}}')).toEqual(['contact.first_name', 'enlace_resena']);
  });
});

describe('armarCorreo', () => {
  const base = { id: 'p1', nombre: 'Correo 1', asunto: 'Hello {{contact.first_name}}', cuerpo: '<html><body><p>Hi {{contact.first_name}}</p></body></html>', categoria: 'prospeccion', idioma: 'en' };

  it('arma asunto y cuerpo', () => {
    const c = armarCorreo(base, ANA);
    expect(c.asunto).toBe('Hello Ana');
    expect(c.html).toContain('<p>Hi Ana</p>');
  });

  it('agrega el pie de baja a la prospección que no lo trae (CASL)', () => {
    const c = armarCorreo(base, ANA);
    expect(c.pieAgregado).toBe(true);
    expect(c.html).toMatch(/Unsubscribe<\/a><\/div><\/body>/);
    expect(c.html).toContain('https://panel/baja?c=1&amp;f=2');
  });

  it('no duplica el enlace si la plantilla ya trae #UNSUBSCRIBE#', () => {
    const c = armarCorreo({ ...base, cuerpo: '<p>Hi</p><a href="#UNSUBSCRIBE#">Unsubscribe</a>' }, ANA);
    expect(c.pieAgregado).toBe(false);
    expect(c.html.match(/Unsubscribe/g)).toHaveLength(1);
  });

  it('a los huéspedes no les agrega pie', () => {
    expect(armarCorreo({ ...base, categoria: 'huesped' }, ANA).pieAgregado).toBe(false);
  });

  it('una plantilla sin asunto da asunto vacío (no se envía)', () => {
    expect(armarCorreo({ ...base, asunto: null }, ANA).asunto).toBe('');
    expect(armarCorreo({ ...base, asunto: '   ' }, ANA).asunto).toBe('');
  });
});

describe('agregarPieBaja / htmlATexto', () => {
  it('pone el pie antes de </body> o al final', () => {
    expect(agregarPieBaja('<body>x</body>', 'https://b')).toMatch(/x<div.*Unsubscribe<\/a><\/div><\/body>$/);
    expect(agregarPieBaja('<p>x</p>', 'https://b')).toMatch(/^<p>x<\/p><div/);
  });

  it('saca el texto plano', () => {
    expect(htmlATexto('<style>p{}</style><p>Hola&nbsp;Ana</p><p>Chao</p>')).toBe('Hola Ana\nChao');
  });
});
