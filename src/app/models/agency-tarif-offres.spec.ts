import { tarifWasteTypesLabel, tarifFrequencyLabel } from './agency.model';

describe('Offres : libellés des types de déchets et de la fréquence (T66)', () => {
  it('liste les types de déchets, ménagers par défaut', () => {
    expect(tarifWasteTypesLabel(['menagers', 'recyclables'])).toBe('Ménagers, Recyclables');
    expect(tarifWasteTypesLabel([])).toBe('Ménagers');
    expect(tarifWasteTypesLabel(undefined)).toBe('Ménagers');
  });

  it('traduit la fréquence, vide si non précisée', () => {
    expect(tarifFrequencyLabel('weekly')).toBe('Hebdomadaire');
    expect(tarifFrequencyLabel(null)).toBe('');
  });
});
