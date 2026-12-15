import { resolveNotificationNavigation, dashboardRouteForRole } from './notification-route.util';

describe('notification-route.util', () => {
  describe('dashboardRouteForRole', () => {
    it('super_admin -> /dashboard/admin (corrige le 404 de l\'ancien switch en dur)', () => {
      expect(dashboardRouteForRole('super_admin')).toBe('/dashboard/admin');
    });

    it('manager -> /dashboard/agency', () => {
      expect(dashboardRouteForRole('manager')).toBe('/dashboard/agency');
    });

    it('rôle inconnu/absent -> racine', () => {
      expect(dashboardRouteForRole(null)).toBe('/');
      expect(dashboardRouteForRole('inconnu')).toBe('/');
    });
  });

  describe('resolveNotificationNavigation', () => {
    it('notification liée à un planning + manager/collector -> /planning/detail/:id (personnel de l\'agence)', () => {
      const notif = { type: 'Planning' as const, target: { kind: 'planning' as const, id: 'p1' } };
      expect(resolveNotificationNavigation(notif, '/dashboard/agency', 'manager')).toEqual({
        commands: ['/planning/detail', 'p1'],
      });
      expect(resolveNotificationNavigation(notif, '/dashboard/collector', 'collector')).toEqual({
        commands: ['/planning/detail', 'p1'],
      });
    });

    it('notification liée à un planning + super_admin/municipality/client -> résumé en drawer (pas d\'accès à la page complète)', () => {
      const notif = { type: 'Planning' as const, target: { kind: 'planning' as const, id: 'p1' } };
      for (const role of ['super_admin', 'municipality', 'client']) {
        expect(resolveNotificationNavigation(notif, '/dashboard/admin', role)).toEqual({
          commands: [],
          openPlanningSummary: 'p1',
        });
      }
    });

    it('client + Subscribed -> /contrat (fusion Subscription -> Contrat, /subscription retirée)', () => {
      const notif = { type: 'Subscribed' as const, target: null };
      expect(resolveNotificationNavigation(notif, '/dashboard/client', 'client')).toEqual({
        commands: ['/contrat'],
      });
    });

    it('client + Contrat -> /contrat', () => {
      const notif = { type: 'Contrat' as const, target: null };
      expect(resolveNotificationNavigation(notif, '/dashboard/client', 'client')).toEqual({
        commands: ['/contrat'],
      });
    });

    it('manager + Retrait -> /dashboard/financial/withdrawals (onglet réel, pas /dashboard/agency/finance)', () => {
      const notif = { type: 'Retrait' as const, target: null };
      expect(resolveNotificationNavigation(notif, '/dashboard/agency', 'manager')).toEqual({
        commands: ['/dashboard/financial/withdrawals'],
      });
    });

    it('super_admin + Retrait -> onglet Demandes de retrait du dashboard admin', () => {
      const notif = { type: 'Retrait' as const, target: null };
      expect(resolveNotificationNavigation(notif, '/dashboard/admin', 'super_admin')).toEqual({
        commands: ['/dashboard/admin'],
        extras: { queryParams: { tab: 'withdrawals', source: 'notification' } },
      });
    });

    it('super_admin + AgencyAdd -> onglet Agences du dashboard admin', () => {
      const notif = { type: 'AgencyAdd' as const, target: null };
      expect(resolveNotificationNavigation(notif, '/dashboard/admin', 'super_admin')).toEqual({
        commands: ['/dashboard/admin'],
        extras: { queryParams: { tab: 'agencies', source: 'notification' } },
      });
    });

    it('super_admin + PaiementAgent -> /dashboard/financial/agent-payment', () => {
      const notif = { type: 'PaiementAgent' as const, target: null };
      expect(resolveNotificationNavigation(notif, '/dashboard/admin', 'super_admin')).toEqual({
        commands: ['/dashboard/financial/agent-payment'],
      });
    });

    it('manager + Signalement -> /dashboard/agency?tab=reports (mécanisme réel d\'onglet, pas un fragment mort)', () => {
      const notif = { type: 'Signalement' as const, target: null };
      expect(resolveNotificationNavigation(notif, '/dashboard/agency', 'manager')).toEqual({
        commands: ['/dashboard/agency'],
        extras: { queryParams: { tab: 'reports', source: 'notification' } },
      });
    });

    it('manager + Planning sans target -> /dashboard/agency?tab=schedules', () => {
      const notif = { type: 'Planning' as const, target: null };
      expect(resolveNotificationNavigation(notif, '/dashboard/agency', 'manager')).toEqual({
        commands: ['/dashboard/agency'],
        extras: { queryParams: { tab: 'schedules', source: 'notification' } },
      });
    });

    it('manager + Contrat -> /dashboard/financial/contracts (chantier "Contrats -> dashboard financier", onglet réel)', () => {
      const notif = { type: 'Contrat' as const, target: null };
      expect(resolveNotificationNavigation(notif, '/dashboard/agency', 'manager')).toEqual({
        commands: ['/dashboard/financial/contracts'],
      });
    });

    it('manager + Subscribed -> /dashboard/financial/clients (pas d\'onglet "abonnements" côté agence)', () => {
      const notif = { type: 'Subscribed' as const, target: null };
      expect(resolveNotificationNavigation(notif, '/dashboard/agency', 'manager')).toEqual({
        commands: ['/dashboard/financial/clients'],
      });
    });

    it('super_admin + Contrat -> /dashboard/financial/contracts (même onglet réel, sans dépendre du mécanisme ?tab= agence)', () => {
      const notif = { type: 'Contrat' as const, target: null };
      expect(resolveNotificationNavigation(notif, '/dashboard/admin', 'super_admin')).toEqual({
        commands: ['/dashboard/financial/contracts'],
      });
    });

    it('client + Retrait -> repli dashboard (pas la finance, réservée au staff)', () => {
      const notif = { type: 'Retrait' as const, target: null };
      const nav = resolveNotificationNavigation(notif, '/dashboard/client', 'client');
      expect(nav.commands).toEqual(['/dashboard/client']);
    });

    it("Signalement pour un rôle sans mécanisme d'onglet vérifié (municipality) -> repli dashboard nu", () => {
      const notif = { type: 'Signalement' as const, target: null };
      const nav = resolveNotificationNavigation(notif, '/dashboard/municipality', 'municipality');
      expect(nav.commands).toEqual(['/dashboard/municipality']);
      expect(nav.extras?.queryParams).toEqual({ source: 'notification' });
    });

    it("type sans onglet connu (Communication) pour un manager -> repli dashboard sans tab", () => {
      const notif = { type: 'Communication' as const, target: null };
      const nav = resolveNotificationNavigation(notif, '/dashboard/agency', 'manager');
      expect(nav.commands).toEqual(['/dashboard/agency']);
      expect(nav.extras?.queryParams).toEqual({ source: 'notification' });
    });

    it('super_admin corrigé vers /dashboard/admin (plus le bug /dashboard/super_admin)', () => {
      const notif = { type: 'Communication' as const, target: null };
      const nav = resolveNotificationNavigation(notif, '/dashboard/admin', 'super_admin');
      expect(nav.commands).toEqual(['/dashboard/admin']);
    });

    it('rôle/dashboardRoute absent -> repli racine, jamais un segment undefined', () => {
      const notif = { type: 'Communication' as const, target: null };
      expect(resolveNotificationNavigation(notif, '', null)).toEqual({ commands: ['/'] });
    });
  });
});
