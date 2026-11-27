import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { normalizarEmail, normalizarTelefono, registrarActividad } from '@/lib/crm/contactos';
import { DEFAULT_PIPELINE, DEFAULT_STAGE } from '@/lib/prospect-parser';
import { contactFingerprint, slugify, type MappedProspect } from '@/lib/prospect-mapper';
import type { DuplicateRow, RawProspect } from '@/lib/prospect-types';

// Motor del importador de prospectos: escribe en el CRM propio (Supabase), ya no en
// GHL. Lo comparten la ruta del archivo (/api/contacts/import) y la de reintento
// (/api/contacts/import/retry).
//
// Reglas que no cambian con el CRM nuevo:
// - Deduplicación correo → teléfono → huella (nombre + empresa). Un contacto que ya
//   existe NO se toca: se reporta en la bandeja de duplicados.
// - "Importar de todos modos" (onDuplicate 'update') solo completa lo que le falta al
//   contacto existente (nunca pisa un dato) y lo marca con `duplicado-revisar`.
// - La etiqueta `secuencia-prospeccion` (la que inscribe en la secuencia de correos de
//   las automatizaciones) solo la pone este módulo: filas NUEVAS, con correo y con la
//   casilla marcada. Nunca puede venir del archivo (RESERVED_TAGS).
// - Nota y oportunidad solo para los contactos nuevos (reimportar es idempotente).

export type { DuplicateRow };

export type FailedRow = {
  rowNumber: number;
  name: string;
  reason: string;
  hint: string;
  matchingField?: 'phone' | 'email';
  raw: RawProspect;
};

export type ImportOptions = {
  /** Agrega `secuencia-prospeccion` a las filas nuevas con correo. */
  startSequence?: boolean;
  /** 'report' (default) no escribe nada; 'update' completa el existente y lo marca para revisión. */
  onDuplicate?: 'report' | 'update';
  /** Correo de quien importa (autor de la nota). */
  autor?: string;
  /** Etiqueta del lote, para la atribución del contacto. */
  batchTag?: string;
};

export type ImportReport = {
  created: number;
  updated: number;
  failed: FailedRow[];
  duplicates: DuplicateRow[];
  missingCustomFields: string[];
  pipelineResolved: boolean;
  /** Cuántos contactos nuevos quedaron con la etiqueta de la secuencia de correos. */
  sequenceTagged: number;
  /** Cosas que salieron a medias (p. ej. el contacto se creó pero la oportunidad no). */
  warnings: string[];
};

/** Etiqueta que inscribe al contacto en la secuencia de prospección por correo. */
export const SEQUENCE_TAG = 'secuencia-prospeccion';
/** Etiqueta de cuarentena: el contacto ya existía y alguien pidió importarlo igual. */
export const DUPLICATE_TAG = 'duplicado-revisar';

/**
 * Etiquetas que disparan automatizaciones y que por lo tanto NO pueden venir del
 * archivo ni del `batchTag` que manda el cliente: si se colaran, una fila sin correo,
 * ya existente o con la casilla desmarcada entraría igual a la secuencia de correos
 * en frío. Solo este módulo las pone. Se comparan en minúsculas.
 */
const RESERVED_TAGS = new Set<string>([SEQUENCE_TAG, DUPLICATE_TAG]);

/**
 * Las etiquetas del CRM van en minúsculas (así quedaron las 1.500 que vinieron de
 * GHL, que las guarda así): "Priority-A" y "priority-a" serían dos etiquetas
 * distintas en los filtros.
 */
export function normalizeTags(tags: string[]): string[] {
  return [...new Set(tags.map((t) => t.trim().toLowerCase()).filter(Boolean))];
}

/** Error de una fila con la pista que ve quien corrige en la bandeja. */
class RowError extends Error {
  constructor(
    message: string,
    public hint: string,
    public matchingField?: 'phone' | 'email',
  ) {
    super(message);
  }
}

/** Traduce un error crudo (de la base o de la red) a una pista en español. */
export function explainImportError(reason: string): { hint: string } {
  const r = reason.toLowerCase();
  if (r.includes('fetch failed') || r.includes('network') || r.includes('timeout')) {
    return { hint: 'Se cortó la conexión con el CRM. Probá reintentar.' };
  }
  if (r.includes('duplicate key')) return { hint: 'Ya existe un registro con esos datos en el CRM.' };
  return { hint: `No se pudo guardar en el CRM: ${reason}` };
}

