/**
 * Importa el respaldo de GoHighLevel al CRM propio (Supabase).
 *
 *   npx tsx scripts/importar-ghl.mts backups/ghl/<fecha> [--ensayo]
 *
 * El respaldo lo baja scripts/ghl-backup.mjs. Este script pasa a Supabase:
 *   usuarios → equipo · campos personalizados · contactos · notas → actividades
 *   mensajes (WhatsApp, Instagram, Messenger, SMS, correo, comentarios) → actividades
 *   citas del calendario de reservas → actividades · tareas · pipeline + etapas
 *   oportunidades · plantillas de correo (con su HTML) · workflows → automatizaciones
 * y enlaza las reservas de Orbe (reservas_orbe) con su contacto.
 *
 * Se puede correr varias veces: todo se reconoce por ghl_id o externo_id ("ghl:…"),
 * así que nada se duplica. --ensayo cuenta lo que haría sin escribir.
 *
 * backups/ está en .gitignore: son datos personales reales.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { normalizarEmail, normalizarTelefono } from '../lib/crm/contactos';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Obj = Record<string, any>;

const args = process.argv.slice(2);
const ENSAYO = args.includes('--ensayo');
const carpeta = args.find((a) => !a.startsWith('--'));
if (!carpeta || !existsSync(carpeta)) {
  console.error('Uso: npx tsx scripts/importar-ghl.mts backups/ghl/<fecha> [--ensayo]');
  process.exit(1);
}

const env: Record<string, string> = Object.fromEntries(
  readFileSync('.env.local', 'utf8')
    .split('\n')
    .filter((l) => l.includes('=') && !l.trim().startsWith('#'))
    .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim().replace(/^["']|["']$/g, '')]),
);
const db: SupabaseClient = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false },
});

function leer(nombre: string): Obj[] {
  const f = join(carpeta!, nombre);
  if (!existsSync(f)) return [];
  const d = JSON.parse(readFileSync(f, 'utf8'));
  return Array.isArray(d) ? d : [];
}

const usuarios = leer('users.json');
const camposDef = leer('custom-fields.json');
const contactosGhl = leer('contacts.json');
const conversaciones = leer('conversations.json');
const mensajes = leer('conversation-messages.json');
const notas = leer('contact-notes.json');
const tareasGhl = leer('contact-tasks.json');
const citas = [...leer('calendar-events.json'), ...leer('contact-appointments.json')];
const pipelinesGhl = leer('pipelines.json');
const oportunidadesGhl = leer('opportunities.json');
const plantillasGhl = leer('email-templates-html.json');
const workflows = leer('workflows.json');

console.log(
  `Respaldo ${carpeta}: ${contactosGhl.length} contactos, ${mensajes.length} mensajes, ${notas.length} notas, ` +
    `${oportunidadesGhl.length} oportunidades, ${citas.length} citas, ${plantillasGhl.length} plantillas, ${workflows.length} workflows` +
    (ENSAYO ? '  [ENSAYO]' : ''),
);

// ── utilidades ───────────────────────────────────────────────────

function fecha(v: unknown): string | null {
  if (v === null || v === undefined || v === '') return null;
  const t = typeof v === 'number' ? new Date(v) : new Date(String(v));
  return Number.isNaN(t.getTime()) ? null : t.toISOString();
}

function texto(v: unknown): string | null {
  if (v === null || v === undefined) return null;
  if (Array.isArray(v)) return v.map(texto).filter(Boolean).join(', ') || null;
  if (typeof v === 'object') return JSON.stringify(v);
  const t = String(v).trim();
  return t || null;
}

function sinHtml(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|tr|h\d)>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

async function enLotes<T>(filas: T[], tam: number, fn: (lote: T[], i: number) => Promise<void>) {
  for (let i = 0; i < filas.length; i += tam) await fn(filas.slice(i, i + tam), i);
}

/** Postgres no acepta el carácter nulo (\u0000) en texto ni en jsonb: algunos mensajes lo traen. */
function limpiarNulos<T>(v: T): T {
  if (typeof v === 'string') return v.replace(/\u0000/g, '') as T;
  if (Array.isArray(v)) return v.map(limpiarNulos) as T;
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, limpiarNulos(x)])) as T;
  return v;
}

