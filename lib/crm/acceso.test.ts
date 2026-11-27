import { describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { accesoDelEquipo } from './acceso';

type Fila = { id: string; auth_user_id: string | null; activo: boolean };

/** Base falsa: guarda el filtro .or() que se pidió y devuelve las filas dadas. */
function dbCon(filas: Fila[] | null, error: { message: string } | null = null) {
  const pedidos: string[] = [];
  const update = vi.fn(() => ({ eq: () => ({ is: async () => ({ error: null }) }) }));
  const db = {
    from: () => ({
      select: () => ({
        or: (f: string) => {
          pedidos.push(f);
          return { limit: async () => ({ data: filas, error }) };
        },
      }),
      update,
    }),
  } as unknown as SupabaseClient;
  return { db, pedidos, update };
}

const user = { id: 'u-1', email: 'Ana@CanoNegroLodge.com' };

describe('accesoDelEquipo', () => {
  it('deja pasar a una persona activa del equipo enlazada a su usuario', async () => {
    const { db, update } = dbCon([{ id: 'e-1', auth_user_id: 'u-1', activo: true }]);
    expect(await accesoDelEquipo(db, user)).toEqual({ permitido: true, equipoId: 'e-1' });
    expect(update).not.toHaveBeenCalled();
  });

  it('busca por usuario o por correo en minúsculas y entre comillas', async () => {
    const { db, pedidos } = dbCon([]);
    await accesoDelEquipo(db, user);
    expect(pedidos[0]).toBe('auth_user_id.eq.u-1,email.eq."ana@canonegrolodge.com"');
  });

  it('enlaza el usuario la primera vez que entra alguien del equipo por correo', async () => {
    const { db, update } = dbCon([{ id: 'e-2', auth_user_id: null, activo: true }]);
    expect((await accesoDelEquipo(db, user)).permitido).toBe(true);
    expect(update).toHaveBeenCalledWith({ auth_user_id: 'u-1' });
  });

  it('no deja pasar una cuenta que no es del equipo (registro abierto de Supabase)', async () => {
    const { db } = dbCon([]);
    expect(await accesoDelEquipo(db, { id: 'x', email: 'extrano@gmail.com' })).toEqual({ permitido: false });
  });

  it('no deja pasar a alguien desactivado', async () => {
    const { db } = dbCon([{ id: 'e-3', auth_user_id: 'u-1', activo: false }]);
    expect((await accesoDelEquipo(db, user)).permitido).toBe(false);
  });

  it('si no se puede leer el equipo, no deja pasar', async () => {
    const { db } = dbCon(null, { message: 'caída' });
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect((await accesoDelEquipo(db, user)).permitido).toBe(false);
  });
});