// ── Contactos existentes ─────────────────────────────────────────

export interface ExistingContact {
  id: string;
  nombre: string | null;
  apellidos: string | null;
  empresa: string | null;
  email: string | null;
  telefono: string | null;
  pais: string | null;
  ciudad: string | null;
  etiquetas: string[] | null;
  campos: Record<string, unknown> | null;
}

const SELECT_EXISTENTE = 'id, nombre, apellidos, empresa, email, telefono, pais, ciudad, etiquetas, campos';

/** Índice en memoria de los contactos que podrían chocar con el archivo. */
export interface ContactIndex {
  byEmail: Map<string, ExistingContact>;
  byPhone: Map<string, ExistingContact[]>;
  byFingerprint: Map<string, ExistingContact>;
}

const huella = (c: Pick<ExistingContact, 'nombre' | 'apellidos' | 'empresa'>) => contactFingerprint(c.nombre ?? '', c.apellidos ?? '', c.empresa ?? '');

function indexar(idx: ContactIndex, c: ExistingContact) {
  if (c.email && !idx.byEmail.has(c.email)) idx.byEmail.set(c.email, c);
  if (c.telefono) idx.byPhone.set(c.telefono, [...(idx.byPhone.get(c.telefono) ?? []), c]);
  const h = huella(c);
  if (h && !idx.byFingerprint.has(h)) idx.byFingerprint.set(h, c);
}

function trozos<T>(xs: T[], n = 100): T[][] {
  const r: T[][] = [];
  for (let i = 0; i < xs.length; i += n) r.push(xs.slice(i, i + n));
  return r;
}

/**
 * Trae de una vez los contactos con los mismos correos, teléfonos, empresas o nombres
 * que el archivo (en vez de una búsqueda por fila). Si la base no responde, lanza: sin
 * poder deduplicar no se crea nada.
 */
export async function loadContactIndex(db: SupabaseClient, mapped: MappedProspect[]): Promise<ContactIndex> {
  const idx: ContactIndex = { byEmail: new Map(), byPhone: new Map(), byFingerprint: new Map() };
  const unicos = (xs: (string | null | undefined)[]) => [...new Set(xs.filter((x): x is string => Boolean(x)))];
  const emails = unicos(mapped.map((m) => normalizarEmail(m.contact.email)));
  const telefonos = unicos(mapped.map((m) => normalizarTelefono(m.contact.phone)));
  const empresas = unicos(mapped.map((m) => m.contact.companyName.trim()));
  const nombres = unicos(mapped.filter((m) => !m.contact.companyName.trim()).map((m) => m.contact.firstName.trim()));

  const consultas: [string, string[]][] = [
    ['email', emails],
    ['telefono', telefonos],
    ['empresa', empresas],
    ['nombre', nombres],
  ];
  const vistos = new Set<string>();
  const todos: ExistingContact[] = [];
  for (const [col, valores] of consultas) {
    for (const t of trozos(valores)) {
      const { data, error } = await db
        .from('contactos')
        .select(SELECT_EXISTENTE)
        .in(col, t)
        .order('ultimo_contacto_at', { ascending: false, nullsFirst: false });
      if (error) throw new Error(`No se pudo revisar si los contactos ya existen (${error.message})`);
      for (const c of (data ?? []) as ExistingContact[]) {
        if (vistos.has(c.id)) continue;
        vistos.add(c.id);
        todos.push(c);
      }
    }
  }
  for (const c of todos) indexar(idx, c);
  return idx;
}

/**
 * El contacto que ya existe para esta fila, o null. Con correo, solo cuenta el correo.
 * Con teléfono (y sin correo), solo si además coincide la persona o el existente no
 * tiene nombre: muchos asesores comparten la línea de la agencia.
 */