async function upsert(tabla: string, filasCrudas: Obj[], onConflict: string, ignorar = false): Promise<Obj[]> {
  if (ENSAYO || !filasCrudas.length) return [];
  const filas = filasCrudas.map(limpiarNulos);
  const out: Obj[] = [];
  await enLotes(filas, 500, async (lote, i) => {
    const { data, error } = await db.from(tabla).upsert(lote, { onConflict, ignoreDuplicates: ignorar }).select('*');
    if (error) throw new Error(`${tabla} (lote ${i}): ${error.message}`);
    out.push(...(data ?? []));
  });
  return out;
}

async function todos(tabla: string, columnas: string): Promise<Obj[]> {
  const out: Obj[] = [];
  for (let desde = 0; ; desde += 1000) {
    const { data, error } = await db.from(tabla).select(columnas).range(desde, desde + 999);
    if (error) throw new Error(`${tabla}: ${error.message}`);
    out.push(...((data ?? []) as unknown as Obj[]));
    if (!data || data.length < 1000) break;
  }
  return out;
}

// ── 1. equipo ────────────────────────────────────────────────────

const authUsers: { id: string; email?: string }[] = [];
if (!ENSAYO) {
  for (let page = 1; page < 20; page++) {
    const { data, error } = await db.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw new Error(`auth.users: ${error.message}`);
    authUsers.push(...data.users);
    if (data.users.length < 200) break;
  }
}
const authPorEmail = new Map(authUsers.filter((u) => u.email).map((u) => [u.email!.toLowerCase(), u.id]));

const vistosEquipo = new Set<string>();
const filasEquipo = usuarios
  .filter((u) => !u.deleted)
  .filter((u) => {
    const e = String(u.email ?? '').toLowerCase();
    if (!e || vistosEquipo.has(e)) return false;
    vistosEquipo.add(e);
    return true;
  })
  .map((u) => {
    const email = String(u.email).toLowerCase();
    return {
      ghl_id: u.id,
      nombre: u.name || [u.firstName, u.lastName].filter(Boolean).join(' ') || email,
      email,
      telefono: normalizarTelefono(u.phone),
      rol: u.roles?.role === 'admin' ? 'admin' : 'agente',
      auth_user_id: authPorEmail.get(email) ?? null,
      activo: true,
    };
  });
const equipo = await upsert('equipo', filasEquipo, 'ghl_id');
const equipoPorGhl = new Map<string, Obj>();
for (const e of equipo) equipoPorGhl.set(e.ghl_id, e);
// El usuario de GHL repetido (mismo nombre, otro correo) apunta a la primera fila.
for (const u of usuarios) {
  if (equipoPorGhl.has(u.id)) continue;
  const igual = equipo.find((e) => e.nombre === u.name);
  if (igual) equipoPorGhl.set(u.id, igual);
}
console.log(`✓ equipo: ${filasEquipo.length}`);

// ── 2. campos personalizados ─────────────────────────────────────

const TIPO_CAMPO: Record<string, string> = {
  TEXT: 'texto',
  LARGE_TEXT: 'texto_largo',
  DATE: 'fecha',
  MONETORY: 'moneda',
  NUMERICAL: 'numero',
  SINGLE_OPTIONS: 'lista',
  MULTIPLE_OPTIONS: 'lista',
  RADIO: 'lista',
  CHECKBOX: 'lista',
};
const claveCampo = new Map<string, string>();
const filasCampos = camposDef.map((f, i) => {
  const clave = String(f.fieldKey ?? f.name)
    .replace(/^contact\./, '')
    .replace(/[^a-z0-9_]/gi, '_')
    .toLowerCase();
  claveCampo.set(f.id, clave);
  return {
    ghl_id: f.id,
    clave,
    nombre: f.name,
    tipo: TIPO_CAMPO[f.dataType] ?? 'texto',
    opciones: f.picklistOptions ?? [],
    orden: f.position ?? i,
  };
});
await upsert('campos_personalizados', filasCampos, 'ghl_id');
console.log(`✓ campos personalizados: ${filasCampos.length}`);

// ── 3. contactos ─────────────────────────────────────────────────

