import { describe, it, expect } from 'vitest';
import { ErrorCrm } from '@/lib/crm/contactos';
import { PLANTILLA_AVISO_EQUIPO, limpiarParametro, parametrosAvisoEquipo, telefonosParaAvisar, numerosDelEquipo, destinatariosAviso, validarNumerosAviso } from './avisos';

describe('aviso al equipo por WhatsApp (plantilla aviso_equipo_asistente)', () => {
  it('cuatro valores: quién, canal, motivo y enlace a la bandeja', () => {
    const p = parametrosAvisoEquipo({
      nombre: 'Jeff Araya',
      telefono: '+50688850447',
      canal: 'WhatsApp',
      motivo: 'Agencia o tour operador',
      resumen: 'Consulta del 4 al 6 de marzo para 2 Standard y 1 de guía.\nIntentó llamar sin respuesta.',
      urgente: true,
      enlace: 'https://natural-lodge.vercel.app/bandeja/8416e260',
    });
    expect(p).toHaveLength(PLANTILLA_AVISO_EQUIPO.variables);
    expect(p[0]).toBe('Jeff Araya (+50688850447)');
    expect(p[1]).toBe('WhatsApp');
    expect(p[2]).toBe('URGENTE. Agencia o tour operador. Consulta del 4 al 6 de marzo para 2 Standard y 1 de guía. Intentó llamar sin respuesta.');
    expect(p[3]).toBe('https://natural-lodge.vercel.app/bandeja/8416e260');
  });

  it('Meta rechaza saltos de línea, tabs y muchos espacios seguidos en un valor', () => {
    expect(limpiarParametro('a\n\nb\tc     d', 100)).toBe('a b c d');
    expect(limpiarParametro('x'.repeat(50), 10)).toBe(`${'x'.repeat(9)}…`);
    expect(limpiarParametro('   ', 10)).toBe('-');
  });

  it('sin teléfono, solo el nombre', () => {
    const p = parametrosAvisoEquipo({ nombre: 'aleaguilarmkt', telefono: null, canal: 'Instagram', motivo: 'Otro', resumen: '', urgente: false, enlace: 'https://x/bandeja/1' });
    expect(p[0]).toBe('aleaguilarmkt');
    expect(p[2]).toBe('Otro.');
  });

  it('a quién avisar: números normalizados, sin repetir y nunca al mismo contacto', () => {
    expect(telefonosParaAvisar(['+506 7033 3882', '70333882', '+506 8870 1179'], null)).toEqual(['+50670333882', '+50688701179']);
    expect(telefonosParaAvisar(['+50670333882', '+50688271970'], '+50688271970')).toEqual(['+50670333882']);
    expect(telefonosParaAvisar(['', 'abc'], null)).toEqual([]);
  });
});

describe('números del equipo (el bot no les contesta)', () => {
  it('los teléfonos de Usuarios y de avisos, menos los de prueba', () => {
    const n = numerosDelEquipo(['+50688271970', '+506 7033 3882', null], ['+50688701179'], ['88271970']);
    expect(n.has('+50670333882')).toBe(true);
    expect(n.has('+50688701179')).toBe(true);
    // Kenneth marcó su número para probar el bot: le contesta como a cualquier huésped.
    expect(n.has('+50688271970')).toBe(false);
  });
});

describe('quién recibe el aviso (Usuarios + números agregados en Avisos)', () => {
  const persona = (nombre: string, telefono: string | null, email: string | null, recibe_avisos: boolean, activo = true) => ({ nombre, telefono, email, recibe_avisos, activo });

  it('las personas de Usuarios con "Recibe los avisos" y los números agregados encendidos', () => {
    const d = destinatariosAviso(
      [
        persona('Lorena', '+50670333882', 'reservaciones@canonegrolodge.com', true),
        persona('Marina', '+506 8870 1179', 'MarinaZ@canonegrolodge.com', true),
        persona('Kenneth', '+50688271970', 'xdigitalcr@gmail.com', false),
        persona('Juan', '+50683526555', 'op@canonegrolodge.com', true, false),
        persona('Jessica', null, 'recepcioncanonegro@gmail.com', true),
      ],
      [
        { id: 'r1', nombre: 'Recepción', telefono: '+50624641000', activo: true },
        { id: 'r2', nombre: 'Celular de guardia', telefono: '+50688889999', activo: false },
      ],
    );
    expect(d.telefonos).toEqual(['+50670333882', '+50688701179', '+50624641000']);
    // Jessica no tiene teléfono: le llega solo por correo (si el correo está encendido).
    expect(d.correos).toEqual(['reservaciones@canonegrolodge.com', 'marinaz@canonegrolodge.com', 'recepcioncanonegro@gmail.com']);
  });

  it('un número que está en Usuarios y también agregado no recibe dos avisos', () => {
    const d = destinatariosAviso([persona('Lorena', '+50670333882', null, true)], [{ id: 'x', nombre: 'Lorena cel', telefono: '70333882', activo: true }]);
    expect(d.telefonos).toEqual(['+50670333882']);
  });

  it('valida los números agregados: nombre, teléfono con o sin +506, sin repetir', () => {
    const n = validarNumerosAviso([
      { id: 'a', nombre: '  Recepción  ', telefono: '2464 1000', activo: true },
      { id: 'b', nombre: 'Guardia', telefono: '+1 (469) 763-4786' },
    ]);
    expect(n).toEqual([
      { id: 'a', nombre: 'Recepción', telefono: '+50624641000', activo: true },
      { id: 'b', nombre: 'Guardia', telefono: '+14697634786', activo: true },
    ]);
  });

  it('rechaza listas o números inválidos con un mensaje claro', () => {
    expect(() => validarNumerosAviso('x')).toThrow(ErrorCrm);
    expect(() => validarNumerosAviso([{ id: 'a', nombre: '', telefono: '88889999' }])).toThrow(/nombre/i);
    expect(() => validarNumerosAviso([{ id: 'a', nombre: 'Recepción', telefono: '123' }])).toThrow(/Recepción/);
    expect(() =>
      validarNumerosAviso([
        { id: 'a', nombre: 'Uno', telefono: '88889999' },
        { id: 'b', nombre: 'Dos', telefono: '+506 8888 9999' },
      ]),
    ).toThrow(/repetido/i);
    expect(() => validarNumerosAviso(Array.from({ length: 21 }, (_, i) => ({ id: String(i), nombre: `N${i}`, telefono: `8888${String(i).padStart(4, '0')}` })))).toThrow(/20/);
  });

  it('a un número agregado sin id le asigna uno', () => {
    const [n] = validarNumerosAviso([{ nombre: 'Recepción', telefono: '24641000' }]);
    expect(n.id).toMatch(/^[\w-]{6,}$/);
  });
});
