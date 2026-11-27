import { describe, it, expect } from 'vitest';
import type { RawProspect } from './prospect-types';
import { mapProspect } from './prospect-mapper';
import { crearDbFalsa, semillaCrm, type Fila, type OpcionesDbFalsa } from './prospect-db-falsa.test-helper';
import { buildDuplicateRow, explainImportError, fieldKey, importProspects, normalizeTags, type ExistingContact } from './prospect-importer';

function raw(over: Partial<RawProspect>): RawProspect {
  return {
    firstName: 'Ana', lastName: 'Pérez', company: 'Viajes X', email: '', phone: '', website: '',
    city: '', state: '', country: '', source: '', tagsRaw: '', pipeline: '', stage: '',
    leadScore: '', priority: 'A', leadType: 'Advisor', pitchAngle: '', contactMethod: '',
    bestContactUrl: '', instagram: '', facebook: '', linkedin: '', marketReach: '',
    activityLevel: '', contentFit: '', notes: '', firstAction: '', natureFit: '',
    evidence: '', confidence: '', leadId: '', rowNumber: 1, ...over,
  };
}
const mapped = (over: Partial<RawProspect>) => [mapProspect(raw(over), 'Import-x')];

function existente(over: Partial<ExistingContact>): Fila {
  return {
    id: 'x1', nombre: 'Ana', apellidos: 'Pérez', empresa: 'Viajes X', email: null, telefono: null,
    pais: null, ciudad: null, etiquetas: ['b2b-agent'], campos: { priority: 'B' }, ultimo_contacto_at: null, ...over,
  };
}

/** CRM sembrado + los contactos que ya existen. */
function crm(contactos: Fila[] = [], opts: OpcionesDbFalsa = {}) {
  const semilla = semillaCrm();
  semilla.contactos = contactos;
  return crearDbFalsa(semilla, opts);
}

const nuevos = (t: Record<string, Fila[]>) => t.contactos.filter((c) => c.origen === 'importado_archivo');
const etiquetasDe = (t: Record<string, Fila[]>) => nuevos(t)[0]?.etiquetas as string[];

describe('normalizeTags y fieldKey', () => {
  it('etiquetas en minúsculas, sin vacías ni repetidas', () => {
    expect(normalizeTags([' Priority-A ', 'priority-a', '', 'Toronto'])).toEqual(['priority-a', 'toronto']);
  });
  it('el nombre del campo del archivo da la clave del CRM', () => {
    expect(fieldKey('Lead Score')).toBe('lead_score');
    expect(fieldKey('Best Contact URL')).toBe('best_contact_url');
  });
});

describe('explainImportError', () => {
  it('corte de red → pista para reintentar', () => {
    expect(explainImportError('TypeError: fetch failed').hint).toContain('Probá reintentar');
  });
  it('otro error → lo dice en español con el detalle', () => {
    expect(explainImportError('algo raro').hint).toBe('No se pudo guardar en el CRM: algo raro');
  });
});

describe('buildDuplicateRow', () => {
  it('mismo teléfono con formato distinto (+1 vs guiones): no lo marca como diferente', () => {
    const [m] = mapped({ phone: '647-404-4155' });
    expect(m.contact.phone).toBe('+16474044155');
    const row = buildDuplicateRow(m, existente({ telefono: '+16474044155' }) as ExistingContact);
    expect(row.matchedBy).toBe('phone');
    expect(row.differingFields).not.toContain('phone');
  });

  it('teléfono genuinamente distinto: sí lo marca como diferente', () => {
    const [m] = mapped({ phone: '647-404-4155' });
    const row = buildDuplicateRow(m, existente({ telefono: '+19998887777' }) as ExistingContact);
    expect(row.matchedBy).not.toBe('phone');
    expect(row.differingFields).toContain('phone');
  });

  it('compara contra las columnas del CRM (nombre, apellidos, empresa)', () => {
    const [m] = mapped({ email: 'ana@x.com' });
    const row = buildDuplicateRow(m, existente({ email: 'ana@x.com', empresa: 'Otra Empresa' }) as ExistingContact);
    expect(row.existing.companyName).toBe('Otra Empresa');
    expect(row.differingFields).toEqual(['companyName']);
  });
});

