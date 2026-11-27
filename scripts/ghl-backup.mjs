#!/usr/bin/env node
/**
 * Respaldo completo de la subcuenta de GoHighLevel (LeadConnector API v2).
 *
 *   node scripts/ghl-backup.mjs [--out backups/ghl] [--skip-messages]
 *
 * Baja todo lo que el Private Integration Token alcanza a leer y lo deja en
 * `backups/ghl/<timestamp>/` como JSON crudo, mas un CSV de contactos para
 * abrir en Excel. La carpeta esta en .gitignore: son datos personales reales y
 * este repositorio es publico.
 *
 * Adaptado del respaldo de EcoViva. Natural Lodge agrega el HTML de las
 * plantillas de correo (el builder solo devuelve un previewUrl).
 */
import fs from "node:fs";
import path from "node:path";

// ---------------------------------------------------------------- credenciales
function loadEnv(file = ".env.local") {
  const out = {};
  if (!fs.existsSync(file)) return out;
  for (const line of fs.readFileSync(file, "utf8").split("\n")) {
    const t = line.trim();
    if (!t || t.startsWith("#")) continue;
    const i = t.indexOf("=");
    if (i < 0) continue;
    out[t.slice(0, i).trim()] = t.slice(i + 1).trim().replace(/^["']|["']$/g, "");
  }
  return out;
}
// .env.local manda sobre el entorno del shell: en esta maquina hay exportado un
// GHL_PRIVATE_INTEGRATION_TOKEN viejo que devuelve 401 en todos los endpoints.
const env = { ...process.env, ...loadEnv() };
const TOKEN = (env.GHL_PRIVATE_INTEGRATION || env.GHL_PRIVATE_INTEGRATION_TOKEN);
// Fija a propósito: en esta máquina hay exportada la GHL_LOCATION_ID de otra cuenta.
const LOC = loadEnv().GHL_LOCATION_ID || "M649NrxtUHpNCNxTC5U1";
if (!TOKEN) {
  console.error("Falta GHL_PRIVATE_INTEGRATION (en .env.local o el entorno).");
  process.exit(1);
}

const args = process.argv.slice(2);
const flag = (name, def) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : def;
};
const OUT_ROOT = flag("out", "backups/ghl");
const SKIP_MESSAGES = args.includes("--skip-messages");

const BASE = "https://services.leadconnectorhq.com";
// Cloudflare devuelve 1010 a user-agents que no parecen navegador.
const UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";

// ------------------------------------------------------------------ HTTP + rate
// El API v2 permite ~100 peticiones por 10 s por location. Nos quedamos abajo.
let windowStart = Date.now();
let windowCount = 0;
const MAX_PER_WINDOW = 80;
const WINDOW_MS = 10_000;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function throttle() {
  const now = Date.now();
  if (now - windowStart >= WINDOW_MS) {
    windowStart = now;
    windowCount = 0;
  }
  if (windowCount >= MAX_PER_WINDOW) {
    await sleep(WINDOW_MS - (now - windowStart) + 50);
    windowStart = Date.now();
    windowCount = 0;
  }
  windowCount++;
}

const stats = { requests: 0, retries: 0, errors: [] };

async function api(pathname, { method = "GET", body, version = "2021-07-28", query } = {}) {
  const url = new URL(BASE + pathname);
  if (query) for (const [k, v] of Object.entries(query)) if (v != null) url.searchParams.set(k, String(v));

  for (let attempt = 0; attempt < 5; attempt++) {
    await throttle();
    stats.requests++;
    let res;
    try {
      res = await fetch(url, {
        method,
        headers: {
          Authorization: `Bearer ${TOKEN}`,
          Version: version,
          Accept: "application/json",
          "Content-Type": "application/json",
          "User-Agent": UA,
        },
        body: body ? JSON.stringify(body) : undefined,
      });
    } catch (err) {
      stats.retries++;
      await sleep(1000 * (attempt + 1));
      continue;
    }
    if (res.status === 429 || res.status >= 500) {
      stats.retries++;
      await sleep(2000 * (attempt + 1));
      continue;
    }
    const text = await res.text();
    if (!res.ok) {
      const detail = text.slice(0, 200).replace(/\s+/g, " ");
      return { ok: false, status: res.status, error: detail };
    }
    try {
      return { ok: true, data: text ? JSON.parse(text) : null };
    } catch {
      return { ok: true, data: text };
    }
  }
  return { ok: false, status: 0, error: "sin respuesta tras 5 intentos" };
}

// --------------------------------------------------------------------- salida
const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
const OUT = path.join(OUT_ROOT, stamp);
fs.mkdirSync(OUT, { recursive: true });

const manifest = { locationId: LOC, startedAt: new Date().toISOString(), entries: [] };

function save(name, data, note) {
  const file = path.join(OUT, `${name}.json`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(data, null, 2));
  const count = Array.isArray(data) ? data.length : data && typeof data === "object" ? 1 : 0;
  manifest.entries.push({ name, file: `${name}.json`, count, note: note || null });
  console.log(`  ✓ ${name}${Array.isArray(data) ? ` (${data.length})` : ""}${note ? ` — ${note}` : ""}`);
  return data;
}

function fail(name, res) {
  manifest.entries.push({ name, file: null, count: 0, note: `ERROR ${res.status}: ${res.error}` });
  stats.errors.push(`${name}: ${res.status} ${res.error}`);
  console.log(`  ✗ ${name} — ${res.status} ${res.error}`);
}

/** Descarga simple: un GET, guarda la lista bajo `key`. */
async function simple(name, pathname, key, { query, version } = {}) {
  const res = await api(pathname, { query: { locationId: LOC, ...query }, version });
  if (!res.ok) return fail(name, res), null;
  const data = key ? res.data?.[key] ?? res.data : res.data;
  return save(name, data);
}

/** Ejecuta `tasks` con concurrencia limitada. */
async function pool(items, worker, concurrency = 4, label = "") {
  const out = new Array(items.length);
  let i = 0;
  let done = 0;
  async function run() {
    while (i < items.length) {
      const idx = i++;
      out[idx] = await worker(items[idx], idx);
      done++;
      if (label && done % 50 === 0) process.stdout.write(`    ${label}: ${done}/${items.length}\r`);
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, run));
  if (label) process.stdout.write(`    ${label}: ${items.length}/${items.length}   \n`);
  return out;
}

// ------------------------------------------------------------------ descargas
console.log(`\nRespaldo de GHL — location ${LOC}`);
console.log(`Destino: ${OUT}\n`);

console.log("Cuenta y configuracion");
await simple("location", `/locations/${LOC}`, "location", { query: {} });
// Estos endpoints ya llevan la location en la ruta y rechazan el query param.
await simple("custom-fields", `/locations/${LOC}/customFields`, "customFields", { query: { locationId: null } });
await simple("custom-values", `/locations/${LOC}/customValues`, "customValues", { query: {} });
await simple("tags", `/locations/${LOC}/tags`, "tags", { query: {} });
await simple("users", "/users/", "users");
await simple("custom-objects", "/objects/", "objects");
await simple("templates", `/locations/${LOC}/templates`, "templates", {
  query: { locationId: null, originId: LOC, limit: 100, deleted: false },
});

console.log("\nContactos");
const contacts = [];
{
  let searchAfter = null;
  for (let page = 0; page < 500; page++) {
    const body = {
      locationId: LOC,
      pageLimit: 100,
      sort: [{ field: "dateAdded", direction: "asc" }],
    };
    if (searchAfter) body.searchAfter = searchAfter;
    const res = await api("/contacts/search", { method: "POST", body });
    if (!res.ok) {
      fail(`contacts (pagina ${page + 1})`, res);
      break;
    }
    const batch = res.data?.contacts || [];
    contacts.push(...batch);
    process.stdout.write(`    contactos: ${contacts.length}/${res.data?.total ?? "?"}\r`);
    if (batch.length < 100) break;
    searchAfter = batch[batch.length - 1]?.searchAfter;
    if (!searchAfter) break;
  }
  console.log(`    contactos: ${contacts.length}          `);
  save("contacts", contacts);
}

// Notas, tareas y citas por contacto.
console.log("\nNotas, tareas y citas por contacto");
const notes = [];
const tasks = [];
const appointments = [];
await pool(
  contacts,
  async (c) => {
    const [n, t, a] = await Promise.all([
      api(`/contacts/${c.id}/notes`),
      api(`/contacts/${c.id}/tasks`),
      api(`/contacts/${c.id}/appointments`),
    ]);
    if (n.ok) for (const x of n.data?.notes || []) notes.push({ contactId: c.id, ...x });
    if (t.ok) for (const x of t.data?.tasks || []) tasks.push({ contactId: c.id, ...x });
    if (a.ok) for (const x of a.data?.events || []) appointments.push({ contactId: c.id, ...x });
  },
  4,
  "contactos"
);
save("contact-notes", notes);
save("contact-tasks", tasks);
save("contact-appointments", appointments);

console.log("\nOportunidades");
await simple("pipelines", "/opportunities/pipelines", "pipelines");
{
  const opportunities = [];
  let startAfterId = null;
  let startAfter = null;
  for (let page = 0; page < 500; page++) {
    const res = await api("/opportunities/search", {
      query: {
        location_id: LOC,
        limit: 100,
        ...(startAfterId ? { startAfterId, startAfter } : {}),
      },
    });
    if (!res.ok) {
      fail(`opportunities (pagina ${page + 1})`, res);
      break;
    }
    const batch = res.data?.opportunities || [];
    opportunities.push(...batch);
    process.stdout.write(`    oportunidades: ${opportunities.length}/${res.data?.meta?.total ?? "?"}\r`);
    const meta = res.data?.meta || {};
    if (batch.length < 100 || !meta.startAfterId) break;
    startAfterId = meta.startAfterId;
    startAfter = meta.startAfter;
  }
  console.log(`    oportunidades: ${opportunities.length}          `);
  save("opportunities", opportunities);
}

console.log("\nCalendarios");
await simple("calendar-groups", "/calendars/groups", "groups");
const calendars = (await simple("calendars", "/calendars/", "calendars")) || [];
{
  // Rango amplio: 2024-01-01 hasta dentro de dos anos.
  const startTime = Date.UTC(2024, 0, 1);
  const endTime = Date.now() + 1000 * 60 * 60 * 24 * 730;
  const events = [];
  for (const cal of calendars) {
    const res = await api("/calendars/events", {
      query: { locationId: LOC, calendarId: cal.id, startTime, endTime },
    });
    if (res.ok) for (const e of res.data?.events || []) events.push({ calendarId: cal.id, ...e });
    else fail(`calendar-events (${cal.name || cal.id})`, res);
  }
  save("calendar-events", events, "rango 2024-01-01 → +2 anos");
}

console.log("\nConversaciones");
const conversations = [];
{
  // El API ignora `offset`; se pagina con el cursor `startAfterDate`.
  const seen = new Set();
  let startAfterDate = null;
  for (let page = 0; page < 200; page++) {
    const res = await api("/conversations/search", {
      query: {
        locationId: LOC,
        limit: 100,
        sortBy: "last_message_date",
        sort: "asc",
        ...(startAfterDate ? { startAfterDate } : {}),
      },
    });
    if (!res.ok) {
      fail(`conversations (pagina ${page + 1})`, res);
      break;
    }
    const batch = res.data?.conversations || [];
    let added = 0;
    for (const c of batch) {
      if (seen.has(c.id)) continue;
      seen.add(c.id);
      conversations.push(c);
      added++;
    }
    process.stdout.write(`    conversaciones: ${conversations.length}/${res.data?.total ?? "?"}\r`);
    const next = batch[batch.length - 1]?.lastMessageDate;
    if (batch.length < 100 || added === 0 || !next || next === startAfterDate) break;
    startAfterDate = next;
  }
  console.log(`    conversaciones: ${conversations.length}          `);
  save("conversations", conversations);
}

if (!SKIP_MESSAGES) {
  console.log("\nMensajes de cada conversacion");
  const messages = [];
  await pool(
    conversations,
    async (conv) => {
      let lastMessageId = null;
      for (let page = 0; page < 50; page++) {
        const res = await api(`/conversations/${conv.id}/messages`, {
          query: { limit: 100, ...(lastMessageId ? { lastMessageId } : {}) },
        });
        if (!res.ok) return;
        const body = res.data?.messages || res.data;
        const batch = body?.messages || [];
        for (const m of batch) messages.push({ conversationId: conv.id, contactId: conv.contactId, ...m });
        if (!body?.nextPage || batch.length === 0) break;
        lastMessageId = batch[batch.length - 1]?.id;
      }
    },
    4,
    "conversaciones"
  );
  save("conversation-messages", messages);
}

console.log("\nFormularios y encuestas");
await simple("forms", "/forms/", "forms");
{
  const submissions = [];
  for (let page = 1; page <= 200; page++) {
    const res = await api("/forms/submissions", { query: { locationId: LOC, limit: 100, page } });
    if (!res.ok) {
      fail(`form-submissions (pagina ${page})`, res);
      break;
    }
    const batch = res.data?.submissions || [];
    submissions.push(...batch);
    if (batch.length < 100) break;
  }
  save("form-submissions", submissions);
}
await simple("surveys", "/surveys/", "surveys");
{
  const submissions = [];
  for (let page = 1; page <= 200; page++) {
    const res = await api("/surveys/submissions", { query: { locationId: LOC, limit: 100, page } });
    if (!res.ok) {
      fail(`survey-submissions (pagina ${page})`, res);
      break;
    }
    const batch = res.data?.submissions || [];
    submissions.push(...batch);
    if (batch.length < 100 || !res.data?.meta?.nextPage) break;
  }
  save("survey-submissions", submissions);
}

console.log("\nAutomatizaciones, embudos y contenido");
await simple("workflows", "/workflows/", "workflows");
await simple("campaigns", "/campaigns/", "campaigns");
const emailTemplates = (await simple("email-templates", "/emails/builder", "builders", { query: { limit: 100 } })) || [];
{
  // El HTML real vive en el previewUrl (Firebase Storage, publico).
  const conHtml = [];
  for (const t of emailTemplates) {
    let html = null;
    if (t.previewUrl) {
      try {
        const r = await fetch(t.previewUrl);
        if (r.ok) html = await r.text();
      } catch {}
    }
    conHtml.push({ ...t, html });
  }
  save("email-templates-html", conHtml, "con el HTML de cada plantilla");
}
await simple("email-schedules", "/emails/schedule", "schedules", { query: { limit: 100 } });
await simple("trigger-links", "/links/", "links");
const funnels = (await simple("funnels", "/funnels/funnel/list", "funnels")) || [];
{
  const pages = [];
  for (const f of funnels) {
    const fid = f._id || f.id;
    // Este endpoint topa el limit en 20 y devuelve el array de paginas sin envolver.
    for (let offset = 0; offset < 500; offset += 20) {
      const res = await api("/funnels/page", { query: { locationId: LOC, funnelId: fid, limit: 20, offset } });
      if (!res.ok) {
        fail(`funnel-pages (${f.name || fid})`, res);
        break;
      }
      const list = Array.isArray(res.data) ? res.data : res.data?.pages || [];
      for (const pg of list) pages.push({ funnelId: fid, ...pg });
      if (list.length < 20) break;
    }
  }
  save("funnel-pages", pages);
}
await simple("blog-sites", "/blogs/site/all", null, { query: { limit: 100, skip: 0 } });

console.log("\nPagos y productos");
await simple("products", "/products/", "products");
await simple("payment-orders", "/payments/orders", "data", { query: { altId: LOC, altType: "location", limit: 100 } });
await simple("payment-transactions", "/payments/transactions", "data", {
  query: { altId: LOC, altType: "location", limit: 100 },
});

console.log("\nRedes sociales");
await simple("social-accounts", `/social-media-posting/${LOC}/accounts`, null, { query: { locationId: null } });
{
  // Ojo: este endpoint exige limit/skip como strings.
  const posts = [];
  for (let page = 0; page < 100; page++) {
    const res = await api(`/social-media-posting/${LOC}/posts/list`, {
      method: "POST",
      body: { type: "all", limit: "100", skip: String(page * 100) },
    });
    if (!res.ok) {
      fail("social-posts", res);
      break;
    }
    const batch = res.data?.results?.posts || res.data?.posts || [];
    posts.push(...batch);
    if (batch.length < 100) break;
  }
  save("social-posts", posts);
}

// ------------------------------------------------------------------- CSV extra
console.log("\nCSV de contactos");
{
  const cfFile = path.join(OUT, "custom-fields.json");
  const fieldDefs = fs.existsSync(cfFile) ? JSON.parse(fs.readFileSync(cfFile, "utf8")) || [] : [];
  const fieldName = new Map(fieldDefs.map((f) => [f.id, f.name]));
  const usedFields = new Set();
  for (const c of contacts) for (const cf of c.customFields || []) usedFields.add(cf.id);
  const cfCols = [...usedFields];

  const base = [
    "id",
    "firstName",
    "lastName",
    "email",
    "phone",
    "country",
    "source",
    "type",
    "dateAdded",
    "dateUpdated",
    "lastActivity",
    "assignedTo",
    "dnd",
    "tags",
    "attributionSource",
    "attributionCampaign",
    "attributionMedium",
    "attributionAdName",
    "lastAttributionSource",
    "lastAttributionCampaign",
  ];
  const header = [...base, ...cfCols.map((id) => fieldName.get(id) || id)];
  const esc = (v) => {
    if (v == null) return "";
    const s = Array.isArray(v) ? v.join("; ") : typeof v === "object" ? JSON.stringify(v) : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const rows = [header.map(esc).join(",")];
  for (const c of contacts) {
    const cfMap = new Map((c.customFields || []).map((f) => [f.id, f.value ?? f.fieldValue]));
    const a = c.attributionSource || {};
    const la = c.lastAttributionSource || {};
    const row = [
      c.id, c.firstName, c.lastName, c.email, c.phone, c.country, c.source, c.type,
      c.dateAdded, c.dateUpdated, c.lastActivity, c.assignedTo, c.dnd, c.tags,
      a.sessionSource, a.campaign, a.medium, a.adName,
      la.sessionSource, la.campaign,
      ...cfCols.map((id) => cfMap.get(id)),
    ];
    rows.push(row.map(esc).join(","));
  }
  const csvPath = path.join(OUT, "contacts.csv");
  fs.writeFileSync(csvPath, "﻿" + rows.join("\n"));
  manifest.entries.push({ name: "contacts.csv", file: "contacts.csv", count: contacts.length, note: "CSV para Excel" });
  console.log(`  ✓ contacts.csv (${contacts.length} filas, ${header.length} columnas)`);
}

// ------------------------------------------------------------------- manifiesto
manifest.finishedAt = new Date().toISOString();
manifest.requests = stats.requests;
manifest.retries = stats.retries;
manifest.errors = stats.errors;
fs.writeFileSync(path.join(OUT, "_manifest.json"), JSON.stringify(manifest, null, 2));

const totalBytes = fs
  .readdirSync(OUT)
  .reduce((sum, f) => sum + fs.statSync(path.join(OUT, f)).size, 0);
console.log(`\nListo. ${OUT}`);
console.log(`${manifest.entries.length} archivos, ${(totalBytes / 1024 / 1024).toFixed(1)} MB, ${stats.requests} peticiones.`);
if (stats.errors.length) {
  console.log(`\n${stats.errors.length} endpoint(s) con error:`);
  for (const e of stats.errors) console.log(`  - ${e}`);
}