const fotoPorContacto = new Map<string, string>();
for (const c of conversaciones) if (c.contactId && c.profilePhoto) fotoPorContacto.set(c.contactId, c.profilePhoto);

const canalesPorContacto = new Map<string, Set<string>>();
for (const m of mensajes) {
  const canal = { TYPE_WHATSAPP: 'whatsapp', TYPE_INSTAGRAM: 'instagram', TYPE_FACEBOOK: 'messenger' }[m.messageType as string];
  if (!canal || !m.contactId) continue;
  if (!canalesPorContacto.has(m.contactId)) canalesPorContacto.set(m.contactId, new Set());
  canalesPorContacto.get(m.contactId)!.add(canal);
}

function tipoDe(c: Obj): string {
  const tags = (c.tags ?? []).map((t: string) => t.toLowerCase());
  const fuente = String(c.source ?? '').toLowerCase();
  const campos = new Map((c.customFields ?? []).map((f: Obj) => [claveCampo.get(f.id), f.value]));
  if (campos.get('id_de_reserva') || campos.get('checkin') || tags.some((t: string) => /reserva|check-?in|check-?out|hu[eé]sped/.test(t))) return 'huesped';
  if (tags.includes('b2b-agency') || tags.some((t: string) => t.startsWith('b2b')) || fuente.includes('b2b')) return 'agencia';
  return 'prospecto';
}

function origenDe(c: Obj): string {
  const canales = canalesPorContacto.get(c.id);
  if (String(c.source ?? '').toLowerCase().includes('b2b')) return 'importado_archivo';
  if (canales?.size === 1) return [...canales][0];
  return 'importado_ghl';
}

const filasContactos = contactosGhl.map((c) => {
  const campos: Obj = {};
  for (const f of c.customFields ?? []) {
    const clave = claveCampo.get(f.id);
    const v = f.value ?? f.fieldValue;
    if (clave && v !== null && v !== undefined && v !== '') campos[clave] = v;
  }
  const atribucion: Obj = {};
  if (c.source) atribucion.fuente_ghl = c.source;
  const a = c.attributionSource ?? {};
  for (const [k, v] of Object.entries({ utm_source: a.utmSource, utm_medium: a.medium ?? a.utmMedium, utm_campaign: a.campaign ?? a.utmCampaign, fuente_sesion: a.sessionSource, landing: a.url, referrer: a.referrer })) {
    const t = texto(v);
    if (t) atribucion[k] = t;
  }
  const responsable = c.assignedTo ? equipoPorGhl.get(c.assignedTo) : null;
  return {
    ghl_id: c.id,
    nombre: texto(c.firstName),
    apellidos: texto(c.lastName),
    email: normalizarEmail(c.email),
    telefono: normalizarTelefono(c.phone),
    empresa: texto(c.companyName),
    tipo: tipoDe(c),
    pais: texto(c.country),
    ciudad: texto(c.city),
    origen: origenDe(c),
    etiquetas: [...new Set<string>((c.tags ?? []).map((t: string) => t.trim()).filter(Boolean))],
    campos,
    atribucion,
    responsable_id: responsable?.id ?? null,
    foto_url: fotoPorContacto.get(c.id) ?? null,
    dnd: c.dnd === true,
    created_at: fecha(c.dateAdded) ?? new Date().toISOString(),
  };
});
const contactos = await upsert('contactos', filasContactos, 'ghl_id');
const idPorGhl = new Map<string, string>(contactos.map((c) => [c.ghl_id, c.id]));
if (ENSAYO) for (const c of filasContactos) idPorGhl.set(c.ghl_id, `ensayo-${c.ghl_id}`);
console.log(`✓ contactos: ${filasContactos.length} (huéspedes ${filasContactos.filter((c) => c.tipo === 'huesped').length}, agencias ${filasContactos.filter((c) => c.tipo === 'agencia').length})`);

// ── 4. historial: mensajes, notas, citas ─────────────────────────

// Lo que mandó el bot (chatbot_logs guarda el contacto de GHL y el texto enviado).
const delBot = new Set<string>();
if (!ENSAYO) {
  const logs = await todos('chatbot_logs', 'contact_id, message_out');
  for (const l of logs) if (l.contact_id && l.message_out) delBot.add(`${l.contact_id}|${String(l.message_out).trim()}`);
}

