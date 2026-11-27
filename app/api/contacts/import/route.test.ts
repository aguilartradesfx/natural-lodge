import { describe, it, expect, vi, beforeEach } from 'vitest';
import { crearDbFalsa, semillaCrm, type DbFalsa, type Fila, type OpcionesDbFalsa } from '@/lib/prospect-db-falsa.test-helper';

// El importador escribe en el CRM propio (Supabase). La sesión del panel se simula y
// la base es una en memoria que filtra de verdad (lib/prospect-db-falsa.test-helper.ts).
let falsa: DbFalsa;
vi.mock('@/lib/crm/panel', () => ({
  requireApi: vi.fn(async () => ({ user: { email: 'x@y.com' }, autor: 'x@y.com', db: falsa.db })),
}));

vi.mock('@/lib/prospect-summary', () => ({
  summarizeBatch: vi.fn(async () => ({ text: 'resumen', alerts: [] })),
}));

type LogArg = {
  workflow: string;
  node?: string;
  error: unknown;
  context?: Record<string, unknown>;
};
const errorLog = { logWorkflowError: vi.fn(async (_input: LogArg) => {}) };
vi.mock('@/lib/error-log', () => errorLog);

import { readFileSync } from 'node:fs';
import path from 'node:path';

function req(fileName: string, dryRun: boolean, startSequence = false): Request {
  const buf = readFileSync(path.resolve(import.meta.dirname, '../../../../tests/fixtures', fileName));
  const form = new FormData();
  form.set('file', new File([buf], fileName));
  if (startSequence) form.set('startSequence', '1');
  const url = `http://t/api/contacts/import${dryRun ? '?dryRun=1' : ''}`;
  return new Request(url, { method: 'POST', body: form });
}

function crm(contactos: Fila[] = [], opts: OpcionesDbFalsa = {}) {
  const semilla = semillaCrm();
  semilla.contactos = contactos;
  falsa = crearDbFalsa(semilla, opts);
}

const creados = () => falsa.tablas.contactos.filter((c) => c.origen === 'importado_archivo');
const notas = () => falsa.tablas.actividades.filter((a) => a.tipo === 'nota');
const oportunidadesNuevas = () => falsa.tablas.oportunidades.filter((o) => o.id !== 'o-viejo');

beforeEach(() => {
  crm();
  errorLog.logWorkflowError.mockClear();
});

