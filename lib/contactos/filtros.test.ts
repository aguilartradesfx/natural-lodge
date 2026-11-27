import { describe, expect, it } from 'vitest';
import {
  FILTROS_VACIOS,
  aParams,
  aplicarFiltros,
  aplicarOrden,
  filtroBusqueda,
  filtrosActivos,
  leerFiltros,
  rangoPagina,
  totalPaginas,
  type ConsultaFiltrable,
} from './filtros';

/** Consulta falsa: anota cada llamada en vez de pegarle a Supabase. */
class Anotadora implements ConsultaFiltrable<Anotadora> {
  llamadas: unknown[][] = [];
  private anotar(...a: unknown[]) {
    this.llamadas.push(a);
    return this;
  }
  eq(c: string, v: unknown) {
    return this.anotar('eq', c, v);
  }
  contains(c: string, v: unknown) {
    return this.anotar('contains', c, v);
  }
  or(f: string) {
    return this.anotar('or', f);
  }
  is(c: string, v: null) {
    return this.anotar('is', c, v);
  }
  not(c: string, op: string, v: unknown) {
    return this.anotar('not', c, op, v);
  }
  order(c: string, o?: unknown) {
    return this.anotar('order', c, o);
  }
}

const RESP = '866e2e85-f204-4e99-aef5-7cc031d75c43';

describe('leerFiltros', () => {
  it('sin parámetros devuelve los valores por defecto', () => {
    expect(leerFiltros(new URLSearchParams())).toEqual(FILTROS_VACIOS);
  });

  it('lee todo lo válido de la URL', () => {
    const f = leerFiltros(
      new URLSearchParams(`q=%20ana%20&tipo=agencia&etiqueta=usa&origen=whatsapp&responsable=${RESP}&conversacion=1&orden=nombre&pagina=3`),
    );
    expect(f).toEqual({ q: 'ana', tipo: 'agencia', etiqueta: 'usa', origen: 'whatsapp', responsable: RESP, conversacion: true, orden: 'nombre', pagina: 3 });
  });

  it('ignora valores desconocidos o peligrosos', () => {
    const f = leerFiltros({ tipo: 'cliente', responsable: 'drop table', orden: 'random', pagina: '-4', conversacion: 'si' });
    expect(f.tipo).toBe('');
    expect(f.responsable).toBe('');
    expect(f.orden).toBe('reciente');
    expect(f.pagina).toBe(1);
    expect(f.conversacion).toBe(false);
  });

  it('acepta "sin" como responsable y el primer valor de un arreglo (searchParams de Next)', () => {
    expect(leerFiltros({ responsable: 'sin', q: ['uno', 'dos'] })).toMatchObject({ responsable: 'sin', q: 'uno' });
  });
});

describe('aParams', () => {
  it('omite los valores por defecto', () => {
    expect(aParams(FILTROS_VACIOS).toString()).toBe('');
  });

  it('ida y vuelta con leerFiltros', () => {
    const f = { ...FILTROS_VACIOS, q: 'mora', etiqueta: 'priority-a', responsable: 'sin', conversacion: true, orden: 'creado' as const, pagina: 2 };
    expect(leerFiltros(aParams(f))).toEqual(f);
  });
});

describe('filtrosActivos', () => {
  it('cuenta tipo, etiqueta, origen, responsable y conversación (no la búsqueda ni el orden)', () => {
    expect(filtrosActivos({ ...FILTROS_VACIOS, q: 'x', orden: 'nombre' })).toBe(0);
    expect(filtrosActivos({ ...FILTROS_VACIOS, tipo: 'huesped', conversacion: true, responsable: 'sin' })).toBe(3);
  });
});

describe('filtroBusqueda', () => {
  it('busca en nombre, apellidos, correo y empresa', () => {
    expect(filtroBusqueda('fora')).toBe('nombre.ilike.*fora*,apellidos.ilike.*fora*,email.ilike.*fora*,empresa.ilike.*fora*');
  });

  it('con 3 o más dígitos también busca el teléfono por dígitos', () => {
    expect(filtroBusqueda('8547-0437')).toContain('telefono.ilike.*85470437*');
    expect(filtroBusqueda('85')).not.toContain('telefono');
  });

  it('con dos palabras busca nombre + apellidos', () => {
    expect(filtroBusqueda('Ana María Mora')).toContain('and(nombre.ilike.*Ana*,apellidos.ilike.*María Mora*)');
  });

  it('saca los caracteres que rompen el filtro de PostgREST', () => {
    const f = filtroBusqueda('a,b(c)*"d\\e%:f');
    expect(f).not.toMatch(/[%"\\:]/);
    expect(f).toContain('nombre.ilike.*a b c d e f*');
    expect(filtroBusqueda(' ,() ')).toBeNull();
  });
});

describe('aplicarFiltros', () => {
  it('sin filtros no toca la consulta', () => {
    expect(aplicarFiltros(new Anotadora(), FILTROS_VACIOS).llamadas).toEqual([]);
  });

  it('cada filtro se vuelve su condición', () => {
    const q = aplicarFiltros(new Anotadora(), { ...FILTROS_VACIOS, tipo: 'huesped', etiqueta: 'usa', origen: 'orbe', responsable: RESP, conversacion: true, q: 'lodge' });
    expect(q.llamadas).toEqual([
      ['eq', 'tipo', 'huesped'],
      ['contains', 'etiquetas', ['usa']],
      ['eq', 'origen', 'orbe'],
      ['eq', 'responsable_id', RESP],
      ['not', 'ultimo_entrante_at', 'is', null],
      ['or', filtroBusqueda('lodge')],
    ]);
  });

  it('"sin asignar" filtra responsable vacío', () => {
    expect(aplicarFiltros(new Anotadora(), { ...FILTROS_VACIOS, responsable: 'sin' }).llamadas).toEqual([['is', 'responsable_id', null]]);
  });
});

describe('aplicarOrden', () => {
  it('último contacto primero, sin fecha al final, con desempate estable', () => {
    expect(aplicarOrden(new Anotadora(), 'reciente').llamadas).toEqual([
      ['order', 'ultimo_contacto_at', { ascending: false, nullsFirst: false }],
      ['order', 'created_at', { ascending: false }],
      ['order', 'id', { ascending: true }],
    ]);
  });

  it('por nombre, A–Z', () => {
    expect(aplicarOrden(new Anotadora(), 'nombre').llamadas[0]).toEqual(['order', 'nombre', { ascending: true, nullsFirst: false }]);
  });
});

describe('paginación', () => {
  it('rango de .range() inclusivo', () => {
    expect(rangoPagina(1)).toEqual([0, 49]);
    expect(rangoPagina(3)).toEqual([100, 149]);
    expect(rangoPagina(0)).toEqual([0, 49]);
  });

  it('total de páginas, mínimo 1', () => {
    expect(totalPaginas(0)).toBe(1);
    expect(totalPaginas(50)).toBe(1);
    expect(totalPaginas(1502)).toBe(31);
  });
});
