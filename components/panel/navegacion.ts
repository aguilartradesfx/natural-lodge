import {
  BarChart3,
  BedDouble,
  BellRing,
  Bot,
  BookOpen,
  CalendarRange,
  CheckSquare,
  ClipboardCheck,
  Columns3,
  CreditCard,
  FileText,
  FlaskConical,
  Handshake,
  Inbox,
  LayoutGrid,
  Megaphone,
  MessageSquareQuote,
  PlugZap,
  Receipt,
  Send,
  Share2,
  Smile,
  Star,
  Target,
  Trophy,
  Upload,
  UserCog,
  Users,
  Workflow,
  Binoculars,
  type LucideIcon,
} from 'lucide-react';

// Una sola definición del menú del panel: la usan la barra lateral (escritorio), la
// barra inferior y la pantalla "Más" (teléfono). Lo que tiene `pronto` es una pestaña
// que todavía no existe: abre /pronto/<slug> con lo que va a hacer.

export type ClaveConteo = 'bandeja' | 'tareas' | 'resenas' | 'revision';

export interface ItemMenu {
  id: string;
  label: string;
  /** Una línea que explica la sección (menú "Más" del teléfono). */
  descripcion: string;
  icono: LucideIcon;
  /** Ruta sin la barra inicial ("" es Inicio). */
  ruta: string;
  /** Activo solo con la ruta exacta. */
  exacto?: boolean;
  conteo?: ClaveConteo;
  pronto?: boolean;
  /** Sub-secciones que se despliegan debajo cuando el ítem está activo (escritorio). */
  hijos?: { label: string; ruta: string; exacto?: boolean }[];
}

export interface SeccionMenu {
  titulo: string | null;
  items: ItemMenu[];
}

