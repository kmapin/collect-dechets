import { localIsoDay } from './team-availability';

describe('localIsoDay', () => {
  it('formate la date locale en AAAA-MM-JJ', () => {
    expect(localIsoDay(new Date(2026, 11, 30, 10, 0))).toBe('2026-12-30');
    expect(localIsoDay(new Date(2027, 0, 3))).toBe('2027-01-03');
  });

  it('garde le jour local juste après minuit (pas de décalage UTC)', () => {
    expect(localIsoDay(new Date(2026, 11, 30, 0, 5))).toBe('2026-12-30');
  });
});