const TIPO_MENSAJE: Record<string, string> = {
  TYPE_WHATSAPP: 'whatsapp',
  TYPE_INSTAGRAM: 'instagram',
  TYPE_FACEBOOK: 'messenger',
  TYPE_SMS: 'sms',
  TYPE_CUSTOM_SMS: 'sms',
  TYPE_EMAIL: 'correo',
  TYPE_CALL: 'llamada',
  TYPE_INSTAGRAM_COMMENT: 'comentario',
  TYPE_FACEBOOK_COMMENT: 'comentario',
  TYPE_ACTIVITY_APPOINTMENT: 'cita',
  TYPE_INTERNAL_COMMENT: 'nota',
};
// Registros de GHL que no aportan al historial (la oportunidad y el contacto ya existen).
const OMITIR = new Set(['TYPE_ACTIVITY_OPPORTUNITY', 'TYPE_ACTIVITY_CONTACT', 'TYPE_ACTIVITY_EMPLOYEE_ACTION_LOG']);

function autorDe(m: Obj, cuerpo: string): string | null {
  if (m.direction !== 'outbound') return null;
  if (delBot.has(`${m.contactId}|${cuerpo.trim()}`)) return 'bot';
  if (m.userId && equipoPorGhl.get(m.userId)) return equipoPorGhl.get(m.userId)!.email ?? equipoPorGhl.get(m.userId)!.nombre;
  if (m.source === 'workflow') return 'automatizacion';
  return 'ghl';
}

const actividades: Obj[] = [];
let sinContacto = 0;
for (const m of mensajes) {
  if (OMITIR.has(m.messageType)) continue;
  const contactoId = idPorGhl.get(m.contactId);
  if (!contactoId) {
    sinContacto++;
    continue;
  }
  const tipo = TIPO_MENSAJE[m.messageType] ?? 'sistema';
  let cuerpo = texto(m.body) ?? '';
  if (tipo === 'correo' || /<[a-z][\s\S]*>/i.test(cuerpo)) cuerpo = sinHtml(cuerpo);
  const datos: Obj = { proveedor: 'ghl', canal_ghl: m.messageType, conversacion_ghl: m.conversationId };
  if (m.attachments?.length) datos.adjuntos = m.attachments;
  if (m.meta?.email?.subject) datos.asunto = m.meta.email.subject;
  if (m.meta?.ig?.postUrl ?? m.meta?.fb?.postUrl) datos.enlace = m.meta?.ig?.postUrl ?? m.meta?.fb?.postUrl;
  if (tipo === 'comentario') datos.plataforma = m.messageType === 'TYPE_INSTAGRAM_COMMENT' ? 'instagram' : 'facebook';
  if (m.status) datos.estado = m.status;
  if (m.source) datos.origen_ghl = m.source;
  if (tipo === 'comentario' && m.from) datos.usuario = m.from;
  actividades.push({
    contacto_id: contactoId,
    tipo,
    direccion: m.direction === 'inbound' ? 'entrante' : m.direction === 'outbound' ? 'saliente' : null,
    contenido: cuerpo.slice(0, 20_000) || null,
    datos,
    autor: autorDe(m, cuerpo),
    externo_id: `ghl:${m.id}`,
    ocurrio_at: fecha(m.dateAdded) ?? new Date().toISOString(),
  });
}

for (const n of notas) {
  const contactoId = idPorGhl.get(n.contactId);
  if (!contactoId) continue;
  const autor = n.userId ? equipoPorGhl.get(n.userId) : null;
  actividades.push({
    contacto_id: contactoId,
    tipo: 'nota',
    direccion: null,
    contenido: sinHtml(String(n.body ?? '')) || null,
    datos: { proveedor: 'ghl' },
    autor: autor?.email ?? (n.userId ? 'ghl' : 'importador'),
    externo_id: `ghl:nota:${n.id}`,
    ocurrio_at: fecha(n.dateAdded) ?? new Date().toISOString(),
  });
}

