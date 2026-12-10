// Lógica pura del correo que entra por Resend (respuestas de huéspedes y agencias): leer la
// dirección, quitar el historial citado, reconocer direcciones del propio lodge y armar la
// copia que se le reenvía al equipo. Sin servidor: la usa lib/correo/resend-eventos.ts.

const RE_CORREO = /[^\s<>"',;]+@[^\s<>"',;]+\.[^\s<>"',;]+/;

/** "Ana Mora <ana@x.com>" → { email: 'ana@x.com', nombre: 'Ana Mora' }. */
export function direccionYNombre(v: unknown): { email: string; nombre: string | null } | null {
  if (!v) return null;
  if (Array.isArray(v)) return direccionYNombre(v[0]);
  if (typeof v === 'object') {
    const o = v as Record<string, unknown>;
    const r = direccionYNombre(o.email ?? o.address);
    const nombre = typeof o.name === 'string' && o.name.trim() ? o.name.trim() : null;
    return r ? { email: r.email, nombre: nombre ?? r.nombre } : null;
  }
  const s = String(v).trim();
  const email = RE_CORREO.exec(s)?.[0]?.toLowerCase();
  if (!email) return null;
  const antes = s.includes('<') ? s.slice(0, s.indexOf('<')).trim().replace(/^"(.*)"$/, '$1').trim() : '';
  return { email, nombre: antes || null };
}

// Dónde empieza el historial citado en una respuesta (Gmail, Apple Mail, Outlook).
const MARCAS_CITA: RegExp[] = [
  /\n[ \t]*On [^\n]*(?:\n[^\n]*)?wrote:[ \t]*\n/,
  /\n[ \t]*El [^\n]*(?:\n[^\n]*)?escribi[oó]:[ \t]*\n/,
  /\n[ \t]*-{2,}[ \t]*(?:Original Message|Mensaje original)[ \t]*-{2,}/i,
  /\n[ \t]*(?:From|De):[^\n]*\n[ \t]*(?:Sent|Date|Enviado|Fecha):/i,
  /\n[ \t]*>/,
];

/** El texto que escribió la persona, sin lo que cita del correo anterior. */
export function sinCitado(texto: string): string {
  const t = `\n${texto.replace(/\r\n?/g, '\n')}`;
  const corte = Math.min(...MARCAS_CITA.map((re) => re.exec(t)?.index ?? Infinity));
  const limpio = (Number.isFinite(corte) ? t.slice(0, corte) : t).trim();
  return limpio || texto.trim();
}

/** ¿Es una dirección del propio lodge (o de un subdominio)? Esas no se registran como respuesta. */
export function esDireccionPropia(email: string, dominiosPropios: string[]): boolean {
  const dominio = email.toLowerCase().split('@')[1] ?? '';
  return dominiosPropios.some((d) => dominio === d || dominio.endsWith(`.${d}`));
}

/** Valor de una etiqueta (tag) de Resend, venga en lista [{name, value}] o en objeto. */
export function etiqueta(tags: unknown, nombre: string): string | null {
  if (Array.isArray(tags)) {
    const t = tags.find((x) => x && typeof x === 'object' && (x as Record<string, unknown>).name === nombre) as Record<string, unknown> | undefined;
    return t?.value ? String(t.value) : null;
  }
  if (tags && typeof tags === 'object') {
    const v = (tags as Record<string, unknown>)[nombre];
    return v ? String(v) : null;
  }
  return null;
}

const escapar = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** La copia que le llega al equipo: quién respondió, enlace al panel y el correo original. */
export function htmlDeCopia(c: {
  nombre: string | null;
  email: string;
  asunto: string | null;
  enlace: string;
  html: string | null;
  texto: string | null;
  /** Adjuntos que no viajan en la copia (se ven en el correo original de Resend). */
  adjuntos: number;
}): string {
  const quien = c.nombre ? `${escapar(c.nombre)} &lt;${escapar(c.email)}&gt;` : escapar(c.email);
  const cuerpo = c.html?.trim() ? c.html : `<div style="white-space:normal">${escapar(c.texto ?? '').replace(/\n/g, '<br>')}</div>`;
  const aviso = c.adjuntos ? `<br>Trae ${c.adjuntos} ${c.adjuntos === 1 ? 'adjunto' : 'adjuntos'} que no se pudieron copiar.` : '';
  return `<div style="font-family:Arial,sans-serif;font-size:13px;color:#3D4238;background:#F6F7F2;border:1px solid #E6E7E0;border-radius:8px;padding:10px 12px;margin:0 0 16px">
Respuesta de <strong>${quien}</strong>${c.asunto ? ` · «${escapar(c.asunto)}»` : ''}.<br>
Para contestarle, respondé este correo (le llega directo) o mirala en el panel: <a href="${escapar(c.enlace)}">ver contacto</a>.${aviso}
</div>
${cuerpo}`;
}
