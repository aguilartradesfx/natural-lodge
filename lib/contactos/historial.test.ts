import { describe, expect, it } from 'vitest';
import { adjuntosDe, autorDe, cursorDe, filtroAntesDe, leerCursor, leerFiltroHistorial, tiposDeFiltro } from './historial';

const equipo = [
  { email: 'marinaz@canonegrolodge.com', nombre: 'Marina Zanirato' },
  { email: null, nombre: 'Sin correo' },
];

describe('tiposDeFiltro', () => {
  it('todo = sin filtro', () => {
    expect(tiposDeFiltro('todo')).toBeNull();
  });

  it('mensajes, notas y sistema no se pisan y cubren todos los tipos', () => {
    const m = tiposDeFiltro('mensajes')!;
    const n = tiposDeFiltro('notas')!;
    const s = tiposDeFiltro('sistema')!;
    expect(m).toEqual(expect.arrayContaining(['whatsapp', 'instagram', 'messenger', 'sms', 'correo', 'comentario']));
    expect(n).toEqual(['nota', 'llamada']);
    expect(s).toEqual(expect.arrayContaining(['sistema', 'cambio_etapa', 'tarea', 'reserva', 'automatizacion']));
    const todos = [...m, ...n, ...s];
    expect(new Set(todos).size).toBe(todos.length);
    expect(todos).toHaveLength(16);
  });

  it('un filtro desconocido en la URL es "todo"', () => {
    expect(leerFiltroHistorial('borrar')).toBe('todo');
    expect(leerFiltroHistorial('notas')).toBe('notas');
  });
});

describe('autorDe', () => {
  it('bot = Asistente IA; correo = la persona del equipo', () => {
    expect(autorDe('bot', equipo)).toEqual({ texto: 'Asistente IA', clase: 'bot' });
    expect(autorDe('MarinaZ@canonegrolodge.com', equipo)).toEqual({ texto: 'Marina Zanirato', clase: 'equipo' });
  });

  it('un correo que no es del equipo se muestra tal cual', () => {
    expect(autorDe('otra@x.com', equipo)).toEqual({ texto: 'otra@x.com', clase: 'equipo' });
  });

  it('automatización, GHL, importador y vacío', () => {
    expect(autorDe('automatizacion', equipo)?.clase).toBe('automatizacion');
    expect(autorDe('ghl', equipo)).toEqual({ texto: 'GHL', clase: 'importado' });
    expect(autorDe('importador', equipo)?.texto).toBe('Importado');
    expect(autorDe(null, equipo)).toBeNull();
    expect(autorDe('  ', equipo)).toBeNull();
  });
});

describe('cursor del historial', () => {
  const a = { id: '0276ee2b-e22b-49ec-b68e-597dd40e35bf', ocurrio_at: '2026-11-12T02:43:07.40976+00:00' };

  it('ida y vuelta', () => {
    expect(leerCursor(cursorDe(a))).toEqual({ fecha: a.ocurrio_at, id: a.id });
  });

  it('rechaza basura', () => {
    expect(leerCursor('x|y')).toBeNull();
    expect(leerCursor('')).toBeNull();
    expect(leerCursor(`2026-01-01|drop table`)).toBeNull();
  });

  it('filtro "más viejo que" con desempate por id y la fecha entre comillas', () => {
    expect(filtroAntesDe({ fecha: a.ocurrio_at, id: a.id })).toBe(
      `ocurrio_at.lt."${a.ocurrio_at}",and(ocurrio_at.eq."${a.ocurrio_at}",id.lt.${a.id})`,
    );
  });
});

describe('adjuntosDe', () => {
  it('URLs http(s) con su clase y un nombre legible en vez del hash', () => {
    const r = adjuntosDe({
      adjuntos: [
        'https://link.bralto.io/conversations-assets/x/363bb55a-d676-4b16-9715-5272693ef187.mp4',
        'https://x.com/a/5ff4a010-6642-4b3e-8334-49a9953c31a4.jpeg',
        'https://x.com/a/Tarifas%202027.pdf',
        'https://x.com/a/abcdef0123456789abcdef.ogg',
        'javascript:alert(1)',
        42,
      ],
    });
    expect(r.map((x) => [x.clase, x.nombre])).toEqual([
      ['video', 'Video'],
      ['imagen', 'Imagen'],
      ['documento', 'Tarifas 2027.pdf'],
      ['audio', 'Nota de voz'],
    ]);
  });

  it('acepta objetos con url y tolera datos sin adjuntos', () => {
    expect(adjuntosDe({ adjuntos: [{ url: 'https://x.com/f.png' }] })[0].clase).toBe('imagen');
    expect(adjuntosDe({})).toEqual([]);
    expect(adjuntosDe(null)).toEqual([]);
  });
});