export function findExisting(idx: ContactIndex, m: MappedProspect): ExistingContact | null {
  if (m.contact.email) {
    const e = normalizarEmail(m.contact.email);
    return e ? (idx.byEmail.get(e) ?? null) : null;
  }
  const tel = normalizarTelefono(m.contact.phone);
  if (tel) {
    const candidato = (idx.byPhone.get(tel) ?? []).find((c) => huella(c) === m.fingerprint || !(c.nombre || c.apellidos));
    return candidato ?? null;
  }
  return m.fingerprint ? (idx.byFingerprint.get(m.fingerprint) ?? null) : null;
}

const COMPARABLE = ['firstName', 'lastName', 'companyName', 'email', 'phone'] as const;
const COLUMNA: Record<(typeof COMPARABLE)[number], keyof ExistingContact> = {
  firstName: 'nombre',
  lastName: 'apellidos',
  companyName: 'empresa',
  email: 'email',
  phone: 'telefono',
};
const digits = (s: string) => s.replace(/\D/g, '').slice(-10);

/** Arma la fila de revisión comparando el archivo contra lo que hay en el CRM. */
export function buildDuplicateRow(m: MappedProspect, existing: ExistingContact): DuplicateRow {
  const incoming: Record<string, string> = {};
  const current: Record<string, string> = {};
  const differingFields: string[] = [];

  for (const f of COMPARABLE) {
    const a = (m.contact[f] || '').trim();
    const b = String(existing[COLUMNA[f]] ?? '').trim();
    incoming[f] = a;
    current[f] = b;
    // El teléfono se compara por dígitos: el archivo trae guiones y espacios, el CRM
    // lo guarda en E.164; la comparación textual lo marcaría como distinto siempre.
    const differs = f === 'phone' ? digits(a) !== digits(b) : a.toLowerCase() !== b.toLowerCase();
    if (a && differs) differingFields.push(f);
  }

  const sameEmail = Boolean(m.contact.email) && (existing.email || '').toLowerCase() === m.contact.email.trim().toLowerCase();
  const samePhone = Boolean(m.contact.phone) && digits(existing.telefono || '') === digits(m.contact.phone);

  return {
    rowNumber: m.raw.rowNumber,
    name: m.contact.name,
    company: m.contact.companyName,
    matchedBy: sameEmail ? 'email' : samePhone ? 'phone' : 'fingerprint',
    existingId: existing.id,
    incoming,
    existing: current,
    differingFields,
    raw: m.raw,
  };
}

// ── Pipeline y campos ────────────────────────────────────────────

/** Nombres de etapa que traen los archivos (los de GHL, en inglés) → los del CRM. */
const ALIAS_ETAPAS: Record<string, string> = {
  'new prospect': 'prospecto nuevo',
  contacted: 'contactado',
  'follow up': 'en seguimiento',
  'following up': 'en seguimiento',
  replied: 'respondió',
  'in conversation': 'en conversación',
  'active partner': 'aliado activo',
  'not interested': 'sin interés / descartado',
  'to update': 'por actualizar',
};

interface DestinoOportunidad {
  pipelineId: string;
  etapaId: string;
  estado: 'abierta' | 'ganada' | 'perdida';
}

async function resolverPipeline(db: SupabaseClient, raw: RawProspect): Promise<DestinoOportunidad | null> {
  const [p, e] = await Promise.all([
    db.from('pipelines').select('id, nombre'),
    db.from('pipeline_etapas').select('id, pipeline_id, nombre, orden, tipo').order('orden'),
  ]);
  if (p.error || e.error) return null;
  const quiero = (raw.pipeline || DEFAULT_PIPELINE).trim().toLowerCase();
  const pipe = (p.data ?? []).find((x) => String(x.nombre).trim().toLowerCase() === quiero);
  if (!pipe) return null;
  const etapas = (e.data ?? []).filter((x) => x.pipeline_id === pipe.id) as { id: string; nombre: string; orden: number; tipo: DestinoOportunidad['estado'] }[];
  const buscada = (raw.stage || DEFAULT_STAGE).trim().toLowerCase();
  const nombres = [buscada, ALIAS_ETAPAS[buscada]].filter(Boolean);
  const etapa =
    etapas.find((x) => nombres.includes(x.nombre.trim().toLowerCase())) ?? etapas.find((x) => x.tipo === 'abierta') ?? etapas[0];
  if (!etapa) return null;
  return { pipelineId: pipe.id as string, etapaId: etapa.id, estado: etapa.tipo };
}