describe('importProspects', () => {
  it('crea el contacto como agencia importada, con campos, nota y oportunidad', async () => {
    const { db, tablas } = crm();
    const rep = await importProspects(
      db,
      mapped({ email: 'Ana@X.com', phone: '647-404-4155', leadScore: '9', website: 'https://x.com', state: 'ON', country: 'USA', city: 'Toronto', pitchAngle: 'Aves' }),
      { autor: 'ale@lodge.com', batchTag: 'Import-x' },
    );
    expect(rep).toMatchObject({ created: 1, updated: 0, failed: [], duplicates: [], pipelineResolved: true, missingCustomFields: [], warnings: [] });
    const [c] = nuevos(tablas);
    expect(c).toMatchObject({
      nombre: 'Ana',
      apellidos: 'Pérez',
      empresa: 'Viajes X',
      email: 'ana@x.com',
      telefono: '+16474044155',
      tipo: 'agencia',
      pais: 'US',
      ciudad: 'Toronto',
      origen: 'importado_archivo',
    });
    expect(c.campos).toMatchObject({ lead_score: '9', priority: 'A', lead_type: 'Advisor', pitch_angle: 'Aves', sitio_web: 'https://x.com', provincia: 'ON' });
    expect(c.atribucion).toMatchObject({ lote: 'Import-x', importado_por: 'ale@lodge.com' });

    const nota = tablas.actividades.find((a) => a.contacto_id === c.id);
    expect(nota).toMatchObject({ tipo: 'nota', autor: 'ale@lodge.com' });
    expect(nota!.contenido).toContain('Prioridad: A');

    const op = tablas.oportunidades.find((o) => o.contacto_id === c.id);
    expect(op).toMatchObject({ pipeline_id: 'p-tap', etapa_id: 'e-nuevo', nombre: 'Viajes X', estado: 'abierta' });
    // Arriba de la que ya estaba en la etapa.
    expect(op!.orden).toBeLessThan(0);
  });

  it('la etapa en inglés del archivo (New Prospect) cae en "Prospecto nuevo"; una desconocida, en la primera abierta', async () => {
    const a = crm();
    await importProspects(a.db, mapped({ email: 'a@b.com', stage: 'Contacted' }));
    expect(a.tablas.oportunidades.at(-1)!.etapa_id).toBe('e-contactado');
    const b = crm();
    await importProspects(b.db, mapped({ email: 'a@b.com', stage: 'Lo que sea' }));
    expect(b.tablas.oportunidades.at(-1)!.etapa_id).toBe('e-nuevo');
  });

  it('sin el pipeline en el CRM: crea el contacto y la nota, sin oportunidad', async () => {
    const { db, tablas } = crm();
    const rep = await importProspects(db, mapped({ email: 'a@b.com', pipeline: 'Otro pipeline' }));
    expect(rep.created).toBe(1);
    expect(rep.pipelineResolved).toBe(false);
    expect(tablas.oportunidades).toHaveLength(1); // solo la que ya estaba
  });

  it('reporta los campos que no existen en el CRM', async () => {
    const semilla = semillaCrm();
    semilla.campos_personalizados = [{ clave: 'lead_score' }];
    const { db, tablas } = crearDbFalsa(semilla);
    const rep = await importProspects(db, mapped({ email: 'a@b.com', leadScore: '7' }));
    expect(rep.missingCustomFields).toContain('Priority');
    expect(nuevos(tablas)[0].campos).toEqual({ lead_score: '7' });
  });

  it('no sobrescribe cuando ya existe: lo reporta como duplicado y no toca nada', async () => {
    const { db, tablas } = crm([existente({ email: 'a@b.com', empresa: 'Otra Empresa' })]);
    const r = await importProspects(db, mapped({ email: 'A@B.com' }), { startSequence: true });
    expect(r.created).toBe(0);
    expect(r.updated).toBe(0);
    expect(r.duplicates).toHaveLength(1);
    expect(r.duplicates[0]).toMatchObject({ existingId: 'x1', matchedBy: 'email' });
    expect(r.duplicates[0].differingFields).toContain('companyName');
    expect(r.duplicates[0].differingFields).not.toContain('email');
    // El existente no recibe etiquetas, nota ni oportunidad.
    expect(tablas.contactos[0].etiquetas).toEqual(['b2b-agent']);
    expect(tablas.actividades).toHaveLength(0);
    expect(tablas.oportunidades).toHaveLength(1);
  });

  it('dedup por teléfono solo si es la misma persona (la línea de agencia se comparte)', async () => {
    const misma = crm([existente({ telefono: '+16474044155' })]);
    expect((await importProspects(misma.db, mapped({ phone: '647-404-4155' }))).duplicates).toHaveLength(1);

    const otra = crm([existente({ telefono: '+16474044155', nombre: 'Otra', apellidos: 'Persona', empresa: 'Otra Agencia' })]);
    const r = await importProspects(otra.db, mapped({ phone: '647-404-4155' }));
    expect(r.duplicates).toHaveLength(0);
    expect(r.created).toBe(1);
  });

  it('dedup por huella nombre + empresa cuando no hay correo ni teléfono', async () => {
    const { db } = crm([existente({})]);
    const r = await importProspects(db, mapped({}));
    expect(r.duplicates).toHaveLength(1);
    expect(r.duplicates[0].matchedBy).toBe('fingerprint');
  });

  it('dos filas del mismo archivo con el mismo correo: la segunda es duplicada', async () => {
    const { db, tablas } = crm();
    const filas = [mapProspect(raw({ email: 'a@b.com', rowNumber: 1 }), 'Import-x'), mapProspect(raw({ email: 'a@b.com', rowNumber: 2, firstName: 'Otra' }), 'Import-x')];
    const r = await importProspects(db, filas);
    expect(r.created).toBe(1);
    expect(r.duplicates.map((d) => d.rowNumber)).toEqual([2]);
    expect(nuevos(tablas)).toHaveLength(1);
  });

  it('"Importar de todos modos" completa lo que falta sin pisar y marca duplicado-revisar', async () => {
    const { db, tablas } = crm([existente({ email: 'a@b.com', ciudad: 'Toronto' })]);
    const r = await importProspects(db, mapped({ email: 'a@b.com', phone: '647-404-4155', city: 'Vancouver', leadScore: '9', priority: 'A' }), {
      onDuplicate: 'update',
      startSequence: true,
    });
    expect(r.updated).toBe(1);
    expect(r.created).toBe(0);
    const c = tablas.contactos[0];
    expect(c.telefono).toBe('+16474044155'); // estaba vacío → se completa
    expect(c.ciudad).toBe('Toronto'); // ya tenía → no se pisa
    expect(c.campos).toMatchObject({ priority: 'B', lead_score: '9' }); // el existente gana
    expect(c.etiquetas).toContain('duplicado-revisar');
    expect(c.etiquetas).not.toContain('secuencia-prospeccion');
    expect(tablas.actividades).toHaveLength(0);
  });

  it('si no se puede revisar la base, no se crea nada (sin deduplicar no se importa)', async () => {
    const { db, tablas } = crm([], { fallar: (t, modo) => (t === 'contactos' && modo === 'select' ? 'timeout' : null) });
    await expect(importProspects(db, mapped({ email: 'a@b.com' }))).rejects.toThrow(/ya existen/);
    expect(tablas.contactos).toHaveLength(0);
  });

  it('correo mal escrito → la fila vuelve a la bandeja con la pista, las demás se importan', async () => {
    const { db } = crm();
    const filas = [mapProspect(raw({ email: 'no-es-correo', rowNumber: 3 }), 'x'), mapProspect(raw({ email: 'bien@x.com', rowNumber: 4, firstName: 'Beto' }), 'x')];
    const rep = await importProspects(db, filas);
    expect(rep.created).toBe(1);
    expect(rep.failed).toHaveLength(1);
    expect(rep.failed[0]).toMatchObject({ rowNumber: 3, matchingField: 'email' });
    expect(rep.failed[0].hint).toContain('correo no es válido');
    expect(rep.failed[0].raw.email).toBe('no-es-correo');
  });

  it('teléfono que no se puede leer → la fila vuelve con la pista del teléfono', async () => {
    const { db } = crm();
    const rep = await importProspects(db, mapped({ phone: '1234567', rowNumber: 5 }));
    expect(rep.failed[0]).toMatchObject({ rowNumber: 5, matchingField: 'phone' });
    expect(rep.failed[0].hint).toContain('teléfono no es válido');
  });

  it('un error de la base al crear una fila no aborta el lote', async () => {
    const { db } = crm([], { fallar: (t, modo, fila) => (t === 'contactos' && modo === 'insert' && fila?.email === 'malo@x.com' ? 'connection reset' : null) });
    const filas = [mapProspect(raw({ email: 'malo@x.com', rowNumber: 7 }), 'x'), mapProspect(raw({ email: 'bueno@x.com', rowNumber: 8, firstName: 'Beto' }), 'x')];
    const rep = await importProspects(db, filas);
    expect(rep.created).toBe(1);
    expect(rep.failed).toHaveLength(1);
    expect(rep.failed[0].rowNumber).toBe(7);
    expect(rep.failed[0].hint).toContain('connection reset');
  });

  it('si la oportunidad falla, el contacto queda creado y se avisa (no vuelve a la bandeja)', async () => {
    const { db, tablas } = crm([], { fallar: (t, modo) => (t === 'oportunidades' && modo === 'insert' ? 'fk' : null) });
    const rep = await importProspects(db, mapped({ email: 'a@b.com' }));
    expect(rep.created).toBe(1);
    expect(rep.failed).toHaveLength(0);
    expect(rep.warnings[0]).toContain('no la oportunidad');
    expect(nuevos(tablas)).toHaveLength(1);
  });
});

