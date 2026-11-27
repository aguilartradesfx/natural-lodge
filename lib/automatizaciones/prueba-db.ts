// Base de datos falsa para las pruebas (vitest): imita la cadena de supabase-js
// (from().select().eq()…, insert/update/upsert/delete, rpc) y registra cada operación.
// Cada prueba decide qué devuelve con `responder`. Solo lo usan los *.test.ts.

export interface OpFalsa {
  tabla: string;
  op: 'select' | 'insert' | 'update' | 'upsert' | 'delete' | 'rpc';
  payload?: unknown;
  filtros: [string, string, unknown][];
  unico: boolean;
}

export interface RespuestaFalsa {
  data?: unknown;
  error?: { message: string; code?: string } | null;
  count?: number | null;
}

export function dbFalsa(responder: (op: OpFalsa) => RespuestaFalsa | undefined = () => undefined) {
  const ops: OpFalsa[] = [];

  const resolver = (op: OpFalsa) => {
    ops.push(op);
    const r = responder(op) ?? {};
    return Promise.resolve({ data: r.data ?? null, error: r.error ?? null, count: r.count ?? null });
  };

  function from(tabla: string) {
    const op: OpFalsa = { tabla, op: 'select', filtros: [], unico: false };
    let decidida = false;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const b: any = {
      select: () => {
        if (!decidida) op.op = 'select';
        decidida = true;
        return b;
      },
      insert: (p: unknown) => ((op.op = 'insert'), (op.payload = p), (decidida = true), b),
      update: (p: unknown) => ((op.op = 'update'), (op.payload = p), (decidida = true), b),
      upsert: (p: unknown) => ((op.op = 'upsert'), (op.payload = p), (decidida = true), b),
      delete: () => ((op.op = 'delete'), (decidida = true), b),
      maybeSingle: () => ((op.unico = true), b),
      single: () => ((op.unico = true), b),
      order: () => b,
      limit: () => b,
      range: () => b,
      then: (ok: (v: unknown) => unknown, mal?: (e: unknown) => unknown) => resolver(op).then(ok, mal),
    };
    for (const f of ['eq', 'neq', 'in', 'gte', 'lte', 'lt', 'gt', 'contains', 'ilike', 'is']) {
      b[f] = (c: string, v: unknown) => (op.filtros.push([f, c, v]), b);
    }
    b.not = (c: string, o: string, v: unknown) => (op.filtros.push([`not.${o}`, c, v]), b);
    b.or = (s: string) => (op.filtros.push(['or', '', s]), b);
    return b;
  }

  const db = {
    from,
    rpc: (nombre: string, args: unknown) => resolver({ tabla: nombre, op: 'rpc', payload: args, filtros: [], unico: false }),
  };
  return { db, ops };
}

/** El valor de un filtro `eq` de una operación (para responder según el filtro). */
export function filtro(op: OpFalsa, columna: string, tipo = 'eq'): unknown {
  return op.filtros.find(([t, c]) => t === tipo && c === columna)?.[2];
}