/** Nombre del campo del archivo ("Lead Score") → clave del CRM ("lead_score"). */
export function fieldKey(nombre: string): string {
  return slugify(nombre).replace(/-/g, '_');
}

/** Datos del archivo que van a `contactos.campos`, con la clave de campos_personalizados. */
function camposDe(m: MappedProspect): { name: string; key: string; value: string }[] {
  const extra = [
    { name: 'Sitio web', key: 'sitio_web', value: m.contact.website },
    { name: 'Provincia / estado', key: 'provincia', value: m.contact.state },
  ];
  return [...m.customFields.map((f) => ({ name: f.name, key: fieldKey(f.name), value: f.value })), ...extra].filter((f) => f.value.trim() !== '');
}

// ── Motor ────────────────────────────────────────────────────────

/** Valida correo y teléfono de la fila: un dato mal escrito vuelve a la bandeja para corregirlo. */
function canales(m: MappedProspect): { email: string | null; telefono: string | null } {
  const email = m.contact.email.trim() ? normalizarEmail(m.contact.email) : null;
  if (m.contact.email.trim() && !email) {
    throw new RowError(`Correo inválido: ${m.contact.email}`, 'El correo no es válido. Corregilo o quitalo.', 'email');
  }
  const telefono = m.contact.phone ? normalizarTelefono(m.contact.phone) : null;
  if (m.contact.phone && !telefono) {
    throw new RowError(`Teléfono inválido: ${m.contact.phone}`, 'El teléfono no es válido. Corregilo o quitalo.', 'phone');
  }
  return { email, telefono };
}

