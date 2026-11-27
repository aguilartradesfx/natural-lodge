// Tipos que comparten el servidor (lib/bandeja/*.ts, app/api/bandeja) y las pantallas
// (components/bandeja). Sin dependencias de servidor.

import type { Canal, TipoActividad, TipoContacto } from '@/lib/crm/tipos';

export type FiltroBandeja = 'todas' | 'sin_responder' | 'no_leidas' | 'archivadas';
export type CanalBandeja = Canal;

/** Una fila de la lista: el contacto y su último mensaje (rpc crm_bandeja_lista). */
export interface FilaBandeja {
  contacto_id: string;
  actividad_id: string;
  tipo: CanalBandeja;
  direccion: 'entrante' | 'saliente' | null;
  contenido: string | null;
  autor: string | null;
  ocurrio_at: string;
  asunto: string | null;
  adjuntos: number;
  nombre: string | null;
  apellidos: string | null;
  telefono: string | null;
  email: string | null;
  empresa: string | null;
  tipo_contacto: TipoContacto;
  foto_url: string | null;
  foto_canal: string | null;
  bandeja_leida_at: string | null;
  bandeja_archivada: boolean;
  ultimo_entrante_at: string | null;
  bot_pausado_hasta: string | null;
  sin_leer: boolean;
}

export interface ConteosBandeja {
  todas: number;
  sin_responder: number;
  no_leidas: number;
  archivadas: number;
}

export interface ListaBandeja {
  filas: FilaBandeja[];
  total: number;
  conteos: ConteosBandeja;
  hayMas: boolean;
}

/** Adjunto listo para mostrar: enlace firmado (crm-adjuntos) o URL tal cual (GHL). */
export interface AdjuntoVista {
  url: string;
  /** MIME si se conoce (image/jpeg…); si no, se deduce de la extensión. */
  tipo: string | null;
  nombre: string;
}

/** Una actividad de la conversación, con los adjuntos ya resueltos. */
export interface MensajeVista {
  id: string;
  tipo: TipoActividad;
  direccion: 'entrante' | 'saliente' | null;
  contenido: string | null;
  autor: string | null;
  ocurrio_at: string;
  created_at: string;
  asunto: string | null;
  adjuntos: AdjuntoVista[];
  transcripcion: string | null;
  /** Saliente: quién lo mandó según Zernio (app, zernio, automatizacion, api…). */
  enviado_por: string | null;
  /** enviado | entregado | leido | fallido */
  entrega: string | null;
  error_entrega: string | null;
  plantilla: string | null;
  /** Comentarios: en qué publicación y su enlace. */
  publicacion: string | null;
  enlace: string | null;
  cuenta: string | null;
}

/** Un canal por el que se le puede responder (contacto_canales de Zernio con conversación). */
export interface CanalVista {
  id: string;
  canal: 'whatsapp' | 'instagram' | 'messenger';
  conversacion_id: string;
  cuenta_id: string | null;
  /** "WhatsApp · +506 8888 1111" cuando hay dos líneas; si no, el nombre del canal. */
  etiqueta: string;
  usuario: string | null;
  ultimo_entrante_at: string | null;
}

export interface ContactoConversacion {
  id: string;
  nombre: string | null;
  apellidos: string | null;
  telefono: string | null;
  email: string | null;
  empresa: string | null;
  tipo: TipoContacto;
  origen: string;
  idioma: string | null;
  pais: string | null;
  etiquetas: string[];
  foto: string | null;
  bandeja_leida_at: string | null;
  bandeja_archivada: boolean;
  bot_pausado_hasta: string | null;
  bot_pausado_por: string | null;
  ultimo_entrante_at: string | null;
  responsable: string | null;
}

export interface ResumenContacto {
  reservas: { id: number; estado: string | null; check_in: string | null; check_out: string | null; habitacion: string | null; monto: number | null; moneda: string | null }[];
  oportunidades: { id: string; nombre: string; etapa: string | null; estado: string; valor: number | null; moneda: string }[];
  tareas: number;
}

export interface LineaWhatsapp {
  id: string;
  etiqueta: string;
}

export interface ConversacionDatos {
  contacto: ContactoConversacion;
  canales: CanalVista[];
  mensajes: MensajeVista[];
  hayMas: boolean;
  equipo: { nombre: string; email: string | null }[];
  resumen: ResumenContacto;
  /** Líneas de WhatsApp conectadas en Zernio (para plantillas). */
  lineasWhatsapp: LineaWhatsapp[];
  /** El asistente está encendido para estos canales (ajuste bot_canales). */
  botCanales: Record<'whatsapp' | 'instagram' | 'messenger', boolean>;
}
