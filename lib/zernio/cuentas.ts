import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { notificar } from '@/lib/crm/contactos';
import type { Obj } from './cliente';

// Cambios de las cuentas conectadas en Zernio: account.connected, account.disconnected y
// los avisos de WhatsApp (whatsapp.account.*, whatsapp.number.*, whatsapp.template.*).
// Una cuenta que se desconecta deja de recibir y de mandar mensajes: el equipo se entera en
// la campana del panel con un enlace a Conexiones.

const NOMBRE_PLATAFORMA: Record<string, string> = {
  instagram: 'Instagram',
  facebook: 'Facebook',
  whatsapp: 'WhatsApp',
  googlebusiness: 'Google Business Profile',
  google: 'el correo de Google',
  microsoft: 'el correo de Outlook',
  imap: 'el correo',
};

const MOTIVOS: Record<string, string> = {
  auth_failed: 'el permiso venció o se revocó',
  imap_disabled: 'el buzón tiene IMAP apagado',
  tls_error: 'falló la conexión segura con el buzón',
  unreachable: 'no se pudo llegar al servidor',
  replaced: 'se reemplazó por otra conexión',
};

export function nombreCuenta(cuenta: Obj): string {
  const plataforma = String(cuenta.platform ?? '').toLowerCase();
  const red = NOMBRE_PLATAFORMA[plataforma] ?? (plataforma || 'una cuenta');
  const usuario = cuenta.username ?? cuenta.displayName ?? cuenta.phoneNumber ?? null;
  return usuario ? `${red} (${plataforma === 'instagram' ? '@' : ''}${usuario})` : red;
}

export async function procesarEventoCuenta(db: SupabaseClient, evento: Obj): Promise<'procesado' | 'ignorado' | 'duplicado'> {
  const tipo = String(evento.event ?? '');
  const cuenta = (evento.account ?? {}) as Obj;

  if (tipo === 'account.disconnected') {
    if (evento.reasonCode === 'replaced') return 'ignorado';
    const motivo = MOTIVOS[String(evento.reasonCode ?? '')];
    await notificar(db, {
      tipo: 'conexion',
      titulo: `Se desconectó ${nombreCuenta(cuenta)}`,
      cuerpo: `${motivo ? `Motivo: ${motivo}. ` : ''}Mientras no se reconecte en Zernio, no entran ni salen mensajes por ahí.`,
      enlace: '/conexiones',
    });
    return 'procesado';
  }

  if (tipo === 'account.connected') {
    await notificar(db, {
      tipo: 'conexion',
      titulo: evento.reconnected ? `Se reconectó ${nombreCuenta(cuenta)}` : `Se conectó ${nombreCuenta(cuenta)}`,
      cuerpo: 'Ya entra en la bandeja del panel.',
      enlace: '/conexiones',
    });
    return 'procesado';
  }

  if (tipo === 'account.permissions_changed') {
    await notificar(db, {
      tipo: 'conexion',
      titulo: `Cambiaron los permisos de ${nombreCuenta(cuenta)}`,
      cuerpo: 'Revisá en Conexiones que siga activa; puede que haya que reconectarla.',
      enlace: '/conexiones',
    });
    return 'procesado';
  }

  if (tipo.startsWith('whatsapp.')) {
    // Se deja en el registro (zernio_eventos guarda el payload) y en la consola del servidor.
    console.info(`zernio: evento de WhatsApp ${tipo}`, JSON.stringify(evento).slice(0, 500));
    const restringida =
      (tipo === 'whatsapp.account.status_updated' && /restrict|disable|ban|delete/i.test(JSON.stringify(evento))) ||
      tipo === 'whatsapp.account.alert_received' ||
      tipo === 'whatsapp.number.suspended' ||
      tipo === 'whatsapp.number.action_required' ||
      tipo === 'whatsapp.number.verification_required';
    const calidadBaja = tipo === 'whatsapp.account.quality_updated' && /RED|LOW|FLAGGED/i.test(JSON.stringify(evento.quality ?? evento.data ?? evento));
    if (restringida || calidadBaja) {
      await notificar(db, {
        tipo: 'conexion',
        titulo: calidadBaja ? 'Bajó la calidad de la línea de WhatsApp' : 'Meta mandó un aviso sobre WhatsApp',
        cuerpo: calidadBaja
          ? 'Meta puede limitar los envíos si sigue bajando. Evitá mensajes masivos por unos días.'
          : 'Revisá la cuenta de WhatsApp en Zernio y en Meta Business Suite.',
        enlace: '/conexiones',
      });
      return 'procesado';
    }
    return 'procesado';
  }

  return 'ignorado';
}
