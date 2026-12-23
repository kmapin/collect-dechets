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
  Planning: 'schedules',
  Zone: 'zones',
};

/** Pages dédiées du personnel d'agence, par type de notification. */
const MANAGER_PAGE_BY_TYPE: Record<string, string> = {
  Equipe: '/teams',
  DroitsAdministration: '/dashboard/agency/administration',
  DroitsFinance: '/dashboard/financial',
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
