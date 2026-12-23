import { AdminDashboard } from './admin-dashboard';

/** Vue d'ensemble : alertes récentes (signalements bruts, createdAt) et total des déchets. */
describe('AdminDashboard — vue d’ensemble', () => {
  const proto = AdminDashboard.prototype as any;
  const ctx: any = {};
  for (const m of ['getRecentIncidents', 'incidentDate', 'incidentTime', 'timeAgo']) ctx[m] = proto[m].bind(ctx);

  it('trie les alertes récentes sur createdAt (format renvoyé par l’API)', () => {
    ctx.incidents = [
      { _id: 'a', createdAt: '2026-12-01T10:00:00Z' },
      { _id: 'b', createdAt: '2026-12-20T10:00:00Z' },
      { _id: 'c', date: '2026-12-10T10:00:00Z' }, // ancien format
      { _id: 'd' },
    ];
    expect(ctx.getRecentIncidents().map((i: any) => i._id)).toEqual(['b', 'c', 'a', 'd']);
    expect(ctx.incidentDate(ctx.incidents[0])).toBe('2026-12-01T10:00:00Z');
  });

  it('affiche un temps relatif lisible', () => {
    const now = Date.now();
    expect(ctx.timeAgo(new Date(now - 5 * 60000))).toBe('il y a 5 min');
    expect(ctx.timeAgo(new Date(now - 3 * 3600000))).toBe('il y a 3 h');
    expect(ctx.timeAgo(new Date(now - 26 * 3600000))).toBe('hier');
    expect(ctx.timeAgo(null)).toBe('');
  });

  it('calcule le total collecté', () => {
    const total = Object.getOwnPropertyDescriptor(proto, 'wasteTotal')!.get!.call({
      wasteStatistics: [{ quantity: 6 }, { quantity: 1 }, { quantity: 0 }],
    });
    expect(total).toBe(7);
  });
});
