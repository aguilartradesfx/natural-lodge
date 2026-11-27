import 'server-only';
import { ErrorCrm } from '@/lib/crm/contactos';
import { cuentasDe, zernio, zernioConfigurado, type Obj } from '@/lib/zernio/cliente';
import { componentesWhatsApp, nombreMeta, revisarPlantillaWhatsApp, type BorradorWhatsApp } from './reglas';

// Plantillas de WhatsApp: viven en Meta y se leen en vivo por Zernio (una por nombre e idioma,
// por cada línea conectada). Crear una la manda a revisión de Meta: solo con el botón
// explícito del panel ("Enviar a revisión de Meta").

export interface PlantillaWhatsApp {
  id: string;
  cuentaId: string;
  cuenta: string;
  nombre: string;
  idioma: string;
  categoria: string;
  estado: string;
  encabezado: string | null;
  cuerpo: string;
  pie: string | null;
  botones: string[];
  variables: number;
  motivo: string | null;
}

export interface ListaWhatsApp {
  conectado: boolean;
  cuentas: { id: string; nombre: string; telefono: string | null }[];
  plantillas: PlantillaWhatsApp[];
  error: string | null;
}

function normalizar(t: Obj, cuentaId: string, cuenta: string): PlantillaWhatsApp {
  const comps: Obj[] = Array.isArray(t.components) ? t.components : [];
  const de = (tipo: string) => comps.find((c) => String(c.type ?? '').toUpperCase() === tipo);
  const cuerpo = String(de('BODY')?.text ?? '');
  const botones = (de('BUTTONS')?.buttons ?? []) as Obj[];
  return {
    id: String(t.id ?? `${t.name}:${t.language}`),
    cuentaId,
    cuenta,
    nombre: String(t.name ?? ''),
    idioma: String(t.language ?? ''),
    categoria: String(t.category ?? ''),
    estado: String(t.status ?? ''),
    encabezado: de('HEADER')?.text ? String(de('HEADER')!.text) : null,
    cuerpo,
    pie: de('FOOTER')?.text ? String(de('FOOTER')!.text) : null,
    botones: botones.map((b) => String(b.text ?? '')).filter(Boolean),
    variables: [...cuerpo.matchAll(/\{\{\s*\d+\s*\}\}/g)].length,
    motivo: t.rejected_reason && t.rejected_reason !== 'NONE' ? String(t.rejected_reason) : null,
  };
}

/** Plantillas de todas las líneas de WhatsApp conectadas. Nunca lanza: devuelve el error. */
export async function listarPlantillasWhatsApp(): Promise<ListaWhatsApp> {
  if (!zernioConfigurado()) return { conectado: false, cuentas: [], plantillas: [], error: null };
  let cuentas: Awaited<ReturnType<typeof cuentasDe>> = [];
  try {
    cuentas = await cuentasDe('whatsapp');
  } catch (e) {
    return { conectado: false, cuentas: [], plantillas: [], error: e instanceof Error ? e.message : String(e) };
  }
  const lista: ListaWhatsApp = {
    conectado: cuentas.length > 0,
    cuentas: cuentas.map((c) => ({ id: c.id, nombre: c.nombre ?? c.usuario ?? 'WhatsApp', telefono: c.telefono })),
    plantillas: [],
    error: null,
  };
  for (const c of cuentas) {
    try {
      const r = await zernio<Obj>(`/whatsapp/templates?accountId=${encodeURIComponent(c.id)}`);
      const ts: Obj[] = r?.templates ?? r?.data ?? [];
      lista.plantillas.push(...ts.map((t) => normalizar(t, c.id, c.nombre ?? c.telefono ?? 'WhatsApp')));
    } catch (e) {
      lista.error = e instanceof Error ? e.message : String(e);
    }
  }
  return lista;
}

/** Manda una plantilla nueva a revisión de Meta. Solo desde el botón explícito del panel. */
export async function crearPlantillaWhatsApp(cuentaId: string, b: BorradorWhatsApp): Promise<PlantillaWhatsApp> {
  if (!zernioConfigurado()) throw new ErrorCrm('conexion', 'Zernio no está configurado.');
  const cuentas = await cuentasDe('whatsapp');
  const cuenta = cuentas.find((c) => c.id === cuentaId);
  if (!cuenta) throw new ErrorCrm('datos', 'Esa línea de WhatsApp no está conectada.');
  const existentes = (await listarPlantillasWhatsApp()).plantillas.filter((p) => p.cuentaId === cuentaId);
  const r = revisarPlantillaWhatsApp(b, existentes);
  if (!r.valida) throw new ErrorCrm('datos', r.nombre ?? r.cuerpo ?? r.encabezado ?? r.pie ?? r.ejemplos.find(Boolean) ?? 'Revisá la plantilla.');
  const res = await zernio<Obj>('/whatsapp/templates', {
    method: 'POST',
    body: JSON.stringify({
      accountId: cuentaId,
      name: nombreMeta(b.nombre),
      category: b.categoria,
      language: b.idioma,
      components: componentesWhatsApp(b),
    }),
  });
  const t = (res?.template ?? res?.data ?? {}) as Obj;
  return normalizar(
    { components: componentesWhatsApp(b), name: nombreMeta(b.nombre), language: b.idioma, category: b.categoria, status: 'PENDING', ...t },
    cuentaId,
    cuenta.nombre ?? cuenta.telefono ?? 'WhatsApp',
  );
}
