import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { dbFalsa, type OpFalsa, type RespuestaFalsa } from '@/lib/automatizaciones/prueba-db';

const m = vi.hoisted(() => ({
  db: null as unknown,
  despues: [] as (() => Promise<void>)[],
  registrarLead: vi.fn(),
  registrarActividad: vi.fn<(...a: unknown[]) => Promise<{ id: string }>>(async () => ({ id: 'act1' })),
  agregarEtiquetas: vi.fn(async () => []),
  quitarEtiquetas: vi.fn(async () => []),
  dispararAutomatizacion: vi.fn(async () => ({ estado: 'omitida', detalle: 'Está apagada' })),
  logWorkflowError: vi.fn(async () => {}),
}));

vi.mock('next/server', () => ({ after: (fn: () => Promise<void>) => m.despues.push(fn) }));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => m.db }));
vi.mock('@/lib/crm/contactos', () => ({
  registrarLead: m.registrarLead,
  registrarActividad: m.registrarActividad,
  agregarEtiquetas: m.agregarEtiquetas,
  quitarEtiquetas: m.quitarEtiquetas,
}));
vi.mock('@/lib/automatizaciones/motor', () => ({ dispararAutomatizacion: m.dispararAutomatizacion }));
vi.mock('@/lib/error-log', () => ({ logWorkflowError: m.logWorkflowError }));

import { POST } from './route';

function payload(estado: string, eventId = 'EV1') {
  return {
    eventId,
    timeStamp: '2026-11-11T15:00:00Z',
    data: {
      hotelReservations: [
        {
          uniqueId: [{ id: 'R1' }, { id: 'S1' }],
          resStatus: estado,
          roomStays: {
            roomStay: [
              {
                timeSpan: { start: '2026-12-01', end: '2026-12-03' },
                guestCounts: { guestCount: [{ ageQualifyingCode: '10', count: 2 }] },
                roomTypes: { roomType: [{ roomTypeCode: 'DBL', numberOfUnits: 1 }] },
                total: { amountAfterTax: 300, currencyCode: 'USD' },
              },
            ],
          },
          resGuests: {
            resGuest: [
              { profiles: { profileInfo: [{ profile: { customer: { personName: { givenName: 'Ana', surname: 'Mora' }, telephone: [{ phoneNumber: '88887777' }], email: [{ emailAddress: 'ana@x.com' }] } } }] } },
            ],
          },
        },
      ],
    },
  };
}

let previa: Record<string, unknown> | null;
let duplicado: boolean;
function responder(op: OpFalsa): RespuestaFalsa | undefined {
  if (op.tabla === 'logs_webhook_orbe' && op.op === 'select') return { data: duplicado ? { id: 1 } : null };
  if (op.tabla === 'reservas_orbe' && op.op === 'select') return { data: previa };
  if (op.tabla === 'reservas_orbe' && op.op === 'upsert') return { data: { id: 'u1', estado: (op.payload as { estado: string }).estado, contacto_id: previa?.contacto_id ?? null } };
  return undefined;
}

const req = (cuerpo: unknown, headers: Record<string, string> = {}) =>
  new Request('http://t/api/webhooks/orbe', { method: 'POST', body: JSON.stringify(cuerpo), headers: { 'content-type': 'application/json', ...headers } });

async function correrDespues() {
  for (const fn of m.despues.splice(0)) await fn();
}

let ops: OpFalsa[];
beforeEach(() => {
  vi.clearAllMocks();
  m.despues = [];
  previa = null;
  duplicado = false;
  const f = dbFalsa(responder);
  m.db = f.db;
  ops = f.ops;
  m.registrarLead.mockResolvedValue({ contacto: { id: 'c1' }, nuevo: true });
  delete process.env.ORBE_WEBHOOK_SECRET;
});
afterEach(() => {
  delete process.env.ORBE_WEBHOOK_SECRET;
});

