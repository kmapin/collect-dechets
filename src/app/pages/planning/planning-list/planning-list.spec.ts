import { mondayOf, toIsoDay } from './planning-list';

describe('planning-list — calcul de la semaine', () => {
  it('toIsoDay formate une date locale en AAAA-MM-JJ', () => {
    expect(toIsoDay(new Date(2027, 0, 3))).toBe('2027-01-03');
  });

  it('mondayOf renvoie le lundi de la semaine, y compris un dimanche', () => {
    expect(toIsoDay(mondayOf(new Date(2026, 11, 30)))).toBe('2026-12-28'); // mercredi
    expect(toIsoDay(mondayOf(new Date(2027, 0, 3)))).toBe('2026-12-28');   // dimanche
    expect(toIsoDay(mondayOf(new Date(2026, 11, 28)))).toBe('2026-12-28'); // lundi
  });

  it('mondayOf remet l\'heure à minuit', () => {
    const m = mondayOf(new Date(2026, 11, 30, 17, 45));
    expect([m.getHours(), m.getMinutes()]).toEqual([0, 0]);
  });
});
