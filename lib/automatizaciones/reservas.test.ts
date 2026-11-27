import { beforeEach, describe, expect, it, vi } from 'vitest';
import { dbFalsa, type OpFalsa } from './prueba-db';

const m = vi.hoisted(() => ({
  dispararAutomatizacion: vi.fn(async () => ({ estado: 'omitida', detalle: 'Está apagada' })),
  agregarEtiquetas: vi.fn(async () => []),
  quitarEtiquetas: vi.fn<(...a: unknown[]) => Promise<string[]>>(async () => []),
  registrarLead: vi.fn(async () => ({ contacto: { id: 'nuevo' }, nuevo: true })),
}));

vi.mock('./motor', () => ({ dispararAutomatizacion: m.dispararAutomatizacion }));
vi.mock('@/lib/crm/contactos', () => ({ agregarEtiquetas: m.agregarEtiquetas, quitarEtiquetas: m.quitarEtiquetas, registrarLead: m.registrarLead }));

import { procesarCicloReservas } from './reservas';

const HOY = '2026-11-11';
const RESERVAS = [
  // Check-in mañana, todavía con la etiqueta inicial.
  { id: 'u1', id_reserva_principal: 'R1', estado: 'Book', nombre: 'Ana', apellido: 'Mora', email: 'ana@x.com', telefono: null, check_in: '2026-11-12T15:00:00-06:00', check_out: '2026-11-14T11:00:00-06:00', etiqueta_actual: '🏨 reserva activa', contacto_id: 'c1' },
  // Ya tiene la etiqueta de hoy: no se repite.
  { id: 'u2', id_reserva_principal: 'R2', estado: 'Commit', nombre: 'Luis', apellido: null, email: null, telefono: null, check_in: '2026-11-12T15:00:00-06:00', check_out: '2026-11-13T11:00:00-06:00', etiqueta_actual: '🔔 check-in: mañana', contacto_id: 'c2' },
  // Faltan 5 días: nada.
  { id: 'u3', id_reserva_principal: 'R3', estado: 'Commit', nombre: 'Eva', apellido: null, email: null, telefono: null, check_in: '2026-11-16T15:00:00-06:00', check_out: '2026-11-18T11:00:00-06:00', etiqueta_actual: '🏨 reserva activa', contacto_id: 'c3' },
  // Salió ayer y no estaba enlazada.
  { id: 'u4', id_reserva_principal: 'R4', estado: 'Modify', nombre: 'Sol', apellido: 'Ríos', email: 'sol@x.com', telefono: null, check_in: '2026-11-08T15:00:00-06:00', check_out: '2026-11-10T11:00:00-06:00', etiqueta_actual: '✅ check-in: hoy', contacto_id: null },
];

let consulta: OpFalsa | null;
const responder = (op: OpFalsa) => {
  if (op.tabla === 'reservas_orbe' && op.op === 'select') {
    consulta = op;
    return { data: RESERVAS };
  }
  return undefined;
};

beforeEach(() => {
  vi.clearAllMocks();
  consulta = null;
});

describe('procesarCicloReservas', () => {
  it('solo mira reservas vivas que no salieron hace más de 2 días', async () => {
    const { db } = dbFalsa(responder);
    await procesarCicloReservas(db as never, HOY);
    expect(consulta?.filtros).toContainEqual(['in', 'estado', ['Book', 'Commit', 'Modify']]);
    expect(consulta?.filtros).toContainEqual(['gte', 'check_out', '2026-11-09T00:00:00-06:00']);
  });

  it('actualiza la etapa, las etiquetas del huésped y dispara la automatización de la etapa', async () => {
    const { db, ops } = dbFalsa(responder);
    const r = await procesarCicloReservas(db as never, HOY);
    expect(r).toMatchObject({ revisadas: 4, cambiadas: 2, enviadas: 0, errores: 0 });

    const updates = ops.filter((o) => o.tabla === 'reservas_orbe' && o.op === 'update');
    expect(updates[0].payload).toMatchObject({ etiqueta_actual: '🔔 check-in: mañana' });
    expect(updates[1].payload).toMatchObject({ etiqueta_actual: '⭐ check-out: realizado', contacto_id: 'nuevo' });
    expect(ops.filter((o) => o.tabla === 'logs_etiquetas_proactivas')).toHaveLength(2);

    expect(m.agregarEtiquetas).toHaveBeenCalledWith(db, 'c1', ['🔔 check-in: mañana']);
    expect(m.quitarEtiquetas.mock.calls[0][2]).not.toContain('🔔 check-in: mañana');
    expect(m.registrarLead).toHaveBeenCalledWith(db, expect.objectContaining({ email: 'sol@x.com', tipo: 'huesped', origen: 'orbe' }));

    expect(m.dispararAutomatizacion).toHaveBeenCalledWith(db, 'checkin_manana', expect.objectContaining({ contactoId: 'c1', reservaId: 'u1', claveUnica: 'checkin_manana:R1:2026-11-12' }));
    expect(m.dispararAutomatizacion).toHaveBeenCalledWith(db, 'checkout', expect.objectContaining({ contactoId: 'nuevo', reservaId: 'u4', claveUnica: 'checkout:R4:2026-11-08' }));
    expect(m.dispararAutomatizacion).toHaveBeenCalledTimes(2);
  });

  it('cuenta los envíos y errores de la automatización', async () => {
    m.dispararAutomatizacion.mockResolvedValueOnce({ estado: 'ok', detalle: 'Correo enviado' }).mockResolvedValueOnce({ estado: 'error', detalle: 'x' });
    const { db } = dbFalsa(responder);
    const r = await procesarCicloReservas(db as never, HOY);
    expect(r).toMatchObject({ enviadas: 1, errores: 1, disparadas: 2 });
  });
});