const citasVistas = new Set<string>();
for (const c of citas) {
  if (!c.id || citasVistas.has(c.id)) continue;
  citasVistas.add(c.id);
  const contactoId = idPorGhl.get(c.contactId);
  if (!contactoId) continue;
  actividades.push({
    contacto_id: contactoId,
    tipo: 'reserva',
    direccion: null,
    contenido: `${c.title ?? 'Reserva'} · del ${String(c.startTime ?? '').slice(0, 10)} al ${String(c.endTime ?? '').slice(0, 10)}`,
    datos: { proveedor: 'ghl', estado: c.appointmentStatus ?? c.appoinmentStatus ?? null, inicio: c.startTime, fin: c.endTime, notas: c.notes ?? null },
    autor: 'ghl',
    externo_id: `ghl:cita:${c.id}`,
    ocurrio_at: fecha(c.dateAdded ?? c.startTime) ?? new Date().toISOString(),
  });
}

await upsert('actividades', actividades, 'externo_id', true);
console.log(`✓ historial: ${actividades.length} actividades (${sinContacto} mensajes sin contacto)`);

// ── 5. tareas ────────────────────────────────────────────────────

const filasTareas = tareasGhl
  .map((t) => ({
    externo_id: `ghl:${t.id}`,
    contacto_id: idPorGhl.get(t.contactId) ?? null,
    titulo: texto(t.title) ?? 'Tarea',
    notas: t.body ? sinHtml(String(t.body)) : null,
    vence_at: fecha(t.dueDate),
    hecha: t.completed === true,
    hecha_at: t.completed ? fecha(t.dateUpdated ?? t.dueDate) : null,
    responsable_id: t.assignedTo ? equipoPorGhl.get(t.assignedTo)?.id ?? null : null,
    creada_por: 'ghl',
  }))
  .filter((t) => t.contacto_id);
await upsert('tareas', filasTareas, 'externo_id');
console.log(`✓ tareas: ${filasTareas.length}`);

// ── 6. pipelines, etapas y oportunidades ─────────────────────────

const pipelines = await upsert(
  'pipelines',
  pipelinesGhl.map((p, i) => ({ ghl_id: p.id, nombre: p.name, orden: i, activo: true })),
  'ghl_id',
);
const pipelinePorGhl = new Map(pipelines.map((p) => [p.ghl_id, p.id]));

const COLORES = ['#E7F0F6', '#EEF8D6', '#FDF1DC', '#F3E8FD', '#E3F4EF', '#FCEAE2', '#F0F1EC', '#E8EEFC'];
const filasEtapas = pipelinesGhl.flatMap((p) =>
  (p.stages ?? []).map((s: Obj, i: number) => {
    const n = String(s.name).toLowerCase();
    const tipo = /aliado activo|ganad|cerrad/.test(n) ? 'ganada' : /sin inter[eé]s|descartad|perdid/.test(n) ? 'perdida' : 'abierta';
    return {
      ghl_id: s.id,
      pipeline_id: pipelinePorGhl.get(p.id),
      nombre: s.name,
      orden: s.position ?? i,
      color: COLORES[i % COLORES.length],
      tipo,
    };
  }),
);
const etapas = await upsert('pipeline_etapas', filasEtapas, 'ghl_id');
const etapaPorGhl = new Map(etapas.map((e) => [e.ghl_id, e.id]));

const ESTADO: Record<string, string> = { open: 'abierta', won: 'ganada', lost: 'perdida', abandoned: 'abandonada' };
const filasOps = oportunidadesGhl
  .map((o, i) => ({
    ghl_id: o.id,
    pipeline_id: pipelinePorGhl.get(o.pipelineId),
    etapa_id: etapaPorGhl.get(o.pipelineStageId),
    contacto_id: idPorGhl.get(o.contactId) ?? null,
    nombre: texto(o.name) ?? 'Oportunidad',
    valor: typeof o.monetaryValue === 'number' && o.monetaryValue > 0 ? o.monetaryValue : null,
    moneda: 'USD',
    estado: ESTADO[o.status] ?? 'abierta',
    responsable_id: o.assignedTo ? equipoPorGhl.get(o.assignedTo)?.id ?? null : null,
    fuente: texto(o.source),
    orden: i,
    etapa_cambiada_at: fecha(o.lastStageChangeAt ?? o.updatedAt) ?? new Date().toISOString(),
    created_at: fecha(o.createdAt) ?? new Date().toISOString(),
  }))
  .filter((o) => ENSAYO || (o.pipeline_id && o.etapa_id));
