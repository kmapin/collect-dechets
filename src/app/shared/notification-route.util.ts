import { NavigationExtras } from '@angular/router';
import { NotificationItem } from '../models/notification.model';

export interface NotificationNavigation {
  commands: any[];
  extras?: NavigationExtras;
  openPlanningSummary?: string;
}

export const PLANNING_DETAIL_ROLES = new Set(['manager', 'collector']);

const DASHBOARD_ROUTE_BY_ROLE: Record<string, string> = {
  client: '/dashboard/client',
  manager: '/dashboard/agency',
  collector: '/dashboard/collector',
  municipality: '/dashboard/municipality',
  super_admin: '/dashboard/admin',
};

export function dashboardRouteForRole(role: string | null | undefined): string {
  return (role && DASHBOARD_ROUTE_BY_ROLE[role]) || '/';
}

// Libellé du premier maillon du fil d'Ariane (app-breadcrumb) — 'Dashboard agence' est le
// seul libellé explicitement demandé (espace agence) ; les autres rôles ont un intitulé
// générique pour les pages partagées (ex. notification-settings, module finance) qu'ils
// peuvent aussi atteindre.
const DASHBOARD_LABEL_BY_ROLE: Record<string, string> = {
  client: 'Tableau de bord',
  manager: 'Dashboard agence',
  collector: 'Tableau de bord',
  municipality: 'Tableau de bord',
  super_admin: 'Tableau de bord',
};

export function dashboardLabelForRole(role: string | null | undefined): string {
  return (role && DASHBOARD_LABEL_BY_ROLE[role]) || 'Accueil';
}

const AGENCY_TAB_BY_TYPE: Record<string, string> = {
  Signalement: 'reports',
  Zone: 'zones',
};

/** Pages dédiées du personnel d'agence, par type de notification. */
const MANAGER_PAGE_BY_TYPE: Record<string, string> = {
  Planning: '/planning/list',
  Equipe: '/teams',
  DroitsAdministration: '/dashboard/agency/administration',
  DroitsFinance: '/dashboard/financial',
  StatutAgence: '/dashboard/agency',
};

/** Onglets du tableau de bord super admin, par type de notification. */
const ADMIN_TAB_BY_TYPE: Record<string, string> = {
  Retrait: 'withdrawals',
  AgencyAdd: 'agencies',
  Signalement: 'incidents',
};

/**
 * Lien fixé par le serveur (voir notification.service.js::safeInternalLink côté
 * backend) : seul un chemin interne du front est suivi, jamais une URL externe.
 */
function navigationFromLink(link: string | null | undefined): NotificationNavigation | null {
  if (typeof link !== 'string') return null;
  const value = link.trim();
  if (!value.startsWith('/') || value.startsWith('//') || value.includes('\\')) return null;
  const [path, query = ''] = value.split('?');
  const queryParams: Record<string, string> = {};
  new URLSearchParams(query).forEach((v, k) => (queryParams[k] = v));
  return Object.keys(queryParams).length ? { commands: [path], extras: { queryParams } } : { commands: [path] };
}

/** Barre d'onglets commune aux tableaux de bord (admin, agence, client, mairie). */
const DASHBOARD_TABS_SELECTOR = '.tabs-navigation';

/**
 * Après une navigation issue d'une notification qui ouvre un onglet de tableau de bord,
 * fait défiler la page jusqu'à la barre d'onglets : la section concernée est alors
 * visible au lieu de rester sous les raccourcis et les indicateurs du haut de page.
 * Fonctionne aussi quand l'URL ne change pas (déjà sur le bon onglet). Attend que la
 * barre soit rendue (chargement asynchrone) pendant au plus `timeoutMs`.
 */
