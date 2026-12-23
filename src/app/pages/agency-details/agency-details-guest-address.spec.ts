import { AgencyDetails } from './agency-details';

/**
 * Adresse du guest checkout (découpage dynamique) : ville et quartier obligatoires,
 * arrondissement/secteur seulement s'ils existent sous la ville (même règle que le backend).
 */
describe('AgencyDetails — adresse du guest checkout', () => {
  const desc = Object.getOwnPropertyDescriptor(AgencyDetails.prototype, 'isGuestAddressComplete')!;
  const complete = (guestAddress: any, missingLevels: string[] | null) =>
    desc.get!.call({ guestAddress, guestTerritory: missingLevels ? { missingLevels } : undefined });

  it('accepte une ville sans arrondissement ni secteur (quartier directement sous la ville)', () => {
    expect(complete({ city: 'Koudougou', neighborhood: 'Palogo' }, [])).toBeTrue();
  });

  it('refuse tant qu’un niveau existant sous la ville n’est pas choisi', () => {
    expect(complete({ city: 'Ouagadougou', neighborhood: '' }, ['arrondissement', 'quartier'])).toBeFalse();
  });

  it('exige toujours un quartier', () => {
    expect(complete({ city: 'Ouagadougou' }, [])).toBeFalse();
  });

  it('refuse tant que le découpage n’est pas affiché', () => {
    expect(complete({ city: 'Ouagadougou', neighborhood: 'Wemtenga' }, null)).toBeFalse();
  });
});