await upsert('oportunidades', filasOps, 'ghl_id');
console.log(`✓ pipeline: ${pipelinesGhl.length} pipeline(s), ${filasEtapas.length} etapas, ${filasOps.length} oportunidades`);

// ── 7. plantillas de correo ──────────────────────────────────────

// Asunto de cada plantilla: el que llevaban los correos enviados con ella (meta.email.subject
// de los mensajes) o, si nunca salió, el título del propio correo. Correo 3 y 4 de
// prospección nunca se enviaron: quedan sin asunto para que el equipo lo defina.
const asuntoPorNombre = new Map<string, string>([
  ['1 Welcome', 'Welcome to Natural Lodge Caño Negro'],
  ['2 Planning', 'Discover the wildlife experiences of Caño Negro'],
  ['3 Bird Guide', 'A small gift to start discovering Caño Negro'],
  ['4 Arrival', 'Preparing for your visit to Caño Negro'],
  ['5 Stay', 'Welcome to Natural Lodge Caño Negro — your stay info'],
  ['6 After Stay', 'Thank you for visiting Caño Negro'],
  ['Correo 1 · Presentación', 'A different side of Costa Rica for your clients'],
  ['Correo 2 · Seguimiento', 'Following up — Caño Negro Lodge'],
]);
const filasPlantillas = plantillasGhl.map((t) => {
  const nombre = String(t.name);
  const prospeccion = /^correo \d/i.test(nombre);
  return {
    ghl_id: String(t.id ?? t._id),
    canal: 'correo',
    nombre,
    categoria: prospeccion ? 'prospeccion' : 'huesped',
    idioma: 'en',
    asunto: asuntoPorNombre.get(nombre) ?? null,
    cuerpo: String(t.html ?? ''),
    estado: 'lista',
  };
});
await upsert('plantillas', filasPlantillas, 'ghl_id');
console.log(`✓ plantillas de correo: ${filasPlantillas.length}`);

// ── 8. automatizaciones (los workflows de GHL) ───────────────────
// La API de GHL solo da el nombre y el estado de cada workflow. Cada uno se replica
// con una clave que el motor (lib/automatizaciones) sabe correr. Quedan APAGADAS:
// se encienden desde el panel cuando el canal que usan está conectado.

interface Semilla {
  clave: string;
  nombre: string;
  descripcion: string;
  categoria: string;
  disparador: string;
  requiere: string[];
  ghl: string[];
  orden: number;
  config?: Obj;
}

