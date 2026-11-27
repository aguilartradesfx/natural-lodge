import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { correrRevisionDiaria, logWorkflowError } = vi.hoisted(() => ({
  correrRevisionDiaria: vi.fn(),
  logWorkflowError: vi.fn(async () => {}),
}));

vi.mock('@/lib/automatizaciones/diario', () => ({ correrRevisionDiaria }));
vi.mock('@/lib/error-log', () => ({ logWorkflowError }));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({}) }));

import { GET } from './route';

const RESULTADO = {
  hoy: '2026-11-11',
  reservas: { revisadas: 30, cambiadas: 2, disparadas: 0, enviadas: 0, errores: 0 },
  secuencia: { activa: false, inscritos: 0, enviados: 0, respuestas: 0, detenidas: 0, completadas: 0, errores: 0, bloqueos: [] },
  resenas: 0,
  sinRespuesta: 0,
  errores: [],
};

function req(auth?: string): Request {
  return new Request('http://t/api/cron/etiquetas', { headers: auth ? { authorization: auth } : {} });
}

beforeEach(() => {
  vi.clearAllMocks();
  correrRevisionDiaria.mockResolvedValue(RESULTADO);
  delete process.env.CRON_SECRET;
});
afterEach(() => {
  delete process.env.CRON_SECRET;
});

describe('GET /api/cron/etiquetas (revisión diaria)', () => {
  it('corre la revisión y devuelve el resumen (con los nombres viejos para los logs)', async () => {
    const res = await GET(req());
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body).toMatchObject({ ok: true, hoy: '2026-11-11', procesadas: 30, actualizadas: 2, resenas: 0, errores: [] });
    expect(correrRevisionDiaria).toHaveBeenCalledTimes(1);
  });

  it('ya no usa GHL', async () => {
    const fuente = await import('node:fs').then((fs) => fs.readFileSync(new URL('./route.ts', import.meta.url), 'utf8'));
    expect(fuente).not.toMatch(/lib\/ghl|fireInboundWebhook/);
  });

  it('rechaza sin el Bearer correcto cuando hay CRON_SECRET', async () => {
    process.env.CRON_SECRET = 's3cr3t';
    const res = await GET(req('Bearer otro'));
    expect(res.status).toBe(401);
    expect(correrRevisionDiaria).not.toHaveBeenCalled();
  });

  it('acepta con el Bearer correcto', async () => {
    process.env.CRON_SECRET = 's3cr3t';
    expect((await GET(req('Bearer s3cr3t'))).status).toBe(200);
  });

  it('registra las partes que fallaron sin tumbar la respuesta', async () => {
    correrRevisionDiaria.mockResolvedValue({ ...RESULTADO, errores: ['Pedir reseña: boom'] });
    const res = await GET(req());
    expect(res.status).toBe(200);
    expect(logWorkflowError).toHaveBeenCalledTimes(1);
  });

  it('500 si la revisión explota', async () => {
    correrRevisionDiaria.mockRejectedValue(new Error('boom'));
    const res = await GET(req());
    expect(res.status).toBe(500);
    expect(logWorkflowError).toHaveBeenCalledTimes(1);
  });
});
