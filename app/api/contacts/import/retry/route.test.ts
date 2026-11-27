import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { RawProspect } from '@/lib/prospect-types';
import { crearDbFalsa, semillaCrm, type DbFalsa, type Fila } from '@/lib/prospect-db-falsa.test-helper';

let falsa: DbFalsa;
vi.mock('@/lib/crm/panel', () => ({
  requireApi: vi.fn(async () => ({ user: { email: 'x@y.com' }, autor: 'x@y.com', db: falsa.db })),
}));

vi.mock('@/lib/error-log', () => ({ logWorkflowError: vi.fn(async () => {}) }));

function raw(over: Partial<RawProspect>): RawProspect {
  return {
    firstName: 'Ana', lastName: 'Pérez', company: 'Viajes X', email: '', phone: '', website: '',
    city: '', state: '', country: '', source: '', tagsRaw: '', pipeline: '', stage: '',
    leadScore: '', priority: 'A', leadType: 'Advisor', pitchAngle: '', contactMethod: '',
    bestContactUrl: '', instagram: '', facebook: '', linkedin: '', marketReach: '',
    activityLevel: '', contentFit: '', notes: '', firstAction: '', natureFit: '',
    evidence: '', confidence: '', leadId: '', rowNumber: 1, ...over,
  };
}
function req(body: unknown): Request {
  return new Request('http://t/api/contacts/import/retry', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

const ANA: Fila = { id: 'existing-ana', email: 'ana@x.com', telefono: null, nombre: 'Ana', apellidos: 'Pérez', empresa: 'Viajes X', etiquetas: ['b2b-agent'], campos: {} };

function crm(contactos: Fila[] = []) {
  const semilla = semillaCrm();
  semilla.contactos = contactos;
  falsa = crearDbFalsa(semilla);
}

// Cada prueba arranca con un CRM limpio: nada de una prueba se filtra a la siguiente.
beforeEach(() => crm());

describe('POST /api/contacts/import/retry', () => {
  it('rechaza body sin filas', async () => {
    const { POST } = await import('./route');
    const res = await POST(req({ batchTag: 'Import-x', rows: [] }));
    expect(res.status).toBe(400);
  });

  it('importa las filas enviadas y devuelve el reporte', async () => {
    const { POST } = await import('./route');
    const res = await POST(req({ batchTag: 'Import-x', rows: [raw({ email: 'ana@x.com' })] }));
    const body = await res.json();
    expect(body.ok).toBe(true);
    expect(body.report.created).toBe(1);
    expect(falsa.tablas.contactos).toHaveLength(1);
    expect(falsa.tablas.contactos[0].etiquetas).toContain('import-x');
    expect(body.batchTag).toBe('Import-x');
  });

  it('rechaza body null', async () => {
    const { POST } = await import('./route');
    const res = await POST(req(null));
    expect(res.status).toBe(400);
  });

  it('rechaza rows que no es un array', async () => {
    const { POST } = await import('./route');
    const res = await POST(req({ batchTag: 'x', rows: 'nope' }));
    expect(res.status).toBe(400);
  });

  it('rechaza más de 500 filas', async () => {
    const { POST } = await import('./route');
    const rows = Array.from({ length: 501 }, () => raw({ email: 'a@b.com' }));
    const res = await POST(req({ batchTag: 'x', rows }));
    expect(res.status).toBe(400);
  });

  it('rechaza una fila malformada', async () => {
    const { POST } = await import('./route');
    const res = await POST(req({ batchTag: 'x', rows: [{ firstName: 'X' }] } as never));
    expect(res.status).toBe(400);
  });

  it('mode "forceUpdate" completa el contacto duplicado, lo marca y no lo reporta', async () => {
    crm([ANA]);
    const { POST } = await import('./route');
    const res = await POST(req({ batchTag: 'x', rows: [raw({ email: 'ana@x.com', phone: '647-404-4155' })], mode: 'forceUpdate' }));
    const body = await res.json();
    expect(body.report.updated).toBe(1);
    expect(body.report.duplicates).toHaveLength(0);
    expect(falsa.tablas.contactos[0].telefono).toBe('+16474044155');
    expect(falsa.tablas.contactos[0].etiquetas).toContain('duplicado-revisar');
  });

  it('sin mode NO toca el contacto duplicado y lo reporta (default seguro)', async () => {
    crm([ANA]);
    const { POST } = await import('./route');
    const res = await POST(req({ batchTag: 'x', rows: [raw({ email: 'ana@x.com' })] }));
    const body = await res.json();
    expect(body.report.updated).toBe(0);
    expect(body.report.duplicates).toHaveLength(1);
    expect(falsa.tablas.contactos[0].etiquetas).toEqual(['b2b-agent']);
  });

  it('mode "normal" tampoco toca el contacto duplicado y lo reporta', async () => {
    crm([ANA]);
    const { POST } = await import('./route');
    const res = await POST(req({ batchTag: 'x', rows: [raw({ email: 'ana@x.com' })], mode: 'normal' }));
    const body = await res.json();
    expect(body.report.updated).toBe(0);
    expect(body.report.duplicates).toHaveLength(1);
  });

  it('un correo corregido en la bandeja entra como contacto nuevo', async () => {
    crm([ANA]);
    const { POST } = await import('./route');
    const res = await POST(req({ batchTag: 'x', rows: [raw({ email: 'ana.nueva@x.com' })], mode: 'normal' }));
    const body = await res.json();
    expect(body.report.created).toBe(1);
    expect(falsa.tablas.contactos).toHaveLength(2);
  });
});
