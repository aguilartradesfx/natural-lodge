import type { Metadata } from 'next';
import { requirePanel } from '@/lib/crm/panel';
import { leerAjuste } from '@/lib/ajustes';
import { correoConectado } from '@/lib/correo';
import { conTiempo, estadoPlantillaAviso } from '@/lib/bot/plantilla-aviso';
import Avisos, { type AvisoReciente, type PersonaAvisos } from '@/components/avisos/Avisos';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Avisos · Natural Lodge' };

/** "El asistente pasó la conversación al equipo (agencia u operador): …" → "agencia u operador". */
function motivoDe(contenido: string | null): string | null {
  return /\(([^)]+)\)/.exec(contenido ?? '')?.[1] ?? null;
}

// Sistema → Avisos: a qué teléfonos llega el WhatsApp cuando el asistente pasa una
// conversación al equipo, y si además sale un correo.
export default async function PaginaAvisos() {
  const { db } = await requirePanel();

  const [equipo, avisos, config, plantilla, correo, recientes] = await Promise.all([
    db.from('equipo').select('id, nombre, telefono, email, color, recibe_avisos').eq('activo', true).order('nombre'),
    leerAjuste(db, 'avisos_equipo'),
    leerAjuste(db, 'bot_config'),
    estadoPlantillaAviso(),
    conTiempo(correoConectado(db)).catch(() => null),
    db
      .from('actividades')
      .select('id, created_at, contenido, datos, contacto_id, contactos(nombre, apellidos, telefono)')
      .eq('tipo', 'sistema')
      .eq('datos->asistente->>accion', 'traspaso')
      .order('created_at', { ascending: false })
      .limit(8),
  ]);

  type FilaReciente = {
    id: string;
    created_at: string;
    contenido: string | null;
    datos: { asistente?: { avisados_whatsapp?: string[]; aviso_omitido?: string; urgente?: boolean } } | null;
    contacto_id: string | null;
    contactos: { nombre: string | null; apellidos: string | null; telefono: string | null } | null;
  };

  const ultimos: AvisoReciente[] = ((recientes.data ?? []) as unknown as FilaReciente[]).map((f) => {
    const a = f.datos?.asistente ?? {};
    const c = f.contactos;
    return {
      id: f.id,
      fecha: f.created_at,
      contactoId: f.contacto_id,
      nombre: [c?.nombre, c?.apellidos].filter(Boolean).join(' ').trim() || c?.telefono || 'Un contacto',
      motivo: motivoDe(f.contenido),
      urgente: !!a.urgente,
      avisados: a.avisados_whatsapp ?? null,
      omitido: a.aviso_omitido ?? null,
    };
  });

  return (
    <Avisos
      equipo={(equipo.data ?? []) as PersonaAvisos[]}
      numeros={avisos.numeros ?? []}
      correoEncendido={config.avisos_por_correo}
      plantilla={plantilla}
      correo={correo ? (correo.tipo === 'zernio' ? correo.direccion ?? correo.nombreCuenta ?? 'el buzón conectado' : correo.desde) : null}
      recientes={ultimos}
    />
  );
}