const SEMILLAS: Semilla[] = [
  { clave: 'bot_responde', nombre: 'El asistente IA contesta los mensajes', descripcion: 'Cada mensaje de WhatsApp, Instagram o Messenger lo contesta el asistente (soporte, ventas o evento), salvo que alguien del equipo haya tomado la conversación.', categoria: 'bot', disparador: 'Llega un mensaje por WhatsApp, Instagram o Messenger', requiere: [], ghl: ['AI Agent Webhook'], orden: 10 },
  { clave: 'aviso_escalamiento', nombre: 'Avisar al equipo cuando el bot escala', descripcion: 'Si el huésped pide hablar con una persona o el bot pasa la conversación a ventas, el bot se pausa con esa persona y el equipo recibe un aviso.', categoria: 'equipo', disparador: 'El bot escala o transfiere a ventas', requiere: [], ghl: ['Notificación interna'], orden: 20 },
  { clave: 'comentario_instagram', nombre: 'Comentarios de Instagram', descripcion: 'Quien comenta una publicación queda como contacto y recibe la respuesta de la regla de "Comenta y recibe" que coincida.', categoria: 'redes', disparador: 'Alguien comenta en Instagram', requiere: [], ghl: ['001 - IG comment Automation', 'Instagram Comments'], orden: 30 },
  { clave: 'comentario_facebook', nombre: 'Comentarios de Facebook', descripcion: 'Quien comenta una publicación de la página queda como contacto y recibe la respuesta de la regla que coincida.', categoria: 'redes', disparador: 'Alguien comenta en Facebook', requiere: [], ghl: ['002 - FB comment Automation', 'Facebook Comments'], orden: 31 },
  { clave: 'reservas_orbe', nombre: 'Reservas de Orbe al CRM', descripcion: 'Cada reserva que manda Orbe crea o actualiza al huésped en el CRM, queda en su historial y dispara la confirmación.', categoria: 'reservas', disparador: 'Orbe envía una reserva nueva o un cambio', requiere: [], ghl: ['Webhook Orbe'], orden: 40, config: { activa_siempre: true } },
  { clave: 'reserva_confirmada', nombre: 'Reserva confirmada', descripcion: 'Bienvenida al huésped apenas se confirma la reserva.', categoria: 'reservas', disparador: 'Orbe confirma una reserva', requiere: ['correo'], ghl: ['Reserva Confirmada ✅'], orden: 41, config: { plantilla_correo: '1 Welcome' } },
  { clave: 'checkin_3_dias', nombre: 'Faltan 3 días para el check-in', descripcion: 'Ayuda para planear el viaje: cómo llegar, qué traer y la guía de aves.', categoria: 'reservas', disparador: 'El check-in es en 3 días (revisión diaria, 9 a. m.)', requiere: ['correo'], ghl: ['⏳ check-in: 3 días'], orden: 42, config: { plantilla_correo: '2 Planning' } },
  { clave: 'checkin_manana', nombre: 'El check-in es mañana', descripcion: 'Recordatorio de llegada con la ubicación y el horario.', categoria: 'reservas', disparador: 'El check-in es mañana', requiere: ['correo'], ghl: ['🔔 check-in: mañana'], orden: 43, config: { plantilla_correo: '4 Arrival' } },
  { clave: 'checkin_hoy', nombre: 'El check-in es hoy', descripcion: 'Bienvenida el día de llegada con lo que pueden hacer durante la estadía.', categoria: 'reservas', disparador: 'El check-in es hoy', requiere: ['correo'], ghl: ['✅ check-in: hoy'], orden: 44, config: { plantilla_correo: '5 Stay' } },
  { clave: 'checkout', nombre: 'Después del check-out', descripcion: 'Agradecimiento al día siguiente de la salida.', categoria: 'reservas', disparador: 'El check-out fue ayer', requiere: ['correo'], ghl: ['⭐ check-out: realizado'], orden: 45, config: { plantilla_correo: '6 After Stay' } },
  { clave: 'reserva_cancelada', nombre: 'Reserva cancelada', descripcion: 'Se detienen los recordatorios de la reserva y queda anotado en el historial del huésped.', categoria: 'reservas', disparador: 'Orbe cancela una reserva', requiere: [], ghl: ['🚫 cancelado'], orden: 46 },
  { clave: 'prospeccion_secuencia', nombre: 'Secuencia de prospección (4 correos)', descripcion: 'Cuatro correos a las agencias nuevas, a los 0, 7, 14 y 21 días. Se detiene sola si la agencia responde.', categoria: 'prospeccion', disparador: 'Se agrega la etiqueta "secuencia-prospeccion"', requiere: ['correo'], ghl: ['Prospección · Secuencia de 4 correos'], orden: 50, config: { etiqueta: 'secuencia-prospeccion', excluir_etiqueta: 'duplicado-revisar', pasos: [{ plantilla: 'Correo 1 · Presentación', esperar_dias: 0 }, { plantilla: 'Correo 2 · Seguimiento', esperar_dias: 7 }, { plantilla: 'Correo 3 · Seguimiento día 14', esperar_dias: 7 }, { plantilla: 'Correo 4 · Último intento', esperar_dias: 7 }] } },
  { clave: 'prospeccion_respuesta', nombre: 'La agencia respondió', descripcion: 'Detiene la secuencia, mueve la oportunidad a "Respondió" y avisa al equipo. Ignora las respuestas automáticas (fuera de oficina).', categoria: 'prospeccion', disparador: 'Una agencia en secuencia responde el correo', requiere: ['correo'], ghl: ['Prospección · Respuesta recibida'], orden: 51 },
  { clave: 'prospeccion_rebotes', nombre: 'Correo rebotado', descripcion: 'Si el correo rebota, se detiene la secuencia, el contacto queda marcado y la oportunidad pasa a "Por actualizar".', categoria: 'prospeccion', disparador: 'Un correo de la secuencia rebota', requiere: ['correo'], ghl: ['Prospección · Rebotes'], orden: 52 },
  { clave: 'captura_preguntas', nombre: 'Preguntas sin respuesta del asistente', descripcion: 'Reemplaza al "AI Question Collection" de GHL: las preguntas que el bot no supo contestar llegan a Revisión para convertirlas en reglas.', categoria: 'bot', disparador: 'El bot no sabe una respuesta', requiere: [], ghl: ['L-VAI-1.0-WF-01. AI Question Collection & Notification', 'L-VAI-1.0-WF-1.1. Send SMS & Notify'], orden: 60 },
];

