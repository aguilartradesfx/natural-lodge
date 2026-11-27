import { describe, expect, it } from 'vitest';
import { ErrorCrm } from '@/lib/crm/contactos';
import { validarPersona } from './equipo';

describe('validarPersona', () => {
  it('una persona nueva necesita nombre', () => {
    expect(() => validarPersona({}, true)).toThrow(/nombre/);
    expect(validarPersona({ nombre: '  Ana   Mora ' }, true)).toEqual({ nombre: 'Ana Mora' });
  });

  it('al editar solo valida lo que viene', () => {
    expect(validarPersona({ recibe_avisos: true }, false)).toEqual({ recibe_avisos: true });
  });

  it('normaliza correo y teléfono; vacío los borra', () => {
    expect(validarPersona({ email: ' Ana@Lodge.CR ', telefono: '8547 0437' }, false)).toEqual({ email: 'ana@lodge.cr', telefono: '+50685470437' });
    expect(validarPersona({ email: '', telefono: '' }, false)).toEqual({ email: null, telefono: null });
    expect(() => validarPersona({ email: 'ana@' }, false)).toThrow(ErrorCrm);
    expect(() => validarPersona({ telefono: '12' }, false)).toThrow(/teléfono/);
  });

  it('rol, color e interruptores válidos', () => {
    expect(validarPersona({ rol: 'solo_lectura', color: '#c6f36b', activo: false }, false)).toEqual({ rol: 'solo_lectura', color: '#C6F36B', activo: false });
    expect(() => validarPersona({ rol: 'dueño' }, false)).toThrow(/rol/);
    expect(() => validarPersona({ color: 'verde' }, false)).toThrow(/color/);
    expect(() => validarPersona({ activo: 'sí' }, false)).toThrow(ErrorCrm);
  });

  it('ignora campos que no se editan desde el panel', () => {
    expect(validarPersona({ auth_user_id: 'x', ghl_id: 'y' }, false)).toEqual({});
  });
});
