import { couleurAvatar, initiales } from './avatar.util';

describe('avatar.util', () => {
  it('initiales : deux premières lettres des deux premiers mots', () => {
    expect(initiales('awa traoré diallo')).toBe('AT');
    expect(initiales('  Issa ')).toBe('I');
    expect(initiales('')).toBe('?');
    expect(initiales(null)).toBe('?');
  });

  it('couleurAvatar : stable pour un même nom', () => {
    expect(couleurAvatar('Awa Traoré')).toBe(couleurAvatar('Awa Traoré'));
    expect(couleurAvatar('')).toMatch(/^#[0-9a-f]{6}$/);
  });
});