describe('reglas de etiquetado', () => {
  it('fila nueva con correo y startSequence → lleva la etiqueta de secuencia (y se cuenta)', async () => {
    const { db, tablas } = crm();
    const r = await importProspects(db, mapped({ email: 'a@b.com' }), { startSequence: true });
    expect(etiquetasDe(tablas)).toContain('secuencia-prospeccion');
    expect(r.sequenceTagged).toBe(1);
  });

  it('fila nueva con correo sin startSequence → no la lleva', async () => {
    const { db, tablas } = crm();
    const r = await importProspects(db, mapped({ email: 'a@b.com' }));
    expect(etiquetasDe(tablas)).not.toContain('secuencia-prospeccion');
    expect(r.sequenceTagged).toBe(0);
  });

  it('fila SIN correo con startSequence → no la lleva', async () => {
    const { db, tablas } = crm();
    await importProspects(db, mapped({ email: '', phone: '+50688881111' }), { startSequence: true });
    expect(etiquetasDe(tablas)).not.toContain('secuencia-prospeccion');
  });

  it('fila sin correo NI teléfono con startSequence → contacto-pendiente y NO la de secuencia', async () => {
    const { db, tablas } = crm();
    await importProspects(db, mapped({ email: '', phone: '' }), { startSequence: true });
    expect(etiquetasDe(tablas)).toContain('contacto-pendiente');
    expect(etiquetasDe(tablas)).not.toContain('secuencia-prospeccion');
  });

  // El operador puede corregir el correo en la bandeja y luego pulsar "Importar de
  // todos modos": la fila ya no coincide y se crea. Se etiqueta por intención, así que
  // igual cae en cuarentena y nunca en la secuencia.
  it('onDuplicate update sobre una fila que YA NO coincide → se crea, pero en cuarentena', async () => {
    const { db, tablas } = crm();
    const r = await importProspects(db, mapped({ email: 'corregido@x.com' }), { startSequence: true, onDuplicate: 'update' });
    expect(r.created).toBe(1);
    expect(r.sequenceTagged).toBe(0);
    expect(etiquetasDe(tablas)).toContain('duplicado-revisar');
    expect(etiquetasDe(tablas)).not.toContain('secuencia-prospeccion');
  });
});

