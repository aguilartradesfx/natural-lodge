// Tipos de las tablas del CRM propio (supabase/migrations/20261111000000_plataforma_crm.sql
// y 20261111010000_redes_y_resenas.sql). Una sola definición para el servidor y el panel.

export type TipoContacto = 'huesped' | 'prospecto' | 'agencia' | 'proveedor' | 'otro';

export const TIPOS_CONTACTO: { id: TipoContacto; label: string }[] = [
  { id: 'huesped', label: 'Huésped' },
  { id: 'prospecto', label: 'Prospecto' },
  { id: 'agencia', label: 'Agencia' },
  { id: 'proveedor', label: 'Proveedor' },
  { id: 'otro', label: 'Otro' },
];

/** Orígenes conocidos (la columna es texto libre). */
export const ORIGENES: Record<string, string> = {
  whatsapp: 'WhatsApp',
  instagram: 'Instagram',
  messenger: 'Facebook Messenger',
  comentario: 'Comentario en redes',
  web: 'Sitio web',
  orbe: 'Reserva (Orbe)',
  importado_ghl: 'Importado de GHL',
  importado_archivo: 'Importado de archivo',
  manual: 'Creado a mano',
  referido: 'Referido',
};

export type Canal = 'whatsapp' | 'instagram' | 'messenger' | 'correo' | 'sms';

export const CANALES: Record<Canal, string> = {
  whatsapp: 'WhatsApp',
  instagram: 'Instagram',
  messenger: 'Messenger',
  correo: 'Correo',
  sms: 'SMS',
};

export type TipoActividad =
  | 'nota'
  | 'llamada'
  | 'whatsapp'
  | 'instagram'
  | 'messenger'
  | 'sms'
  | 'correo'
  | 'comentario'
  | 'resena'
  | 'reserva'
  | 'cita'
  | 'formulario'
  | 'cambio_etapa'
  | 'tarea'
  | 'automatizacion'
  | 'sistema';

/** Tipos de actividad que son mensajes de una conversación. */
export const TIPOS_MENSAJE: TipoActividad[] = ['whatsapp', 'instagram', 'messenger', 'sms', 'correo'];

export interface Equipo {
  id: string;
  auth_user_id: string | null;
  nombre: string;
  email: string | null;
  telefono: string | null;
  rol: 'admin' | 'agente' | 'solo_lectura';
  color: string | null;
  activo: boolean;
  recibe_avisos: boolean;
  ghl_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface Contacto {
  id: string;
  nombre: string | null;
  apellidos: string | null;
  telefono: string | null;
  email: string | null;
  empresa: string | null;
  tipo: TipoContacto;
  idioma: string | null;
  pais: string | null;
  ciudad: string | null;
  origen: string;
  atribucion: Record<string, unknown>;
  campos: Record<string, unknown>;
  etiquetas: string[];
  responsable_id: string | null;
  foto_url: string | null;
  dnd: boolean;
  bot_pausado_hasta: string | null;
  bot_pausado_por: string | null;
  bandeja_leida_at: string | null;
  bandeja_archivada: boolean;
  ultimo_contacto_at: string | null;
  ultimo_entrante_at: string | null;
  ghl_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface ContactoCanal {
  id: string;
  contacto_id: string;
  canal: Canal;
  proveedor: 'zernio' | 'ghl';
  externo_id: string;
  conversacion_id: string | null;
  cuenta_id: string | null;
  nombre: string | null;
  usuario: string | null;
  foto: string | null;
  ultimo_entrante_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface Actividad {
  id: string;
  contacto_id: string;
  tipo: TipoActividad;
  direccion: 'entrante' | 'saliente' | null;
  contenido: string | null;
  datos: Record<string, unknown>;
  autor: string | null;
  externo_id: string | null;
  ocurrio_at: string;
  created_at: string;
}

export interface Pipeline {
  id: string;
  nombre: string;
  descripcion: string | null;
  orden: number;
  activo: boolean;
  ghl_id: string | null;
}

export interface PipelineEtapa {
  id: string;
  pipeline_id: string;
  nombre: string;
  orden: number;
  color: string | null;
  probabilidad: number | null;
  tipo: 'abierta' | 'ganada' | 'perdida';
  ghl_id: string | null;
}

export type EstadoOportunidad = 'abierta' | 'ganada' | 'perdida' | 'abandonada';

export interface Oportunidad {
  id: string;
  pipeline_id: string;
  etapa_id: string;
  contacto_id: string | null;
  nombre: string;
  valor: number | null;
  moneda: string;
  estado: EstadoOportunidad;
  responsable_id: string | null;
  fuente: string | null;
  cierre_estimado: string | null;
  motivo_perdida: string | null;
  notas: string | null;
  orden: number;
  etapa_cambiada_at: string;
  ghl_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface Tarea {
  id: string;
  contacto_id: string | null;
  oportunidad_id: string | null;
  titulo: string;
  notas: string | null;
  vence_at: string | null;
  prioridad: 'baja' | 'normal' | 'alta';
  hecha: boolean;
  hecha_at: string | null;
  responsable_id: string | null;
  creada_por: string;
  externo_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface ReservaOrbe {
  /** uuid (la tabla la creó n8n; la migración de referencia dice bigserial, pero en producción es uuid). */
  id: string;
  id_reserva_principal: string;
  estado: string | null;
  nombre: string | null;
  apellido: string | null;
  telefono: string | null;
  email: string | null;
  check_in: string | null;
  check_out: string | null;
  fecha_creacion_reserva: string | null;
  adultos: number | null;
  ninos: number | null;
  tipo_habitacion: string | null;
  cantidad_habitaciones: number | null;
  monto_total: number | null;
  moneda: string | null;
  tipo_canal_venta: string | null;
  agente_origen: string | null;
  etiqueta_actual: string | null;
  contacto_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface Plantilla {
  id: string;
  canal: 'correo' | 'whatsapp' | 'mensaje';
  nombre: string;
  categoria: 'huesped' | 'prospeccion' | 'general' | 'equipo';
  idioma: string;
  asunto: string | null;
  cuerpo: string;
  estado: 'lista' | 'borrador' | 'pendiente' | 'aprobada' | 'rechazada';
  externo_id: string | null;
  ghl_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface Automatizacion {
  id: string;
  clave: string;
  nombre: string;
  descripcion: string | null;
  categoria: 'reservas' | 'prospeccion' | 'redes' | 'bot' | 'equipo' | 'general';
  disparador: string;
  config: Record<string, unknown>;
  activa: boolean;
  requiere: string[];
  ghl_workflow_id: string | null;
  ghl_nombre: string | null;
  ejecuciones: number;
  ultima_ejecucion_at: string | null;
  orden: number;
  created_at: string;
  updated_at: string;
}

export interface Notificacion {
  id: string;
  tipo: string;
  titulo: string;
  cuerpo: string | null;
  enlace: string | null;
  contacto_id: string | null;
  leida: boolean;
  created_at: string;
}

export interface CampoPersonalizado {
  id: string;
  clave: string;
  nombre: string;
  tipo: 'texto' | 'texto_largo' | 'numero' | 'moneda' | 'fecha' | 'lista' | 'url';
  opciones: string[];
  orden: number;
  ghl_id: string | null;
}
