export interface PlanningTeamsNavItem {
  route: string;
  label: string;
  icon: string;
  exact?: boolean;
}

export const PLANNING_NAV_ITEMS: PlanningTeamsNavItem[] = [
  { route: '/planning/dashboard', label: 'Tableau de bord', icon: 'dashboard', exact: true },
  { route: '/planning/calendar', label: 'Calendrier', icon: 'calendar_month' },
  { route: '/planning/list', label: 'Plannings', icon: 'schedule' },
];

export const TEAMS_NAV_ITEMS: PlanningTeamsNavItem[] = [
  { route: '/teams/dashboard', label: 'Supervision', icon: 'dashboard', exact: true },
  { route: '/teams/list', label: 'Équipes', icon: 'groups' },
  { route: '/teams/availability', label: 'Disponibilités', icon: 'calendar_view_week' },
];