export const SECCIONES_MENU: SeccionMenu[] = [
  { titulo: null, items: [{ id: 'inicio', label: 'Inicio', descripcion: 'Resumen del día', icono: LayoutGrid, ruta: '', exacto: true }] },
  {
    titulo: 'CRM',
    items: [
      { id: 'bandeja', label: 'Bandeja', descripcion: 'WhatsApp, Instagram y Messenger', icono: Inbox, ruta: 'bandeja', conteo: 'bandeja' },
      { id: 'contactos', label: 'Contactos', descripcion: 'Huéspedes, prospectos y agencias', icono: Users, ruta: 'contactos' },
      { id: 'pipeline', label: 'Pipeline', descripcion: 'Oportunidades por etapa', icono: Columns3, ruta: 'pipeline' },
      { id: 'tareas', label: 'Tareas', descripcion: 'Pendientes, vencidas y de hoy', icono: CheckSquare, ruta: 'tareas', conteo: 'tareas' },
      { id: 'importar', label: 'Importar', descripcion: 'Subir prospectos desde CSV o Excel', icono: Upload, ruta: 'importar' },
      { id: 'agencias', label: 'Agencias', descripcion: 'Aliados B2B y sus comisiones', icono: Handshake, ruta: 'pronto/agencias', pronto: true },
    ],
  },
  {
    titulo: 'Lodge',
    items: [
      { id: 'reservas', label: 'Reservas', descripcion: 'Llegadas, salidas y huéspedes en casa', icono: BedDouble, ruta: 'reservas' },
      { id: 'ocupacion', label: 'Ocupación', descripcion: 'Calendario de habitaciones', icono: CalendarRange, ruta: 'pronto/ocupacion', pronto: true },
      { id: 'cotizaciones', label: 'Cotizaciones', descripcion: 'Propuestas para grupos y agencias', icono: Receipt, ruta: 'pronto/cotizaciones', pronto: true },
      { id: 'tours', label: 'Tours', descripcion: 'Experiencias y ventas adicionales', icono: Binoculars, ruta: 'pronto/tours', pronto: true },
      { id: 'pagos', label: 'Pagos', descripcion: 'Depósitos y saldos', icono: CreditCard, ruta: 'pronto/pagos', pronto: true },
    ],
  },
  {
    titulo: 'Marketing',
    items: [
      {
        id: 'redes',
        label: 'Redes',
        descripcion: 'Actividad de Instagram, Facebook y WhatsApp',
        icono: Share2,
        ruta: 'redes',
        hijos: [
          { label: 'Resumen', ruta: 'redes', exacto: true },
          { label: 'Instagram', ruta: 'redes/instagram' },
          { label: 'Facebook', ruta: 'redes/facebook' },
          { label: 'WhatsApp', ruta: 'redes/whatsapp' },
        ],
      },
      { id: 'publicaciones', label: 'Publicaciones', descripcion: 'Crear y programar posts', icono: Send, ruta: 'publicaciones' },
      { id: 'comentarios', label: 'Comenta y recibe', descripcion: 'Respuestas automáticas a comentarios', icono: MessageSquareQuote, ruta: 'comentarios' },
      { id: 'resenas', label: 'Reseñas', descripcion: 'Google y Facebook, con respuesta de IA', icono: Star, ruta: 'resenas', conteo: 'resenas' },
      { id: 'campanas', label: 'Campañas', descripcion: 'Mensajes a muchos contactos', icono: Megaphone, ruta: 'pronto/campanas', pronto: true },
      { id: 'anuncios', label: 'Anuncios', descripcion: 'Meta Ads y Google Ads', icono: Target, ruta: 'pronto/anuncios', pronto: true },
    ],
  },
  {
    titulo: 'Automatización',
    items: [
      { id: 'automatizaciones', label: 'Automatizaciones', descripcion: 'Lo que pasa solo', icono: Workflow, ruta: 'automatizaciones' },
      { id: 'plantillas', label: 'Plantillas', descripcion: 'Correos y mensajes de WhatsApp', icono: FileText, ruta: 'plantillas' },
    ],
  },
  {
    titulo: 'Asistente IA',
    items: [
      { id: 'bot', label: 'Agentes', descripcion: 'Interruptor, canales y prompts', icono: Bot, ruta: 'bot', exacto: true },
      { id: 'probar', label: 'Probar', descripcion: 'Conversación de prueba', icono: FlaskConical, ruta: 'bot/probar' },
      { id: 'revision', label: 'Revisión', descripcion: 'Conversaciones y reglas aprendidas', icono: ClipboardCheck, ruta: 'revision', conteo: 'revision' },
    ],
  },
  {
    titulo: 'Inteligencia',
    items: [
      { id: 'reportes', label: 'Reportes', descripcion: 'De dónde llegan y cuánto se vende', icono: BarChart3, ruta: 'pronto/reportes', pronto: true },
      { id: 'encuestas', label: 'Encuestas', descripcion: 'Satisfacción después de la estadía', icono: Smile, ruta: 'pronto/encuestas', pronto: true },
      { id: 'rendimiento', label: 'Equipo', descripcion: 'Tiempos de respuesta y cierres', icono: Trophy, ruta: 'pronto/rendimiento', pronto: true },
    ],
  },
  {
    titulo: 'Sistema',
    items: [
      { id: 'conexiones', label: 'Conexiones', descripcion: 'Redes, WhatsApp, correo y Google', icono: PlugZap, ruta: 'conexiones' },
      { id: 'usuarios', label: 'Usuarios', descripcion: 'Equipo y accesos al panel', icono: UserCog, ruta: 'usuarios' },
      { id: 'avisos', label: 'Avisos', descripcion: 'A qué teléfonos llega el aviso del asistente', icono: BellRing, ruta: 'avisos' },
      { id: 'guia', label: 'Manual', descripcion: 'Cómo usar el panel', icono: BookOpen, ruta: 'guia' },
    ],
  },
];

/** Destinos de la barra inferior del teléfono (el quinto es "Más"). */
export const IDS_BARRA_INFERIOR = ['inicio', 'bandeja', 'contactos', 'reservas'] as const;

export type IdBarra = (typeof IDS_BARRA_INFERIOR)[number] | 'mas';

/** Ruta del panel sin barras ("contactos/123"). */
export function rutaLimpia(pathname: string): string {
  return pathname.replace(/^\/+|\/+$/g, '');
}

/** El ítem del menú que corresponde a una ruta del panel. */
export function itemActivo(ruta: string): ItemMenu | null {
  const limpia = rutaLimpia(ruta);
  let mejor: ItemMenu | null = null;
  for (const s of SECCIONES_MENU) {
    for (const it of s.items) {
      const coincide = it.exacto ? limpia === it.ruta : limpia === it.ruta || limpia.startsWith(`${it.ruta}/`);
      if (coincide && (!mejor || it.ruta.length > mejor.ruta.length)) mejor = it;
    }
  }
  return mejor;
}

export function seccionDe(item: ItemMenu): string | null {
  return SECCIONES_MENU.find((s) => s.items.includes(item))?.titulo ?? null;
}

