import { Agencies } from './agencies';

// Helpers de présentation purs : testés sans TestBed (aucune dépendance utilisée).
function make(): Agencies {
  return Object.create(Agencies.prototype) as Agencies;
}

describe('Agencies — présentation des cartes', () => {
  it("formatAddress n'affiche que les niveaux renseignés, sans « - »", () => {
    const c = make();
    expect(c.formatAddress({ address: { city: 'Koudougou', sector: 'Secteur 1', neighborhood: '' } } as any))
      .toBe('Secteur 1, Koudougou');
    expect(c.formatAddress({ address: { city: 'Ouagadougou', sector: '-', neighborhood: 'Wemtenga' } } as any))
      .toBe('Wemtenga, Ouagadougou');
    expect(c.formatAddress({ address: {} } as any)).toBe('');
    expect(c.formatAddress({} as any)).toBe('');
  });

  it('starIcons renvoie 5 étoiles pleines / demi / vides', () => {
    const c = make();
    expect(c.starIcons(4.5)).toEqual(['star', 'star', 'star', 'star', 'star_half']);
    expect(c.starIcons(3)).toEqual(['star', 'star', 'star', 'star_border', 'star_border']);
    expect(c.starIcons(null)).toEqual(Array(5).fill('star_border'));
    expect(c.starIcons(9)).toEqual(Array(5).fill('star'));
  });

  it("isSubscribed reconnaît l'agence de l'abonné ou du manager", () => {
    const c = make();
    c.currentUser = { subscribedAgencyId: 'a1' };
    expect(c.isSubscribed({ _id: 'a1' } as any)).toBeTrue();
    expect(c.isSubscribed({ _id: 'a2' } as any)).toBeFalse();
    c.currentUser = null;
    expect(c.isSubscribed({ _id: 'a1' } as any)).toBeFalse();
  });

  it('plural accorde le libellé', () => {
    const c = make();
    expect(c.plural(1, 'agence trouvée', 'agences trouvées')).toBe('1 agence trouvée');
    expect(c.plural(5, 'agence trouvée', 'agences trouvées')).toBe('5 agences trouvées');
  });
});