// El archivo del cliente trae una columna "Tags" con 9 etiquetas por fila, y el
// `batchTag` del cuerpo de /retry tampoco está validado: si `secuencia-prospeccion`
// se pudiera colar por ahí, las tres compuertas del diseño se saltarían de una.
describe('etiquetas reservadas inyectadas desde el archivo', () => {
  it('fila nueva con correo y la casilla DESMARCADA → se ignora la etiqueta del archivo', async () => {
    const { db, tablas } = crm();
    await importProspects(db, mapped({ email: 'a@b.com', tagsRaw: 'secuencia-prospeccion' }));
    expect(etiquetasDe(tablas)).not.toContain('secuencia-prospeccion');
  });

  it('fila SIN correo con startSequence → se ignora la etiqueta del archivo', async () => {
    const { db, tablas } = crm();
    await importProspects(db, mapped({ email: '', phone: '+50688881111', tagsRaw: 'secuencia-prospeccion' }), { startSequence: true });
    expect(etiquetasDe(tablas)).not.toContain('secuencia-prospeccion');
  });

  it('contacto EXISTENTE forzado con update → solo duplicado-revisar, nunca la de secuencia', async () => {
    const { db, tablas } = crm([existente({ email: 'a@b.com' })]);
    await importProspects(db, mapped({ email: 'a@b.com', tagsRaw: 'secuencia-prospeccion' }), { onDuplicate: 'update' });
    expect(tablas.contactos[0].etiquetas).toContain('duplicado-revisar');
    expect(tablas.contactos[0].etiquetas).not.toContain('secuencia-prospeccion');
  });

  it('el batchTag tampoco puede colarla', async () => {
    const { db, tablas } = crm();
    await importProspects(db, [mapProspect(raw({ email: 'a@b.com' }), 'SECUENCIA-PROSPECCION')]);
    expect(etiquetasDe(tablas)).not.toContain('secuencia-prospeccion');
  });

  it('el filtro no distingue mayúsculas ni espacios, y deja pasar las etiquetas normales', async () => {
    const { db, tablas } = crm();
    await importProspects(db, mapped({ email: 'a@b.com', tagsRaw: '  Secuencia-Prospeccion , DUPLICADO-REVISAR , Toronto ' }), { startSequence: true });
    const t = etiquetasDe(tablas);
    expect(t.filter((x) => x === 'secuencia-prospeccion')).toHaveLength(1);
    expect(t).not.toContain('duplicado-revisar');
    expect(t).toContain('toronto');
    expect(t).toContain('import-x');
  });
});
