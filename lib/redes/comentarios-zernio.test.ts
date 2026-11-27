import { describe, expect, it } from 'vitest';
import { ErrorZernio } from '@/lib/zernio/cliente';
import { ACCIONES_VACIAS, automatizacionesDeseadas, planSincronizacion, type CuentaRegla, type ReglaEntrada, type ZernioIdRegla } from './comentarios-reglas';
import { ejecutarPlan, publicacionesRecientes, responderComentarioZernio, type Llamar } from './comentarios-zernio';

// Todo con un `llamar` falso: nada sale a Zernio.

const IG: CuentaRegla = { platform: 'instagram', accountId: 'ig1', profileId: 'perfil', usuario: 'lodge' };
const FB: CuentaRegla = { platform: 'facebook', accountId: 'fb1', profileId: 'perfil', usuario: 'lodge' };

const regla: ReglaEntrada = {
  nombre: 'Precios',
  palabras_clave: ['precio'],
  coincidencia: 'contiene',
  plataformas: ['instagram', 'facebook'],
  alcance: 'todas',
  publicaciones: [],
  respuestas_publicas: ['Te escribimos por DM'],
  mensaje_privado: 'Hola {{first_name}}, estos son los precios.',
  variantes_dm: [],
  boton: null,
  acciones: { ...ACCIONES_VACIAS },
  activa: true,
};

function falso(respuestas: Record<string, (init?: RequestInit) => unknown>) {
  const llamadas: { ruta: string; metodo: string; cuerpo: unknown; headers?: HeadersInit }[] = [];
  const llamar: Llamar = async <T,>(ruta: string, init?: RequestInit) => {
    const metodo = init?.method ?? 'GET';
    llamadas.push({ ruta, metodo, cuerpo: init?.body ? JSON.parse(String(init.body)) : null, headers: init?.headers });
    const f = respuestas[`${metodo} ${ruta}`] ?? respuestas[metodo];
    if (!f) throw new Error(`sin respuesta para ${metodo} ${ruta}`);
    return (await f(init)) as T;
  };
  return { llamar, llamadas };
}

