import { AGENCY_DESCRIPTION_MAX, agencyDescriptionError, buildAgencyShareMessage } from './agency-description';

describe('agency-description', () => {
  it('accepte une description jusqu’à la limite', () => {
    expect(agencyDescriptionError('')).toBeNull();
    expect(agencyDescriptionError('a'.repeat(AGENCY_DESCRIPTION_MAX))).toBeNull();
  });

  it('refuse une description trop longue en indiquant la longueur', () => {
    const msg = agencyDescriptionError('a'.repeat(AGENCY_DESCRIPTION_MAX + 12));
    expect(msg).toContain(String(AGENCY_DESCRIPTION_MAX));
    expect(msg).toContain(String(AGENCY_DESCRIPTION_MAX + 12));
  });

  it('place le lien en premier dans le message de partage, sans description', () => {
    const url = 'https://zerodechets.sahelys.com/agencies/abc';
    const { text } = buildAgencyShareMessage('LA', url);
    expect(text.startsWith(url)).toBeTrue();
    expect(text).toContain('LA – agence de collecte');
    expect(text.length).toBeLessThan(160); // tient dans un SMS
  });
});
