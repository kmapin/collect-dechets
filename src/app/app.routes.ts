import { inject } from "@angular/core";
import { Router, Routes } from "@angular/router";

/** Redirection vers un onglet de l'espace client (query param conservé). */
const toClientTab = (tab: string) => () =>
  inject(Router).createUrlTree(["/dashboard/client"], { queryParams: { tab } });
import { adminGuard, adminOrManagerGuard, authGuard, clientGuard, collectorGuard, municipalityGuard, guestGuard, planningModuleGuard, roleGuard } from './core/guards/auth.guard';
import { UserRole } from './models/user.model';
import { feeConfigAdminGuard } from './core/guards/fee-config-admin.guard';

export const routes: Routes = [
  {
    path: "",
    loadComponent: () => import("./pages/home/home").then((c) => c.Home),
  },

  {
    path: "indisponible",
    loadComponent: () =>
      import("./pages/service-unavailable/service-unavailable").then(
        (c) => c.ServiceUnavailable,
      ),
  },

  {
    path: "agencies",
    loadComponent: () =>
      import("./pages/agencies/agencies").then((c) => c.Agencies),
  },

  {
    path: "agencies/:id",
    loadComponent: () =>
      import("./pages/agency-details/agency-details").then(
        (c) => c.AgencyDetails,
      ),
  },

  {
    path: "waste-types",
    loadComponent: () =>
      import("./pages/waste-types/waste-types").then((c) => c.WasteTypes),
  },

  {
    path: "faq",
    loadComponent: () => import("./pages/faq/faq").then((c) => c.Faq),
  },

  {
    canActivate: [guestGuard],
    path: "login",
    loadComponent: () =>
      import("./pages/auth/login/login").then((c) => c.Login),
  },

  {
    path: "register",
    loadComponent: () =>
      import("./pages/auth/register/register").then((c) => c.Register),
  },

  {
    path: "forgot-password",
    loadComponent: () =>
      import("./pages/auth/forgot-password/forgot-password").then(
        (c) => c.ForgotPassword,
      ),
  },

  {
    path: "about",
    loadComponent: () => import("./pages/about/about").then((c) => c.About),
  },

  {
    path: "contact",
    loadComponent: () =>
      import("./pages/contact/contact").then((c) => c.Contact),
  },

  {
    path: "help",
    loadComponent: () => import("./pages/help/help").then((c) => c.Help),
  },

  {
    path: "privacy",
    loadComponent: () =>
      import("./pages/privacy/privacy").then((c) => c.Privacy),
  },

  {
    path: "terms",
    loadComponent: () => import("./pages/terms/terms").then((c) => c.Terms),
  },

  // Lien « se désinscrire » des e-mails de la lettre d'information.
  {
    path: "newsletter/desinscription",
    loadComponent: () =>
      import("./pages/newsletter-unsubscribe/newsletter-unsubscribe").then((c) => c.NewsletterUnsubscribe),
  },

  {
    canActivate: [authGuard],
    path: "profile",
    loadComponent: () =>
      import("./pages/profile/profile").then((c) => c.Profile),
  },

  {
    // Fusion Subscription -> Contrat : la page dédiée a été retirée (doublon quasi
    // complet de /contrat une fois les deux domaines fusionnés — voir /contrat pour
    // le paiement/renouvellement). Route conservée en redirection pour ne pas casser
    // les anciens liens (notifications, marque-pages, navigation existante).
    path: "subscription",
    redirectTo: "contrat",
  },

  {
    canActivate: [authGuard],
    path: "contrat",
    loadComponent: () =>
      import("./pages/contrat/contrat").then((c) => c.ContratPage),
  },

  // Anciennes pages factices (liste codée en dur / formulaire jamais branché) : redirigées
  // vers les onglets réels de l'espace client pour ne pas casser d'éventuels anciens liens.
  {
    path: "schedule",
    redirectTo: toClientTab("collectes"),
  },

  {
    path: "report",
    redirectTo: toClientTab("signalements"),
  },

  // ================= MODULE PLANNING =================

  {
    canActivate: [planningModuleGuard],
    path: 'planning',
    loadChildren: () =>
      import('./pages/planning/planning.routes').then(m => m.PLANNING_ROUTES),
  },


  // ================= MODULE PLANNING =================

  {
    canActivate: [roleGuard(UserRole.SUPER_ADMIN)],
    path: 'territorial',
    loadChildren: () =>
      import('./pages/decoupage-territorial/decoupage-territorial.routes').then(m => m.DECOUPAGE_TERRITORIAL_ROUTES),
  },

  // ================= MODULE ÉQUIPES =================

  {
    canActivate: [adminOrManagerGuard],
    path: 'teams',
    loadChildren: () =>
      import('./pages/teams/teams.routes').then(m => m.TEAMS_ROUTES),
  },

  // ================= DASHBOARDS =================

  {
    canActivate: [clientGuard],
    path: "dashboard/client",
    loadComponent: () =>
      import("./pages/dashboards/client-dashboard/client-dashboard").then(
        (c) => c.ClientDashboard,
      ),
  },

  {
    canActivate: [adminOrManagerGuard],
    path: "dashboard/agency",
    loadComponent: () =>
      import("./pages/dashboards/agency-dashboard/agency-dashboard").then(
        (c) => c.AgencyDashboard,
      ),
  },

  {
    canActivate: [adminOrManagerGuard],
    path: "dashboard/agency/clients/:id/historique",
    loadComponent: () =>
      import("./pages/dashboards/agency-dashboard/client-history/client-history").then(
        (c) => c.ClientHistory,
      ),
  },

  {
    canActivate: [adminOrManagerGuard],
    path: "dashboard/agency/collectes/historique",
    loadComponent: () =>
      import("./pages/dashboards/agency-dashboard/collecte-history/collecte-history").then(
        (c) => c.CollecteHistory,
      ),
  },

  {
    canActivate: [adminOrManagerGuard],
    path: "dashboard/agency/finance",
    loadComponent: () =>
      import("./pages/dashboards/agency-finance/agency-finance").then(
        (c) => c.AgencyFinance,
      ),
  },

  // Sous-module routé Administration (employés / rôles & accès) — même pattern que
  // dashboard/financial ci-dessous : aucun guard au niveau du montage, la protection
  // est posée à l'intérieur d'administration.routes.ts, par sous-page (comme
  // financePermissionGuard pour le module finance — plus de garde sur le shell lui-même,
  // voir administration.routes.ts pour le détail et pourquoi).
  {
    path: "dashboard/agency/administration",
    loadChildren: () =>
      import(
        "./pages/dashboards/agency-dashboard/agency-administration/administration.routes"
      ).then((m) => m.ADMINISTRATION_ROUTES),
  },

  {
    canActivate: [adminOrManagerGuard],
    path: "notification-settings",
    loadComponent: () =>
      import("./pages/notification-settings/notification-settings").then(
        (c) => c.NotificationSettingsComponent,
      ),
  },

  {
    canActivate: [authGuard],
    path: "notifications",
    loadComponent: () =>
      import("./pages/notifications/notifications").then(
        (c) => c.NotificationsComponent,
      ),
  },

  {
    canActivate: [feeConfigAdminGuard],
    path: "fee-config-settings",
    loadComponent: () =>
      import("./pages/fee-config-settings/fee-config-settings").then(
        (c) => c.FeeConfigSettingsComponent,
      ),
  },


  {
    path: "dashboard/financial",
    loadChildren: () =>
      import("./pages/dashboards/financial-dashboard/financial-dashboard.routes").then(
        (m) => m.FINANCIAL_DASHBOARD_ROUTES,
      ),
  },

  {
    canActivate: [collectorGuard],
    path: "dashboard/collector",
    loadComponent: () =>
      import("./pages/dashboards/collector-dashboard/collector-dashboard").then(
        (c) => c.CollectorDashboard,
      ),
  },

  {
    canActivate: [municipalityGuard],
    path: "dashboard/municipality",
    loadComponent: () =>
      import("./pages/dashboards/municipality-dashboard/municipality-dashboard").then(
        (c) => c.MunicipalityDashboard,
      ),
  },

  {
    canActivate: [adminGuard],
    path: "dashboard/admin",
    loadComponent: () =>
      import("./pages/dashboards/admin-dashboard/admin-dashboard").then(
        (c) => c.AdminDashboard,
      ),
  },

  // Pendant plateforme entière de dashboard/agency/administration — personnel = managers de
  // toutes agences. Deux onglets séparés (finance / administration-permissions), même
  // scission que côté agence — voir admin-roles-access.routes.ts.
  {
    canActivate: [adminGuard],
    path: "dashboard/admin/roles-access",
    loadChildren: () =>
      import("./pages/dashboards/admin-dashboard/features/roles-access/admin-roles-access.routes").then(
        (m) => m.ADMIN_ROLES_ACCESS_ROUTES,
      ),
  },

  // T78 — référentiel des types de déchets et consignes de tri (page publique /waste-types).
  {
    canActivate: [adminGuard],
    path: "dashboard/admin/waste-types",
    loadComponent: () =>
      import("./pages/dashboards/admin-dashboard/features/waste-reference/admin-waste-reference").then(
        (c) => c.AdminWasteReference,
      ),
  },

  // T80 — messages reçus par le formulaire de contact public.
  {
    canActivate: [adminGuard],
    path: "dashboard/admin/contact-messages",
    loadComponent: () =>
      import("./pages/dashboards/admin-dashboard/features/contact-messages/admin-contact-messages").then(
        (c) => c.AdminContactMessages,
      ),
  },

  // Inscrits à la lettre d'information (formulaire du pied de page).
  {
    canActivate: [adminGuard],
    path: "dashboard/admin/newsletter",
    loadComponent: () =>
      import("./pages/dashboards/admin-dashboard/features/newsletter/admin-newsletter").then(
        (c) => c.AdminNewsletter,
      ),
  },

  {
    canActivate: [adminGuard],
    path: "quartiers",
    loadComponent: () =>
      import("./pages/quartiers-management/quartiers-management").then(
        (c) => c.QuartiersManagementComponent,
      ),
  },

  {
    canActivate: [clientGuard],
    path: "service-locations",
    loadComponent: () =>
      import("./pages/service-locations/service-locations").then(
        (c) => c.ServiceLocationsComponent,
      ),
  },

  // ================= AUTRES =================

  {
    canActivate: [adminOrManagerGuard],
    path: "edit-agency/:id",
    loadComponent: () =>
      import("./pages/auth/register/register").then((c) => c.Register),
  },

  {
    canActivate: [authGuard],
    path: "chat",
    loadComponent: () => import("./pages/chat/chat").then((c) => c.Chat),
  },

  { path: "**", redirectTo: "" },
];
