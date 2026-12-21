import { Routes } from '@angular/router';
import { agencyStaffOnlyGuard, managerGuard } from '../../core/guards/auth.guard';

export const PLANNING_ROUTES: Routes = [
  {
    path: '',
    loadComponent: () =>
      import('./planning-layout/planning-layout').then(m => m.PlanningLayout),
    children: [
      {
        path: '',
        redirectTo: 'dashboard',
        pathMatch: 'full',
      },
      {
        path: 'dashboard',
        loadComponent: () =>
          import('./dashboard/planning-dashboard').then(m => m.PlanningDashboard),
        title: 'Planning – Tableau de bord',
      },
      {
        path: 'create',
        // Création et modification : manager uniquement, comme côté serveur (POST/PUT /api/planning).
        canActivate: [managerGuard],
        loadComponent: () =>
          import('./planning-create/planning-create').then(m => m.PlanningCreate),
        title: 'Planning – Nouveau planning',
      },
      {
        path: 'list',
        loadComponent: () =>
          import('./dashboard/planning-dashboard').then(m => m.PlanningDashboard),
        title: 'Planning – Liste des plannings',
      },
      {
        path: 'calendar',
        loadComponent: () =>
          import('./planning-calendar/planning-calendar').then(m => m.PlanningCalendarComponent),
        title: 'Planning – Calendrier',
      },
      {
        path: 'teams',
        loadComponent: () =>
          import('./dashboard/planning-dashboard').then(m => m.PlanningDashboard),
        title: 'Planning – Équipes',
      },
      {
        path: 'clients',
        loadComponent: () =>
          import('./dashboard/planning-dashboard').then(m => m.PlanningDashboard),
        title: 'Planning – Clients',
      },
      {
        path: 'zones',
        loadComponent: () =>
          import('./planning-zones/planning-zones').then(m => m.PlanningZones),
        title: 'Planning – Zones couvertes',
      },
      {
        path: 'sectors',
        loadComponent: () =>
          import('./dashboard/planning-dashboard').then(m => m.PlanningDashboard),
        title: 'Planning – Secteurs',
      },
      {
        path: 'reports',
        loadComponent: () =>
          import('./dashboard/planning-dashboard').then(m => m.PlanningDashboard),
        title: 'Planning – Rapports',
      },
      {
        path: 'settings',
        loadComponent: () =>
          import('./dashboard/planning-dashboard').then(m => m.PlanningDashboard),
        title: 'Planning – Paramètres',
      },
      {
        path: 'detail/:id',
        canActivate: [agencyStaffOnlyGuard],
        loadComponent: () =>
          import('./planning-detail/planning-detail').then(m => m.PlanningDetailComponent),
        title: 'Planning – Détail',
      },
      {
        path: '**',
        redirectTo: 'dashboard',
      },
    ],
  },
];
