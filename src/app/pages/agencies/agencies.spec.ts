import { Agencies } from './agencies';

// Helpers de la page (la carte elle-même est testée dans shared/agency-card).
function make(): Agencies {
  return Object.create(Agencies.prototype) as Agencies;
}

describe('Agencies — page annuaire', () => {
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
