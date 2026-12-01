import { requireApi, cuerpoJson, errorJson } from '@/lib/crm/panel';
import { ErrorCrm, normalizarTelefono } from '@/lib/crm/contactos';
import { guardarAjuste, type AjustesBotConfig } from '@/lib/ajustes';

export const dynamic = 'force-dynamic';

const BOOLEANOS = ['crear_tarea', 'registrar_consultas', 'avisos_por_correo'] as const;

// Ajustes del asistente (ajuste bot_config): espera de la ráfaga, horas de pausa al pasar
// al equipo, tarea, registro de consultas y aviso por correo.
export async function PATCH(req: Request) {
  const s = await requireApi();
  if ('error' in s) return s.error;
  try {
    const b = await cuerpoJson<Record<string, unknown>>(req);
    const cambios: Partial<AjustesBotConfig> = {};
    if (b.espera_segundos !== undefined) {
      const n = Number(b.espera_segundos);
      if (!Number.isInteger(n) || n < 0 || n > 120) throw new ErrorCrm('datos', 'La espera tiene que ser entre 0 y 120 segundos.');
      cambios.espera_segundos = n;
    }
    if (b.pausa_horas_traspaso !== undefined) {
      const n = Number(b.pausa_horas_traspaso);
      if (!Number.isInteger(n) || n < 1 || n > 168) throw new ErrorCrm('datos', 'La pausa tiene que ser entre 1 y 168 horas.');
      cambios.pausa_horas_traspaso = n;
    }
    if (b.silencio_tras_equipo_horas !== undefined) {
      const n = Number(b.silencio_tras_equipo_horas);
      if (!Number.isInteger(n) || n < 0 || n > 168) throw new ErrorCrm('datos', 'Las horas tienen que ser entre 0 y 168 (0 = apagado).');
      cambios.silencio_tras_equipo_horas = n;
    }
    if (b.telefonos_prueba !== undefined) {
      if (!Array.isArray(b.telefonos_prueba) || b.telefonos_prueba.length > 20) throw new ErrorCrm('datos', 'Lista de teléfonos de prueba inválida.');
      const numeros = b.telefonos_prueba.map((t) => normalizarTelefono(String(t ?? '')));
      if (numeros.some((n) => !n)) throw new ErrorCrm('datos', 'Hay un teléfono de prueba que no es válido.');
      cambios.telefonos_prueba = [...new Set(numeros as string[])];
    }
    for (const k of BOOLEANOS) {
      if (b[k] === undefined) continue;
      if (typeof b[k] !== 'boolean') throw new ErrorCrm('datos', 'Valor inválido.');
      cambios[k] = b[k] as boolean;
    }
    if (Object.keys(cambios).length === 0) throw new ErrorCrm('datos', 'No hay nada para cambiar.');
    const config = await guardarAjuste(s.db, 'bot_config', cambios, s.autor);
    return Response.json({ ok: true, config });
  } catch (e) {
    return errorJson(e);
  }
}