/** Qué destino de la barra inferior se marca para una ruta. */
export function destinoBarra(ruta: string): IdBarra {
  const it = itemActivo(ruta);
  return it && (IDS_BARRA_INFERIOR as readonly string[]).includes(it.id) ? (it.id as IdBarra) : 'mas';
}

/** Con un chat abierto (bandeja/:id) la conversación ocupa la pantalla del teléfono. */
export function rutaSinBarra(ruta: string): boolean {
  return /^bandeja\/[^/]+/.test(rutaLimpia(ruta));
}

// ── Páginas "Próximamente" ──

export interface Proxima {
  titulo: string;
  bajada: string;
  puntos: string[];
}

export const PROXIMAMENTE: Record<string, Proxima> = {
  agencias: {
    titulo: 'Agencias y aliados',
    bajada: 'Las agencias que venden el lodge, con sus reservas y comisiones.',
    puntos: [
      'Ficha de cada agencia con sus asesores, reservas y valor generado',
      'Comisión pactada y estado de pago por reserva',
      'Tarifario y material de venta para compartir con un enlace',
    ],
  },
  ocupacion: {
    titulo: 'Ocupación',
    bajada: 'Las habitaciones del lodge en un calendario, día por día.',
    puntos: [
      'Vista de semana y de mes con las reservas de Orbe',
      'Llegadas, salidas y habitaciones libres de un vistazo',
      'El bot consulta la disponibilidad antes de cotizar',
    ],
  },
  cotizaciones: {
    titulo: 'Cotizaciones',
    bajada: 'Propuestas para grupos, eventos y agencias, desde la ficha del contacto.',
    puntos: [
      'Habitaciones, noches, tours y alimentación con su precio',
      'Un enlace para que el cliente la vea y la acepte',
      'Al aceptarla, la oportunidad pasa a ganada sola',
    ],
  },
  tours: {
    titulo: 'Tours y experiencias',
    bajada: 'El catálogo de experiencias del lodge para vender antes y durante la estadía.',
    puntos: [
      'Avistamiento de aves, paseos en bote, caminatas y fotografía',
      'Ofrecerlas por WhatsApp antes de la llegada (venta adicional)',
      'Cupos por día y guía asignado',
    ],
  },
  pagos: {
    titulo: 'Pagos y depósitos',
    bajada: 'Lo que cada huésped pagó y lo que falta, con recordatorios.',
    puntos: [
      'Depósito de la reserva y saldo pendiente',
      'Enlaces de pago por WhatsApp o correo',
      'Recordatorio automático antes del check-in',
    ],
  },
  campanas: {
    titulo: 'Campañas',
    bajada: 'Mensajes a muchos contactos a la vez, por WhatsApp y correo.',
    puntos: [
      'Segmentos por etiqueta, tipo de contacto, país o etapa',
      'Plantillas aprobadas de WhatsApp y correos con diseño',
      'Entregados, leídos y respuestas de cada envío',
    ],
  },
  anuncios: {
    titulo: 'Anuncios',
    bajada: 'Las campañas pagadas de Meta y Google, con sus resultados.',
    puntos: [
      'Gasto, alcance y costo por conversación de cada anuncio',
      'Los leads de los anuncios llegan directo al CRM con su origen',
      'Impulsar una publicación desde Publicaciones',
    ],
  },
  reportes: {
    titulo: 'Reportes',
    bajada: 'Cómo vienen las reservas y de dónde llegan los huéspedes.',
    puntos: [
      'Contactos, reservas y valor por canal de origen',
      'Conversión por etapa del pipeline',
      'Cuánto resuelve el bot y cuánto pasa al equipo',
    ],
  },
  encuestas: {
    titulo: 'Encuestas de satisfacción',
    bajada: 'Qué tan contento se fue cada huésped, antes de que escriba la reseña.',
    puntos: [
      'Encuesta corta por WhatsApp después del check-out',
      'Los felices reciben el enlace para dejar reseña en Google',
      'Los inconformes le llegan al equipo antes de que publiquen',
    ],
  },
  rendimiento: {
    titulo: 'Rendimiento del equipo',
    bajada: 'Qué tan rápido y qué tan bien se atiende a cada huésped.',
    puntos: [
      'Tiempo de primera respuesta por persona y por canal',
      'Conversaciones atendidas, reservas cerradas y valor',
      'Cuánto contesta el bot y cuánto el equipo',
    ],
  },
};
