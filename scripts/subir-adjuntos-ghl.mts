/**
 * Sube al bucket privado crm-adjuntos los adjuntos de las conversaciones de GHL que bajó
 * scripts/ghl-archivos.mjs, y los enlaza en el historial (actividades.datos.adjuntos_privados,
 * el mismo formato que usan los mensajes nuevos de Zernio: {bucket, path, tipo, nombre}).
 *
 *   npx tsx scripts/subir-adjuntos-ghl.mts backups/ghl/<fecha> [--ensayo] [--con-videos]
 *
 * Los videos (1,4 GB en el respaldo de noviembre de 2026) NO se suben por defecto: se quedan
 * en el respaldo local y el historial conserva su enlace original de GHL. Un mismo archivo se
 * sube una sola vez (nombre por hash del contenido). Se puede correr varias veces.
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { createClient } from '@supabase/supabase-js';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Obj = Record<string, any>;

const args = process.argv.slice(2);
const ENSAYO = args.includes('--ensayo');
const CON_VIDEOS = args.includes('--con-videos');
const carpeta = args.find((a) => !a.startsWith('--'));
const mapaRuta = carpeta ? join(carpeta, 'archivos', '_mapa.json') : '';
if (!carpeta || !existsSync(mapaRuta)) {
  console.error('Uso: npx tsx scripts/subir-adjuntos-ghl.mts backups/ghl/<fecha> [--ensayo] [--con-videos]');
  process.exit(1);
}

const env: Record<string, string> = Object.fromEntries(
  readFileSync('.env.local', 'utf8')
    .split('\n')
    .filter((l) => l.includes('=') && !l.trim().startsWith('#'))
    .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim()]),
);
const db = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const BUCKET = 'crm-adjuntos';
const MAX = 50 * 1024 * 1024;

const mapa: Record<string, Obj> = JSON.parse(readFileSync(mapaRuta, 'utf8'));
const dir = join(carpeta, 'archivos');

// Actividades de GHL que tienen adjuntos.
const actividades: Obj[] = [];
for (let desde = 0; ; desde += 1000) {
  const { data, error } = await db
    .from('actividades')
    .select('id, datos')
    .like('externo_id', 'ghl:%')
    .not('datos->adjuntos', 'is', null)
    .range(desde, desde + 999);
  if (error) throw new Error(error.message);
  actividades.push(...(data ?? []));
  if (!data || data.length < 1000) break;
}
console.log(`${actividades.length} mensajes de GHL con adjuntos${ENSAYO ? ' [ENSAYO]' : ''}`);

const porHash = new Map<string, Promise<Obj | null>>();
let subidos = 0;
let omitidosVideo = 0;
let sinArchivo = 0;

async function subir(url: string): Promise<Obj | null> {
  const a = mapa[url];
  if (!a?.archivo) {
    sinArchivo++;
    return null;
  }
  const tipo = String(a.tipo || 'application/octet-stream').split(';')[0];
  if (tipo.startsWith('video/') && !CON_VIDEOS) {
    omitidosVideo++;
    return null;
  }
  const bytes = readFileSync(join(dir, a.archivo));
  if (bytes.length > MAX) return null;
  const hash = createHash('sha256').update(bytes).digest('hex').slice(0, 24);
  if (!porHash.has(hash)) {
    porHash.set(
      hash,
      (async () => {
        const info = { bucket: BUCKET, path: `ghl/${hash}${extname(a.archivo)}`, tipo, nombre: a.archivo, url_original: url };
        if (ENSAYO) return info;
        const { error } = await db.storage.from(BUCKET).upload(info.path, bytes, { contentType: tipo, upsert: false });
        if (error && !/exists|duplicate/i.test(error.message)) {
          console.error(`  ✗ ${a.archivo}: ${error.message}`);
          return null;
        }
        subidos++;
        return info;
      })(),
    );
  }
  const info = await porHash.get(hash)!;
  return info ? { ...info, url_original: url } : null;
}

let enlazados = 0;
for (let i = 0; i < actividades.length; i += 8) {
  await Promise.all(
    actividades.slice(i, i + 8).map(async (act) => {
      const urls: string[] = Array.isArray(act.datos?.adjuntos) ? act.datos.adjuntos : [];
      const privados = (await Promise.all(urls.map(subir))).filter(Boolean) as Obj[];
      if (!privados.length || ENSAYO) return;
      const { error } = await db
        .from('actividades')
        .update({ datos: { ...act.datos, adjuntos_privados: privados } })
        .eq('id', act.id);
      if (error) console.error(`  ✗ actividad ${act.id}: ${error.message}`);
      else enlazados++;
    }),
  );
  if (i % 200 === 0) console.log(`  ${Math.min(i + 8, actividades.length)}/${actividades.length}`);
}

console.log(`Listo: ${subidos} archivos subidos, ${enlazados} mensajes enlazados, ${omitidosVideo} videos quedan en el respaldo local, ${sinArchivo} sin archivo (404 en GHL).`);
