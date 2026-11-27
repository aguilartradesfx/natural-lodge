/**
 * Sesión del panel para pruebas locales con Playwright (capturas, recorridos).
 *
 *   node scripts/sesion-dev.mjs <correo> [salida.json] [--puerto 3200]
 *
 * Genera un enlace mágico con la service key, lo canjea por una sesión y la deja en
 * formato storageState de Playwright (cookie sb-<ref>-auth-token de @supabase/ssr)
 * para http://localhost:<puerto>. No manda ningún correo. Solo para desarrollo.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';

const args = process.argv.slice(2);
const email = args.find((a) => a.includes('@'));
const salida = args.find((a) => a.endsWith('.json')) ?? 'sesion-dev.json';
const iP = args.indexOf('--puerto');
const puerto = iP >= 0 ? args[iP + 1] : '3200';
if (!email) {
  console.error('Uso: node scripts/sesion-dev.mjs <correo> [salida.json] [--puerto 3200]');
  process.exit(1);
}

const env = Object.fromEntries(
  readFileSync('.env.local', 'utf8')
    .split('\n')
    .filter((l) => l.includes('=') && !l.trim().startsWith('#'))
    .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim()]),
);
const url = env.NEXT_PUBLIC_SUPABASE_URL;
const ref = new URL(url).hostname.split('.')[0];
const admin = createClient(url, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const anon = createClient(url, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, { auth: { persistSession: false } });

const { data: link, error: e1 } = await admin.auth.admin.generateLink({ type: 'magiclink', email });
if (e1) throw e1;
const { data, error: e2 } = await anon.auth.verifyOtp({ token_hash: link.properties.hashed_token, type: 'magiclink' });
if (e2) throw e2;

const valor = 'base64-' + Buffer.from(JSON.stringify(data.session)).toString('base64url');
const nombre = `sb-${ref}-auth-token`;
// @supabase/ssr parte la cookie en trozos de 3180 caracteres.
const TROZO = 3180;
const cookies = [];
if (valor.length <= TROZO) cookies.push({ name: nombre, value: valor });
else for (let i = 0; i * TROZO < valor.length; i++) cookies.push({ name: `${nombre}.${i}`, value: valor.slice(i * TROZO, (i + 1) * TROZO) });

writeFileSync(
  salida,
  JSON.stringify({
    cookies: cookies.map((c) => ({ ...c, domain: 'localhost', path: '/', expires: -1, httpOnly: false, secure: false, sameSite: 'Lax' })),
    origins: [],
  }),
);
console.log(`Sesión de ${email} → ${salida} (localhost:${puerto})`);
