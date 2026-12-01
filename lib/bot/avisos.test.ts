import { describe, it, expect } from 'vitest';
import { PLANTILLA_AVISO_EQUIPO, limpiarParametro, parametrosAvisoEquipo, telefonosParaAvisar, numerosDelEquipo } from './avisos';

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