export function scrollToNotificationSection(
  nav: NotificationNavigation,
  doc: Document = document,
  timeoutMs = 3000,
): void {
  const tab = nav.extras?.queryParams?.['tab'];
  if (!tab) return;
  const start = Date.now();
  const attempt = () => {
    const target = doc.querySelector<HTMLElement>(DASHBOARD_TABS_SELECTOR);
    if (!target) {
      if (Date.now() - start < timeoutMs) setTimeout(attempt, 100);
      return;
    }
    // URL inchangée (?tab= déjà présent) mais onglet changé à la main entre-temps : le
    // tableau de bord ne réagit pas, on active donc l'onglet visé directement.
    const tabBtn = target.querySelector<HTMLElement>(`[data-tab="${CSS.escape(String(tab))}"]`);
    if (tabBtn && !tabBtn.classList.contains('active')) tabBtn.click();
    const view = doc.defaultView;
    if (!view) return;
    // L'en-tête est collant (position: sticky) : on décale pour ne pas masquer la barre.
    const headerHeight = doc.querySelector<HTMLElement>('app-header .navbar')?.offsetHeight ?? 0;
    const top = target.getBoundingClientRect().top + view.scrollY - headerHeight - 12;
    view.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
  };
  setTimeout(attempt, 50);
}

export function resolveNotificationNavigation(
  notif: Pick<NotificationItem, 'type' | 'target'> & Partial<Pick<NotificationItem, 'link'>>,
  dashboardRoute: string,
  role: string | null | undefined,
): NotificationNavigation {
  const viaLink = navigationFromLink(notif.link);
  if (viaLink) return viaLink;

  if (notif.target?.kind === 'planning' && notif.target.id) {
    if (role && PLANNING_DETAIL_ROLES.has(role)) {
      return { commands: ['/planning/detail', notif.target.id] };
    }
    return { commands: [], openPlanningSummary: notif.target.id };
  }

  if (role === 'client') {
    // Fusion Subscription -> Contrat : /subscription retirée (page dédiée fusionnée dans
    // /contrat) — type:'Subscribed' (texte utilisateur inchangé côté notification) route
    // désormais directement vers /contrat, comme type:'Contrat'. Les redevances se
    // règlent aussi depuis la page du contrat.
    if (
      notif.type === 'Subscribed' || notif.type === 'Contrat' || notif.type === 'Redevance'
      || notif.target?.kind === 'contrat' || notif.target?.kind === 'redevance'
    ) {
      return { commands: ['/contrat'] };
    }
  }

  if (role === 'super_admin') {
    if (ADMIN_TAB_BY_TYPE[notif.type]) {
      return {
        commands: ['/dashboard/admin'],
        extras: { queryParams: { tab: ADMIN_TAB_BY_TYPE[notif.type], source: 'notification' } },
      };
    }
    // Un super admin ne reçoit des communications que pour les messages du formulaire
    // de contact (il est l'émetteur des autres) — y compris les anciennes, sans lien.
    if (notif.type === 'Communication') return { commands: ['/dashboard/admin/contact-messages'] };
  }

  if (role === 'manager' || role === 'super_admin') {
    if (role === 'manager' && notif.type === 'Retrait') {
      return { commands: ['/dashboard/financial/withdrawals'] };
    }
    if (notif.type === 'PaiementAgent') return { commands: ['/dashboard/financial/agent-payment'] };
    if (notif.type === 'Contrat') return { commands: ['/dashboard/financial/contracts'] };
  }

  if (role === 'manager') {
    if (MANAGER_PAGE_BY_TYPE[notif.type]) return { commands: [MANAGER_PAGE_BY_TYPE[notif.type]] };
    if (dashboardRoute === '/dashboard/agency' && AGENCY_TAB_BY_TYPE[notif.type]) {
      return {
        commands: [dashboardRoute],
        extras: { queryParams: { tab: AGENCY_TAB_BY_TYPE[notif.type], source: 'notification' } },
      };
    }
  }

  if ((role === 'manager' || role === 'super_admin') && notif.type === 'Subscribed') {
    return { commands: ['/dashboard/financial/clients'] };
  }

  // Communications (directives de la mairie ou du super admin, audit de conformité) :
  // aucun écran dédié, le texte complet se lit dans la boîte de réception.
  if (notif.type === 'Communication' && role && role !== 'super_admin') {
    return { commands: ['/notifications'] };
  }

  if (!dashboardRoute) {
    return { commands: ['/'] };
  }
  return { commands: [dashboardRoute], extras: { queryParams: { source: 'notification' } } };
}
