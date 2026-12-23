/**
 * Présentation de la messagerie (agence ↔ client), partagée par agency-dashboard et
 * client-dashboard. Styles associés : shared/styles/_messaging.scss (classes msg-).
 */

const AVATAR_COLORS = ['#6366f1', '#0ea5e9', '#14b8a6', '#f59e0b', '#ec4899', '#8b5cf6', '#22c55e', '#ef4444'];

export function normalizeChatSearch(v: string | null | undefined): string {
  return (v || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
}

/** Initiales d'un nom (« Youssef SOUDRE » → « YS », « Agence Ouaga Propre » → « AO »). */
export function chatInitials(name: string | null | undefined): string {
  const parts = (name || '').trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? '') + (parts[1]?.[0] ?? '')).toUpperCase() || '?';
}

/** Couleur d'avatar stable pour un identifiant. */
export function chatAvatarColor(id: string | null | undefined): string {
  let h = 0;
  for (const ch of String(id ?? '')) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return AVATAR_COLORS[h % AVATAR_COLORS.length];
}

export function chatMessageDate(m: any): string | null {
  return m?.timestamp ?? m?.createdAt ?? null;
}

function sameDay(a: Date, b: Date): boolean {
  return a.toDateString() === b.toDateString();
}

function yesterdayOf(now: Date): Date {
  const y = new Date(now);
  y.setDate(now.getDate() - 1);
  return y;
}

/** Date d'une discussion dans la liste : heure si aujourd'hui, « Hier », sinon date courte. */
export function chatListDate(value: string | Date | null | undefined, now = new Date()): string {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  if (sameDay(d, now)) return d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  if (sameDay(d, yesterdayOf(now))) return 'Hier';
  return d.toLocaleDateString('fr-FR', { day: '2-digit', month: 'short' });
}

/** Libellé du séparateur de jour avant le message `index` (null si même jour que le précédent). */
export function chatDaySeparator(messages: any[] | null | undefined, index: number, now = new Date()): string | null {
  const list = messages || [];
  const cur = chatMessageDate(list[index]);
  if (!cur) return null;
  const d = new Date(cur);
  if (Number.isNaN(d.getTime())) return null;
  const prev = index > 0 ? chatMessageDate(list[index - 1]) : null;
  if (prev && sameDay(new Date(prev), d)) return null;
  if (sameDay(d, now)) return "Aujourd'hui";
  if (sameDay(d, yesterdayOf(now))) return 'Hier';
  return d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
}

/** Aperçu du dernier message d'une discussion (« Vous : … » si envoyé par soi). */
export function chatPreview(conv: any, selfId: string | null | undefined): string {
  const m = conv?.lastMessage;
  if (!m?.content) return 'Aucun message';
  return (String(m.sender) === String(selfId) ? 'Vous : ' : '') + m.content;
}