/** Motor de importación: crea cada prospecto en el CRM y arma el reporte. */
export async function importProspects(db: SupabaseClient, mapped: MappedProspect[], options: ImportOptions = {}): Promise<ImportReport> {
  const onDuplicate = options.onDuplicate ?? 'report';
  const autor = options.autor ?? 'importador';
  const report: ImportReport = {
    created: 0,
    updated: 0,
    failed: [],
    duplicates: [],
    missingCustomFields: [],
    pipelineResolved: false,
    sequenceTagged: 0,
    warnings: [],
  };
  if (!mapped.length) return report;

  const claves = new Set<string>();
  {
    const { data, error } = await db.from('campos_personalizados').select('clave');
    if (!error) for (const c of data ?? []) claves.add(c.clave as string);
  }
  const destino = await resolverPipeline(db, mapped[0].raw);
  report.pipelineResolved = Boolean(destino);

  // Las oportunidades nuevas van arriba de la etapa, en el orden del archivo.
  let ordenBase = 0;
  if (destino) {
    const { data } = await db.from('oportunidades').select('orden').eq('etapa_id', destino.etapaId).order('orden', { ascending: true }).limit(1);
    ordenBase = (data?.[0] ? Number(data[0].orden) : 0) - mapped.length - 1;
  }

  const indice = await loadContactIndex(db, mapped);
  const missing = new Set<string>();

  for (const [i, m] of mapped.entries()) {
    try {
      const { email, telefono } = canales(m);

      const existing = findExisting(indice, m);
      if (existing && onDuplicate === 'report') {
        report.duplicates.push(buildDuplicateRow(m, existing));
        continue;
      }

      const campos: Record<string, string> = {};
      for (const f of camposDe(m)) {
        if (claves.has(f.key)) campos[f.key] = f.value;
        else missing.add(f.name);
      }

      // Las etiquetas del archivo (y el batchTag) pasan por el filtro: nada que
      // dispare una automatización puede entrar por ahí.
      const tags = normalizeTags(m.tags).filter((t) => !RESERVED_TAGS.has(t));
      // Se etiqueta por INTENCIÓN, no por resultado: si el usuario pidió "Importar de
      // todos modos" sobre una fila marcada como duplicada, va a cuarentena aunque el
      // contacto ya no coincida (lo editó, o lo borraron entre la importación y el
      // clic). Nunca correos en ese camino.
      let secuencia = false;
      if (onDuplicate === 'update') tags.push(DUPLICATE_TAG);
      else if (options.startSequence && email) {
        tags.push(SEQUENCE_TAG);
        secuencia = true;
      }

      if (existing) {
        // Completar sin pisar: solo los datos que el contacto no tenía.
        const cambios: Record<string, unknown> = {};
        const llenar = (col: keyof ExistingContact, valor: string | null) => {
          if (valor && !existing[col]) cambios[col] = valor;
        };
        llenar('nombre', m.contact.firstName || null);
        llenar('apellidos', m.contact.lastName || null);
        llenar('empresa', m.contact.companyName || null);
        llenar('email', email);
        llenar('telefono', telefono);
        llenar('pais', m.contact.country || null);
        llenar('ciudad', m.contact.city || null);
        cambios.etiquetas = normalizeTags([...(existing.etiquetas ?? []), ...tags]);
        cambios.campos = { ...campos, ...(existing.campos ?? {}) };
        const { data, error } = await db.from('contactos').update(cambios).eq('id', existing.id).select(SELECT_EXISTENTE).single();
        if (error) throw new Error(`No se pudo actualizar el contacto (${error.message})`);
        indexar(indice, data as ExistingContact);
        report.updated++;
        continue;
      }

      const { data: creado, error } = await db
        .from('contactos')
        .insert({
          nombre: m.contact.firstName || null,
          apellidos: m.contact.lastName || null,
          empresa: m.contact.companyName || null,
          email,
          telefono,
          tipo: 'agencia',
          pais: m.contact.country || null,
          ciudad: m.contact.city || null,
          origen: 'importado_archivo',
          etiquetas: tags,
          campos,
          atribucion: {
            fuente: m.contact.source || null,
            lote: options.batchTag || null,
            importado_por: autor,
          },
        })
        .select(SELECT_EXISTENTE)
        .single();
      if (error) throw new Error(`No se pudo crear el contacto (${error.message})`);
      const contacto = creado as ExistingContact;
      indexar(indice, contacto);
      report.created++;
      if (secuencia) report.sequenceTagged++;

      // El contacto ya quedó: si la nota o la oportunidad fallan, se avisa sin
      // devolver la fila a la bandeja (reintentarla la marcaría como duplicada).
      const [nota, oportunidad] = await Promise.allSettled([
        m.note
          ? registrarActividad(db, {
              contacto_id: contacto.id,
              tipo: 'nota',
              contenido: m.note,
              autor,
              datos: { origen: 'importador', lote: options.batchTag || null, fila: m.raw.rowNumber },
            })
          : Promise.resolve(null),
        destino
          ? db
              .from('oportunidades')
              .insert({
                pipeline_id: destino.pipelineId,
                etapa_id: destino.etapaId,
                contacto_id: contacto.id,
                nombre: m.opportunityName,
                estado: destino.estado,
                fuente: m.contact.source || 'importador',
                orden: ordenBase + i,
              })
              .then(({ error: e }) => {
                if (e) throw new Error(e.message);
              })
          : Promise.resolve(null),
      ]);
      if (nota.status === 'rejected') report.warnings.push(`Fila ${m.raw.rowNumber} (${m.contact.name || 'sin nombre'}): se creó el contacto pero no la nota.`);
      if (oportunidad.status === 'rejected') {
        report.warnings.push(`Fila ${m.raw.rowNumber} (${m.contact.name || 'sin nombre'}): se creó el contacto pero no la oportunidad en el pipeline.`);
      }
    } catch (e) {
      // El fallo de UNA fila se queda en esa fila: si lo lanzado no es un Error, o si
      // explicarlo revienta, igual se reporta y las demás se siguen importando.
      const reason = e instanceof Error ? e.message : String(e);
      let hint = reason;
      let matchingField: 'phone' | 'email' | undefined;
      try {
        if (e instanceof RowError) {
          hint = e.hint;
          matchingField = e.matchingField;
        } else hint = explainImportError(reason).hint;
      } catch {
        /* explicar el error jamás puede tumbar la importación */
      }
      report.failed.push({ rowNumber: m.raw.rowNumber, name: m.contact.name, reason, hint, matchingField, raw: m.raw });
    }
  }

  report.missingCustomFields = [...missing];
  return report;
}