describe('ejecutarPlan', () => {
  it('crea una automatización por cuenta y guarda los ids con su huella', async () => {
    let n = 0;
    const { llamar, llamadas } = falso({ POST: () => ({ success: true, automation: { id: `auto${++n}` } }) });
    const deseadas = automatizacionesDeseadas(regla, [IG, FB]);
    const r = await ejecutarPlan(planSincronizacion(deseadas, []), [], llamar);
    expect(r.errores).toEqual([]);
    expect(llamadas.map((l) => `${l.metodo} ${l.ruta}`)).toEqual(['POST /comment-automations', 'POST /comment-automations']);
    expect(llamadas[0].cuerpo).toMatchObject({ accountId: 'ig1', profileId: 'perfil', dmMessage: regla.mensaje_privado, keywords: ['precio'], matchMode: 'contains' });
    expect(r.zernioIds).toEqual([
      { clave: 'ig1:*', accountId: 'ig1', platform: 'instagram', automationId: 'auto1', firma: deseadas[0].firma, activa: true },
      { clave: 'fb1:*', accountId: 'fb1', platform: 'facebook', automationId: 'auto2', firma: deseadas[1].firma, activa: true },
    ]);
  });

  it('actualiza con PATCH sin cuenta ni perfil, borra lo que sobra y recrea lo que ya no existe en Zernio', async () => {
    const deseadas = automatizacionesDeseadas(regla, [IG, FB]);
    const existentes: ZernioIdRegla[] = [
      { clave: 'ig1:*', accountId: 'ig1', platform: 'instagram', automationId: 'a-ig', firma: 'vieja', activa: true },
      { clave: 'fb1:*', accountId: 'fb1', platform: 'facebook', automationId: 'a-fb', firma: 'vieja', activa: false },
      { clave: 'ig1:999', accountId: 'ig1', platform: 'instagram', automationId: 'a-sobra', firma: 'x', activa: true },
    ];
    const { llamar, llamadas } = falso({
      'DELETE /comment-automations/a-sobra': () => ({ success: true }),
      'PATCH /comment-automations/a-ig': () => ({ success: true }),
      'PATCH /comment-automations/a-fb': () => {
        throw new ErrorZernio('Zernio 404: not found', 404, null);
      },
      POST: () => ({ automation: { id: 'a-fb-nueva' } }),
    });
    const r = await ejecutarPlan(planSincronizacion(deseadas, existentes), existentes, llamar);
    expect(r.errores).toEqual([]);
    expect(llamadas.map((l) => `${l.metodo} ${l.ruta}`)).toEqual([
      'DELETE /comment-automations/a-sobra',
      'PATCH /comment-automations/a-ig',
      'PATCH /comment-automations/a-fb',
      'POST /comment-automations',
    ]);
    expect(llamadas[1].cuerpo).not.toHaveProperty('accountId');
    expect(llamadas[1].cuerpo).toMatchObject({ isActive: true, dmMessage: regla.mensaje_privado });
    expect(r.zernioIds.map((z) => [z.clave, z.automationId, z.activa])).toEqual([
      ['ig1:*', 'a-ig', true],
      ['fb1:*', 'a-fb-nueva', true],
    ]);
  });

  it('un 409 (otra automatización en la publicación) queda como error claro y no corta lo demás', async () => {
    const especifica: ReglaEntrada = {
      ...regla,
      plataformas: ['instagram'],
      alcance: 'especificas',
      publicaciones: [
        { platform: 'instagram', accountId: 'ig1', platformPostId: '111' },
        { platform: 'instagram', accountId: 'ig1', platformPostId: '222' },
      ],
    };
    const { llamar } = falso({
      POST: (init) => {
        const b = JSON.parse(String(init?.body));
        if (b.platformPostId === '111') throw new ErrorZernio('Zernio 409: conflict', 409, null);
        return { automation: { id: 'ok-222' } };
      },
    });
    const r = await ejecutarPlan(planSincronizacion(automatizacionesDeseadas(especifica, [IG]), []), [], llamar);
    expect(r.errores).toEqual(['Ya hay otra automatización activa en esa publicación (Zernio permite una por publicación).']);
    expect(r.zernioIds.map((z) => z.clave)).toEqual(['ig1:222']);
  });
});

describe('lecturas y respuesta (con llamar falso)', () => {
  it('publicaciones recientes: mapea id de la red, miniatura y comentarios; descarta anuncios', async () => {
    const { llamar, llamadas } = falso({
      GET: () => ({
        data: [
          { id: '18116880929109372', platform: 'instagram', accountId: 'ig1', content: 'You know Costa Rica…', picture: 'https://img', permalink: 'https://www.instagram.com/p/DfGz1fADTWP/', createdTime: '2026-10-30T05:16:18.000Z', commentCount: 2 },
          { id: 'ad:instagram', platform: 'instagram', accountId: 'ig1', isAd: true },
        ],
        pagination: { hasMore: true, nextCursor: 'c2' },
      }),
    });
    const r = await publicacionesRecientes({ plataforma: 'instagram' }, llamar);
    expect(llamadas[0].ruta).toContain('platform=instagram');
    expect(r.siguiente).toBe('c2');
    expect(r.publicaciones).toEqual([
      { platform: 'instagram', accountId: 'ig1', platformPostId: '18116880929109372', postId: null, permalink: 'https://www.instagram.com/p/DfGz1fADTWP/', preview: 'You know Costa Rica…', imagen: 'https://img', fecha: '2026-10-30T05:16:18.000Z', comentarios: 2 },
    ]);
  });

  it('responder un comentario manda la clave de idempotencia y el comentario al que responde', async () => {
    const { llamar, llamadas } = falso({ 'POST /inbox/comments/post1': () => ({ success: true, data: { commentId: 'resp1' } }) });
    const id = await responderComentarioZernio({ postId: 'post1', accountId: 'ig1', commentId: 'c1', mensaje: '¡Gracias!', claveIdempotencia: 'k1' }, llamar);
    expect(id).toBe('resp1');
    expect(llamadas[0].cuerpo).toEqual({ accountId: 'ig1', message: '¡Gracias!', commentId: 'c1' });
    expect(llamadas[0].headers).toEqual({ 'Idempotency-Key': 'k1' });
  });
});
