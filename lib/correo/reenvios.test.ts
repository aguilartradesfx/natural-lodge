import { describe, expect, it } from 'vitest';
import { esReenvioOta } from './reenvios';

describe('esReenvioOta', () => {
  it('reconoce los correos de reenvío de Booking, Expedia y Agoda', () => {
    expect(esReenvioOta('jdoe.123456@guest.booking.com')).toBe('Booking.com');
    expect(esReenvioOta('ABC123@M.ExpediaPartnerCentral.com')).toBe('Expedia');
    expect(esReenvioOta('x@reply.expediapartnercentral.com')).toBe('Expedia');
    expect(esReenvioOta('guest@agoda-messaging.com')).toBe('Agoda');
  });

  it('un correo normal no es de reenvío', () => {
    expect(esReenvioOta('ana@gmail.com')).toBeNull();
    expect(esReenvioOta('reservas@booking.com.mx')).toBeNull();
    expect(esReenvioOta('ana@notexpediapartnercentral.com')).toBeNull();
    expect(esReenvioOta(null)).toBeNull();
    expect(esReenvioOta('')).toBeNull();
  });
});
