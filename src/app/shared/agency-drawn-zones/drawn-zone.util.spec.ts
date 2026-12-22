import { contourSeCroise, nomDisponible, problemeContour } from './drawn-zone.util';

describe('drawn-zone.util (T12)', () => {
  const carre = [
    { lat: 12.36, lng: -1.54 }, { lat: 12.36, lng: -1.53 },
    { lat: 12.37, lng: -1.53 }, { lat: 12.37, lng: -1.54 },
  ];

  it('accepte un contour simple', () => {
    expect(problemeContour(carre)).toBeNull();
    expect(contourSeCroise(carre)).toBeFalse();
  });

  it('refuse trop peu de points, un contour croisé ou des points alignés', () => {
    expect(problemeContour(carre.slice(0, 2))).toContain('au moins 3');
    expect(problemeContour([carre[0], carre[2], carre[1], carre[3]])).toContain('se croise');
    expect(problemeContour([{ lat: 0, lng: 0 }, { lat: 1, lng: 1 }, { lat: 2, lng: 2 }])).toContain('alignés');
  });

  it('propose un nom libre', () => {
    expect(nomDisponible([])).toBe('Zone 1');
    expect(nomDisponible(['Centre', 'Zone 3'])).toBe('Zone 4');
    expect(nomDisponible(['zone 2'])).toBe('Zone 3');
  });
});
