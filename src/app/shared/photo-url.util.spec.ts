import { resolvePhotoUrl, resolvePhotoUrls } from './photo-url.util';

describe('resolvePhotoUrl (T47)', () => {
  it('préfixe les fichiers envoyés par l\'adresse du serveur', () => {
    expect(resolvePhotoUrl('/uploads/123-abc.jpg', 'https://api.exemple.test/')).toBe('https://api.exemple.test/uploads/123-abc.jpg');
  });
  it('garde les adresses https et ignore le reste', () => {
    expect(resolvePhotoUrl('https://cdn.exemple.test/a.png')).toBe('https://cdn.exemple.test/a.png');
    expect(resolvePhotoUrl('javascript:alert(1)')).toBeNull();
    expect(resolvePhotoUrl('/uploads/../secret')).toBeNull();
    expect(resolvePhotoUrls(['http://x.test/a.jpg', 'https://y.test/b.jpg', null])).toEqual(['https://y.test/b.jpg']);
  });
});