describe('POST /api/webhooks/orbe', () => {
  it('reserva nueva: huésped en el CRM, enlazado, etiquetado, en su historial y dispara "Reserva confirmada"', async () => {
    const res = await POST(req(payload('Book')));
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body).toMatchObject({ ok: true, id_reserva: 'R1', estado: 'Book', accion: 'crear', contactoId: 'c1' });

    expect(m.registrarLead).toHaveBeenCalledWith(m.db, expect.objectContaining({ nombre: 'Ana', apellidos: 'Mora', email: 'ana@x.com', telefono: '88887777', tipo: 'huesped', origen: 'orbe' }));
    expect(ops.find((o) => o.tabla === 'reservas_orbe' && o.op === 'update')?.payload).toEqual({ contacto_id: 'c1' });
    expect(m.agregarEtiquetas).toHaveBeenCalledWith(m.db, 'c1', ['Confirmada ✅']);
    expect(m.registrarActividad.mock.calls[0][1]).toMatchObject({ contacto_id: 'c1', tipo: 'reserva', autor: 'orbe', externo_id: 'orbe:EV1', datos: { evento: 'crear', id_reserva: 'R1' } });

    // Las automatizaciones corren después de responder.
    expect(m.dispararAutomatizacion).not.toHaveBeenCalled();
    await correrDespues();
    expect(m.dispararAutomatizacion).toHaveBeenCalledWith(m.db, 'reservas_orbe', expect.objectContaining({ contactoId: 'c1', reservaId: 'u1' }));
    expect(m.dispararAutomatizacion).toHaveBeenCalledWith(m.db, 'reserva_confirmada', expect.objectContaining({ contactoId: 'c1', reservaId: 'u1', claveUnica: 'reserva_confirmada:R1' }));
  });

  it('cancelación de una reserva viva: quita las etiquetas del ciclo, marca cancelado y dispara "Reserva cancelada"', async () => {
    previa = { id: 'u1', estado: 'Commit', contacto_id: 'c1' };
    const body = await (await POST(req(payload('Cancel', 'EV2')))).json();
    expect(body.accion).toBe('cancelar');
    expect(m.quitarEtiquetas).toHaveBeenCalledWith(m.db, 'c1', expect.arrayContaining(['🔔 check-in: mañana']));
    expect(m.agregarEtiquetas).toHaveBeenCalledWith(m.db, 'c1', ['Cancelado ❌']);
    await correrDespues();
    expect(m.dispararAutomatizacion).toHaveBeenCalledWith(m.db, 'reserva_cancelada', expect.objectContaining({ claveUnica: 'reserva_cancelada:R1' }));
    expect(m.dispararAutomatizacion).not.toHaveBeenCalledWith(m.db, 'reserva_confirmada', expect.anything());
  });

  it('un cambio de una reserva viva no vuelve a mandar la bienvenida', async () => {
    previa = { id: 'u1', estado: 'Book', contacto_id: 'c1' };
    const body = await (await POST(req(payload('Modify', 'EV3')))).json();
    expect(body.accion).toBe('actualizar');
    await correrDespues();
    expect(m.dispararAutomatizacion).toHaveBeenCalledTimes(1);
    expect(m.dispararAutomatizacion).toHaveBeenCalledWith(m.db, 'reservas_orbe', expect.anything());
  });

  it('evento repetido: no hace nada', async () => {
    duplicado = true;
    const body = await (await POST(req(payload('Book')))).json();
    expect(body).toEqual({ ok: true, duplicado: true, id_evento: 'EV1' });
    expect(m.registrarLead).not.toHaveBeenCalled();
  });

  it('ya no usa GHL', async () => {
    const fuente = await import('node:fs').then((fs) => fs.readFileSync(new URL('./route.ts', import.meta.url), 'utf8'));
    expect(fuente).not.toMatch(/lib\/ghl|upsertContact|createAppointment|fireInboundWebhook/);
  });

  it('secreto: 401 sin él', async () => {
    process.env.ORBE_WEBHOOK_SECRET = 'abc';
    expect((await POST(req(payload('Book')))).status).toBe(401);
    expect((await POST(req(payload('Book'), { 'x-orbe-secret': 'abc' }))).status).toBe(200);
  });

  it('payload sin id de reserva: 422', async () => {
    expect((await POST(req({ data: {} }))).status).toBe(422);
  });

  it('un error de la base devuelve 500 y queda registrado', async () => {
    const f = dbFalsa((op) => (op.tabla === 'reservas_orbe' && op.op === 'upsert' ? { error: { message: 'boom' } } : responder(op)));
    m.db = f.db;
    const res = await POST(req(payload('Book')));
    expect(res.status).toBe(500);
    expect(m.logWorkflowError).toHaveBeenCalled();
  });
});
