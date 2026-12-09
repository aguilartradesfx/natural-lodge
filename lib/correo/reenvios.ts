// Correos de reenvío de las agencias en línea: Booking.com, Expedia y Agoda no dan el correo
// real del huésped sino un alias que reenvían. Solo lo entregan si quien escribe está
// registrado en su extranet; si no, rebota, y muchos rebotes dañan el dominio de envío.
// Lógica pura.

const REENVIOS: [RegExp, string][] = [
  [/(^|\.)guest\.booking\.com$/, 'Booking.com'],
  [/(^|\.)expediapartnercentral\.com$/, 'Expedia'],
  [/(^|\.)agoda-messaging\.com$/, 'Agoda'],
];

/** 'Booking.com', 'Expedia' o 'Agoda' si el correo es un alias de reenvío; si no, null. */
export function esReenvioOta(email: string | null | undefined): string | null {
  const dominio = String(email ?? '').trim().toLowerCase().split('@')[1];
  if (!dominio) return null;
  return REENVIOS.find(([re]) => re.test(dominio))?.[1] ?? null;
}
