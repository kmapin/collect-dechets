import { licenseState, mapAgencyContact, mapAgencyLicense } from './agency.model';

describe('agency.model — licence et coordonnées (T08)', () => {
  const now = new Date('2026-12-21T10:00:00.000Z');

  it("calcule l'état de la licence", () => {
    expect(licenseState(null, now)).toBe('missing');
    expect(licenseState(mapAgencyLicense({ number: null }), now)).toBe('missing');
    expect(licenseState(mapAgencyLicense({ number: 'L1' }), now)).toBe('valid');
    expect(licenseState(mapAgencyLicense({ number: 'L1', expiresAt: '2026-12-01' }), now)).toBe('expired');
    expect(licenseState(mapAgencyLicense({ number: 'L1', expiresAt: '2027-01-10' }), now)).toBe('expiring');
    expect(licenseState(mapAgencyLicense({ number: 'L1', expiresAt: '2027-06-01' }), now)).toBe('valid');
  });

  it("normalise les données de l'API (dates AAAA-MM-JJ, champs absents à null)", () => {
    expect(mapAgencyLicense({ number: 'L1', issuedAt: '2026-01-01T00:00:00.000Z' }))
      .toEqual({ number: 'L1', issuedBy: null, issuedAt: '2026-01-01', expiresAt: null });
    expect(mapAgencyContact(undefined)).toEqual({ phone: null, email: null, website: null });
  });
});
