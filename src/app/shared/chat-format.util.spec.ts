import {
  chatAvatarColor, chatDaySeparator, chatInitials, chatListDate, chatPreview, normalizeChatSearch,
} from './chat-format.util';

describe('chat-format.util (messagerie agence ↔ client)', () => {
  const NOW = new Date(2026, 11, 23, 15, 0);

  it('initiales d’un client ou d’une agence', () => {
    expect(chatInitials('Youssef SOUDRE')).toBe('YS');
    expect(chatInitials('Agence Ouaga Propre')).toBe('AO');
    expect(chatInitials('')).toBe('?');
  });

  it('couleur d’avatar stable par identifiant', () => {
    expect(chatAvatarColor('abc')).toBe(chatAvatarColor('abc'));
    expect(chatAvatarColor('abc')).toMatch(/^#[0-9a-f]{6}$/);
  });

  it('date de la liste : heure aujourd’hui, « Hier », sinon date courte', () => {
    expect(chatListDate(new Date(2026, 11, 23, 9, 5), NOW)).toBe('09:05');
    expect(chatListDate(new Date(2026, 11, 22, 9, 5), NOW)).toBe('Hier');
    expect(chatListDate(new Date(2026, 10, 2), NOW)).toContain('02');
    expect(chatListDate(null, NOW)).toBe('');
  });

  it('séparateur de jour uniquement au premier message de chaque journée', () => {
    const msgs = [
      { timestamp: new Date(2026, 11, 22, 10).toISOString() },
      { timestamp: new Date(2026, 11, 22, 11).toISOString() },
      { createdAt: new Date(2026, 11, 23, 8).toISOString() },
    ];
    expect(chatDaySeparator(msgs, 0, NOW)).toBe('Hier');
    expect(chatDaySeparator(msgs, 1, NOW)).toBeNull();
    expect(chatDaySeparator(msgs, 2, NOW)).toBe("Aujourd'hui");
  });

  it('aperçu « Vous : » pour ses propres messages', () => {
    expect(chatPreview({ lastMessage: { sender: 'me', content: 'Bonjour' } }, 'me')).toBe('Vous : Bonjour');
    expect(chatPreview({ lastMessage: { sender: 'x', content: 'Salut' } }, 'me')).toBe('Salut');
    expect(chatPreview({}, 'me')).toBe('Aucun message');
  });

  it('recherche insensible aux accents et à la casse', () => {
    expect(normalizeChatSearch('  Agence Écolo ')).toBe('agence ecolo');
  });
});