describe('POST /api/contacts/import', () => {
  // Antes, un fallo inesperado devolvía un 500 mudo: el motivo real solo existía
  // en la ventana rodante de logs de Vercel, que rota en horas. Esta ruta la
  // dispara una persona con un archivo distinto cada vez, así que el error casi
  // nunca se puede reproducir después.
  it('un fallo inesperado se registra en Supabase y devuelve el motivo real', async () => {
    const { summarizeBatch } = await import('@/lib/prospect-summary');
    vi.mocked(summarizeBatch).mockRejectedValueOnce(new Error('Anthropic no responde'));
    const { POST } = await import('./route');
    const res = await POST(req('prospects.csv', true));
    expect(res.status).toBe(500);
    const body = await res.json();
    expect(body.error).toContain('Anthropic no responde');
    expect(errorLog.logWorkflowError).toHaveBeenCalledTimes(1);
    const arg = errorLog.logWorkflowError.mock.calls[0][0];
    expect(arg.workflow).toBe('importador_contactos');
    expect(arg.node).toBe('previsualizacion');
    expect(arg.context?.archivo).toBe('prospects.csv');
    expect(arg.context?.filas).toBe(20);
  });

  it('dryRun devuelve preview y NO escribe en el CRM', async () => {
    const { POST } = await import('./route');
    const res = await POST(req('prospects.csv', true));
    const body = await res.json();
    expect(body.ok).toBe(true);
    expect(body.preview.length).toBe(20);
    expect(body.metrics.total).toBe(20);
    expect(falsa.tablas.contactos).toHaveLength(0);
    expect(falsa.tablas.actividades).toHaveLength(0);
  });

  it('ejecución real crea contactos con etiquetas, nota y oportunidad', async () => {
    const { POST } = await import('./route');
    const res = await POST(req('prospects.csv', false));
    const body = await res.json();
    expect(body.ok).toBe(true);
    expect(body.report.created).toBe(20);
    expect(body.report.failed).toEqual([]);
    expect(creados()).toHaveLength(20);
    expect(creados().every((c) => c.tipo === 'agencia' && c.etiquetas.length > 0)).toBe(true);
    expect(creados().every((c) => c.atribucion.importado_por === 'x@y.com')).toBe(true);
    expect(notas()).toHaveLength(20);
    expect(oportunidadesNuevas()).toHaveLength(20);
    expect(oportunidadesNuevas().every((o) => o.etapa_id === 'e-nuevo')).toBe(true);
    expect(body.report.pipelineResolved).toBe(true);
    expect(body.report.missingCustomFields).toEqual([]);
  });

  it('un fallo por fila no aborta el lote', async () => {
    let primera = true;
    crm([], {
      fallar: (t, modo) => {
        if (t === 'contactos' && modo === 'insert' && primera) {
          primera = false;
          return 'connection reset';
        }
        return null;
      },
    });
    const { POST } = await import('./route');
    const res = await POST(req('prospects.csv', false));
    const body = await res.json();
    expect(body.report.failed.length).toBe(1);
    expect(body.report.created).toBe(19);
  });

  it('si no se puede revisar la base: 500 con el motivo, registrado, y nada creado', async () => {
    crm([], { fallar: (t, modo) => (t === 'contactos' && modo === 'select' ? 'timeout' : null) });
    const { POST } = await import('./route');
    const res = await POST(req('prospects.csv', false));
    expect(res.status).toBe(500);
    expect((await res.json()).error).toContain('timeout');
    expect(errorLog.logWorkflowError).toHaveBeenCalledTimes(1);
    expect(errorLog.logWorkflowError.mock.calls[0][0].node).toBe('importacion');
    expect(falsa.tablas.contactos).toHaveLength(0);
  });

  it('dedup por correo: el contacto existente se reporta como duplicado, el resto se crea', async () => {
    crm([
      {
        id: 'existing-cindy',
        email: 'cworsley@thetravelagentnextdoor.com',
        telefono: null,
        nombre: 'Cindy',
        apellidos: 'Worsley',
        empresa: 'The Travel Agent Next Door',
        etiquetas: ['b2b-agent'],
        campos: {},
      },
    ]);
    const { POST } = await import('./route');
    const res = await POST(req('prospects.csv', false));
    const body = await res.json();
    expect(body.report.updated).toBe(0);
    expect(body.report.created).toBe(19);
    expect(body.report.duplicates).toHaveLength(1);
    expect(body.report.duplicates[0].existingId).toBe('existing-cindy');
    expect(body.report.duplicates[0].matchedBy).toBe('email');
    expect(body.report.created + body.report.updated + body.report.failed.length + body.report.duplicates.length).toBe(20);
    // La fila duplicada no genera nota ni oportunidad, ni toca al existente.
    expect(notas()).toHaveLength(19);
    expect(oportunidadesNuevas()).toHaveLength(19);
    expect(falsa.tablas.contactos.find((c) => c.id === 'existing-cindy')!.etiquetas).toEqual(['b2b-agent']);
  });

  it('dedup por teléfono: el contacto existente se reporta como duplicado, el resto se crea', async () => {
    crm([
      { id: 'existing-tricia', email: null, telefono: '+16474044155', nombre: 'Tricia', apellidos: 'Madill', empresa: 'Pure Magic Vacations', etiquetas: [], campos: {} },
    ]);
    const { POST } = await import('./route');
    const res = await POST(req('prospects.csv', false));
    const body = await res.json();
    expect(body.report.created).toBe(19);
    expect(body.report.duplicates).toHaveLength(1);
    expect(body.report.duplicates[0].existingId).toBe('existing-tricia');
    expect(body.report.duplicates[0].matchedBy).toBe('phone');
    expect(notas()).toHaveLength(19);
    expect(oportunidadesNuevas()).toHaveLength(19);
  });

  it('dedup por huella nombre+empresa: el contacto existente se reporta como duplicado, el resto se crea', async () => {
    crm([{ id: 'existing-julio', email: null, telefono: null, nombre: 'Julio', apellidos: 'Calas', empresa: 'Anima Adventures / Nexion CA', etiquetas: [], campos: {} }]);
    const { POST } = await import('./route');
    const res = await POST(req('prospects.csv', false));
    const body = await res.json();
    expect(body.report.created).toBe(19);
    expect(body.report.duplicates).toHaveLength(1);
    expect(body.report.duplicates[0].existingId).toBe('existing-julio');
    expect(body.report.duplicates[0].matchedBy).toBe('fingerprint');
    expect(oportunidadesNuevas()).toHaveLength(19);
  });

  it('dedup por teléfono NO toma a una persona distinta que comparte la línea', async () => {
    crm([{ id: 'otra-persona', email: null, telefono: '+16474044155', nombre: 'Otra', apellidos: 'Persona', empresa: 'Otra Agencia', etiquetas: [], campos: {} }]);
    const { POST } = await import('./route');
    const res = await POST(req('prospects.csv', false));
    const body = await res.json();
    expect(body.report.duplicates).toHaveLength(0);
    expect(body.report.created).toBe(20);
  });

  it('sin startSequence no pone la etiqueta que inscribe en los correos', async () => {
    const { POST } = await import('./route');
    const body = await (await POST(req('prospects.csv', false))).json();
    expect(creados().flatMap((c) => c.etiquetas)).not.toContain('secuencia-prospeccion');
    expect(body.report.sequenceTagged).toBe(0);
  });

  it('con startSequence la pone solo en las filas con correo', async () => {
    const { POST } = await import('./route');
    const body = await (await POST(req('prospects.csv', false, true))).json();
    const conEtiqueta = creados().filter((c) => c.etiquetas.includes('secuencia-prospeccion'));
    // El fixture trae 20 filas y solo 2 con correo.
    expect(conEtiqueta).toHaveLength(2);
    expect(conEtiqueta.every((c) => c.email)).toBe(true);
    expect(body.report.sequenceTagged).toBe(2);
  });
});