const wfPorNombre = new Map(workflows.map((w) => [String(w.name), w]));
const filasAuto = SEMILLAS.map((s) => {
  const ghl = s.ghl.map((n) => wfPorNombre.get(n)).filter(Boolean) as Obj[];
  return {
    clave: s.clave,
    nombre: s.nombre,
    descripcion: s.descripcion,
    categoria: s.categoria,
    disparador: s.disparador,
    requiere: s.requiere,
    ghl_workflow_id: ghl[0]?.id ?? null,
    ghl_nombre: s.ghl.join(' · '),
    orden: s.orden,
    config: s.config ?? {},
  };
});
// No pisa `activa` ni la config si ya se editó desde el panel: solo inserta las que faltan.
if (!ENSAYO) {
  const { data: ya } = await db.from('automatizaciones').select('clave');
  const existentes = new Set((ya ?? []).map((r) => r.clave));
  const nuevas = filasAuto.filter((f) => !existentes.has(f.clave));
  if (nuevas.length) {
    const { error } = await db.from('automatizaciones').insert(nuevas);
    if (error) throw new Error(`automatizaciones: ${error.message}`);
  }
}
const sinReplicar = workflows.filter((w) => !SEMILLAS.some((s) => s.ghl.includes(w.name))).map((w) => w.name);
console.log(`✓ automatizaciones: ${filasAuto.length}${sinReplicar.length ? ` (sin replicar: ${sinReplicar.join(', ')})` : ''}`);

// ── 9. reservas de Orbe → contacto ───────────────────────────────

if (!ENSAYO) {
  const reservas = await todos('reservas_orbe', 'id, nombre, apellido, telefono, email, contacto_id, created_at');
  let enlazadas = 0;
  let creadas = 0;
  const porEmail = new Map<string, string>();
  const porTel = new Map<string, string>();
  for (const c of await todos('contactos', 'id, email, telefono')) {
    if (c.email) porEmail.set(c.email, c.id);
    if (c.telefono) porTel.set(c.telefono, c.id);
  }
  for (const r of reservas) {
    if (r.contacto_id) continue;
    const email = normalizarEmail(r.email);
    const tel = normalizarTelefono(r.telefono);
    let id = (email && porEmail.get(email)) || (tel && porTel.get(tel)) || null;
    if (!id) {
      const { data, error } = await db
        .from('contactos')
        .insert({ nombre: r.nombre, apellidos: r.apellido, email, telefono: tel, tipo: 'huesped', origen: 'orbe', created_at: r.created_at })
        .select('id')
        .single();
      if (error) {
        console.error(`  ✗ reserva ${r.id}: ${error.message}`);
        continue;
      }
      id = data.id as string;
      if (email) porEmail.set(email, id);
      if (tel) porTel.set(tel, id);
      creadas++;
    }
    await db.from('reservas_orbe').update({ contacto_id: id }).eq('id', r.id);
    await db.from('contactos').update({ tipo: 'huesped' }).eq('id', id).neq('tipo', 'huesped');
    enlazadas++;
  }
  console.log(`✓ reservas de Orbe enlazadas: ${enlazadas} (${creadas} huéspedes nuevos)`);
}

console.log('\nListo.');
