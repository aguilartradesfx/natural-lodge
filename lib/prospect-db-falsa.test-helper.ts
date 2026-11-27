// Base en memoria para las pruebas del importador: lo justo de la cadena de supabase-js
// que usan prospect-importer.ts y registrarActividad (select/insert/update + eq/in/
// order/limit/single/maybeSingle). Filtra de verdad, así lo que se prueba es el efecto
// sobre las filas y no las llamadas. Adaptada de la de EcoViva (dbFalsa.test-helper.ts).
import { randomUUID } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Fila = Record<string, any>;

type Modo = 'select' | 'insert' | 'update' | 'delete';

export interface OpcionesDbFalsa {
  /** Devuelve un mensaje para simular un error de la base en esa operación. */
  fallar?: (tabla: string, modo: Modo, fila?: Fila) => string | null;
}

const DEFECTOS: Record<string, () => Fila> = {
  contactos: () => ({
    nombre: null,
    apellidos: null,
    empresa: null,
    email: null,
    telefono: null,
    pais: null,
    ciudad: null,
    tipo: 'prospecto',
    origen: 'manual',
    atribucion: {},
    campos: {},
    etiquetas: [],
    ultimo_contacto_at: null,
  }),
  actividades: () => ({ datos: {}, direccion: null, autor: null, externo_id: null, contenido: null }),
  oportunidades: () => ({ valor: null, moneda: 'USD', estado: 'abierta', orden: 0 }),
};

export interface DbFalsa {
  db: SupabaseClient;
  tablas: Record<string, Fila[]>;
}

export function crearDbFalsa(inicial: Record<string, Fila[]> = {}, opts: OpcionesDbFalsa = {}): DbFalsa {
  const tablas: Record<string, Fila[]> = structuredClone(inicial);

  const from = (tabla: string) => {
    tablas[tabla] ??= [];
    const filtros: ((f: Fila) => boolean)[] = [];
    let modo: Modo = 'select';
    let nuevas: Fila[] = [];
    let cambios: Fila = {};
    let orden: { campo: string; asc: boolean } | null = null;
    let tope = Infinity;
    let unaSola: 'single' | 'maybe' | null = null;

    const resolver = (): { data: unknown; error: { message: string; code?: string } | null } => {
      let res: Fila[];
      if (modo === 'insert') {
        res = [];
        for (const n of nuevas) {
          const falla = opts.fallar?.(tabla, 'insert', n);
          if (falla) return { data: null, error: { message: falla } };
          const fila: Fila = { ...(DEFECTOS[tabla]?.() ?? {}), id: randomUUID(), created_at: new Date().toISOString(), ...structuredClone(n) };
          tablas[tabla].push(fila);
          res.push(fila);
        }
      } else {
        const falla = opts.fallar?.(tabla, modo);
        if (falla) return { data: null, error: { message: falla } };
        res = tablas[tabla].filter((f) => filtros.every((p) => p(f)));
        if (modo === 'update') for (const f of res) Object.assign(f, structuredClone(cambios));
        if (modo === 'delete') tablas[tabla] = tablas[tabla].filter((f) => !res.includes(f));
        if (orden) {
          const { campo, asc } = orden;
          res = [...res].sort((a, z) => {
            const x = a[campo];
            const y = z[campo];
            if (x === y) return 0;
            if (x === null || x === undefined) return 1;
            if (y === null || y === undefined) return -1;
            return (x < y ? -1 : 1) * (asc ? 1 : -1);
          });
        }
        res = res.slice(0, tope);
      }
      const copia = res.map((f) => structuredClone(f));
      if (unaSola === 'single') {
        return copia.length === 1 ? { data: copia[0], error: null } : { data: null, error: { message: `se esperaba 1 fila, hay ${copia.length}` } };
      }
      if (unaSola === 'maybe') return { data: copia[0] ?? null, error: null };
      return { data: copia, error: null };
    };

    const b = {
      select() {
        return b;
      },
      insert(filas: Fila | Fila[]) {
        modo = 'insert';
        nuevas = Array.isArray(filas) ? filas : [filas];
        return b;
      },
      update(c: Fila) {
        modo = 'update';
        cambios = c;
        return b;
      },
      delete() {
        modo = 'delete';
        return b;
      },
      eq(c: string, v: unknown) {
        filtros.push((f) => f[c] === v);
        return b;
      },
      neq(c: string, v: unknown) {
        filtros.push((f) => f[c] !== v);
        return b;
      },
      in(c: string, v: unknown[]) {
        filtros.push((f) => v.includes(f[c]));
        return b;
      },
      order(c: string, o: { ascending?: boolean } = {}) {
        orden = { campo: c, asc: o.ascending ?? true };
        return b;
      },
      limit(n: number) {
        tope = n;
        return b;
      },
      single() {
        unaSola = 'single';
        return b;
      },
      maybeSingle() {
        unaSola = 'maybe';
        return b;
      },
      then(ok: (r: unknown) => unknown, ko?: (e: unknown) => unknown) {
        return Promise.resolve(resolver()).then(ok, ko);
      },
    };
    return b;
  };
  return { db: { from } as unknown as SupabaseClient, tablas };
}

/** El CRM tal como quedó después de la importación de GHL: pipeline, etapas y campos. */
export function semillaCrm(): Record<string, Fila[]> {
  return {
    pipelines: [{ id: 'p-tap', nombre: 'Travel Agency Partnerships' }],
    pipeline_etapas: [
      { id: 'e-nuevo', pipeline_id: 'p-tap', nombre: 'Prospecto nuevo', orden: 0, tipo: 'abierta' },
      { id: 'e-contactado', pipeline_id: 'p-tap', nombre: 'Contactado', orden: 1, tipo: 'abierta' },
    ],
    campos_personalizados: ['lead_score', 'priority', 'lead_type', 'pitch_angle', 'market_reach', 'activity_level', 'content_fit', 'best_contact_url', 'lead_id', 'sitio_web', 'provincia'].map(
      (clave) => ({ clave }),
    ),
    contactos: [],
    actividades: [],
    oportunidades: [{ id: 'o-viejo', pipeline_id: 'p-tap', etapa_id: 'e-nuevo', orden: 0, nombre: 'Ya estaba' }],
  };
}
