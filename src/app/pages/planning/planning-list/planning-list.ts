import { ChangeDetectorRef, Component, OnDestroy, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';
import { Subscription } from 'rxjs';
import { AgencyService } from '../../../services/agency.service';
import { AuthService } from '../../../services/auth.service';
import { NotificationService } from '../../../services/notification.service';
import { ConfirmDialogService } from '../../../services/confirm-dialog.service';
import { PlanningTeamsTabs } from '../../../shared/planning-teams-tabs/planning-teams-tabs';
import { Breadcrumb, BreadcrumbItem } from '../../../shared/breadcrumb/breadcrumb';
import { dashboardLabelForRole, dashboardRouteForRole } from '../../../shared/notification-route.util';
import { ViewMode, ViewToggleComponent, readViewMode, saveViewMode } from '../../../shared/view-toggle/view-toggle';

const VIEW_KEY = 'planning-list-view';
const DAY_LABELS = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];

/** Jour affiché dans la vue semaine. */
export interface WeekDay {
  date: Date;
  iso: string; // AAAA-MM-JJ (heure locale)
  label: string;
  dayNumber: number;
  isToday: boolean;
  isPast: boolean;
  rows: PlanningRow[];
}

/** Date locale → AAAA-MM-JJ. */
export function toIsoDay(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Lundi (00:00, heure locale) de la semaine contenant `d`. */
export function mondayOf(d: Date): Date {
  const m = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  m.setDate(m.getDate() - ((m.getDay() + 6) % 7));
  return m;
}

/** Ligne affichée dans le tableau (planning V2 brut → forme lisible). */
export interface PlanningRow {
  _id: string;
  libelle: string;
  reference: string;
  date: string;
  startTime: string;
  endTime: string;
  status: string;
  zone: string;
  teamIds: unknown[];
  teamName: string;
}

export const PLANNING_STATUS_LABELS: Record<string, string> = {
  brouillon: 'Brouillon', planifie: 'Planifié', en_cours: 'En cours', termine: 'Terminé', annule: 'Annulé',
};

/**
 * Liste des plannings de collecte de l'agence — page unique du module Planning
 * (/planning/list), auparavant onglet « Plannings » du tableau de bord agence.
 * KPI, recherche, filtre par statut et pagination sont faits par le backend
 * (GET /planning/stats → byStatus, GET /planning?page&search&planningStatus).
 */
@Component({
  selector: 'app-planning-list',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, MatIconModule, PlanningTeamsTabs, Breadcrumb, ViewToggleComponent],
  templateUrl: './planning-list.html',
  styleUrl: './planning-list.scss',
})
export class PlanningList implements OnInit, OnDestroy {
  private agencyService = inject(AgencyService);
  private auth = inject(AuthService);
  private notificationService = inject(NotificationService);
  private confirmDialog = inject(ConfirmDialogService);
  private router = inject(Router);
  private cdr = inject(ChangeDetectorRef);

  private readonly user = this.auth.getCurrentUser();
  readonly agencyId: string | null = this.user?.agencyId ?? null;
  /** Création, modification et suppression : manager uniquement (comme /planning/create). */
  readonly canManage = this.user?.role === 'manager';

  readonly breadcrumbItems: BreadcrumbItem[] = [
    { label: dashboardLabelForRole(this.user?.role), route: dashboardRouteForRole(this.user?.role), icon: 'home' },
    { label: 'Planning', route: '/planning/dashboard' },
    { label: 'Plannings' },
  ];

  readonly statuses = [
    { value: 'planifie', label: 'Planifiés', icon: 'event', color: '#2563eb' },
    { value: 'en_cours', label: 'En cours', icon: 'autorenew', color: '#d97706' },
    { value: 'termine', label: 'Terminés', icon: 'task_alt', color: '#16a34a' },
    { value: 'annule', label: 'Annulés', icon: 'event_busy', color: '#dc2626' },
  ];

  search = '';
  statusFilter = 'all';
  page = 1;
  perPage = 10;
  rows: PlanningRow[] = [];
  total = 0;
  totalPages = 1;
  isLoading = false;
  isDeleting = false;
  stats: { totalPlannings: number; byStatus: Record<string, number> } | null = null;

  // ── Vue « Cartes » : semaine du lundi au dimanche ─────────────────────────
  viewMode: ViewMode = readViewMode(VIEW_KEY, 'table');
  weekStart: Date = mondayOf(new Date());
  weekDays: WeekDay[] = [];
  isLoadingWeek = false;
  /** Tous les plannings de l'agence (chargés une fois pour la vue semaine). */
  private allRows: PlanningRow[] | null = null;

  private teams: any[] = [];
  private pageSub?: Subscription;
  private searchTimer?: ReturnType<typeof setTimeout>;

  ngOnInit(): void {
    if (!this.agencyId) return;
    // Les équipes servent à afficher le nom de l'équipe quand le backend ne renvoie que des identifiants.
    // getTeamsV2$ renvoie [] en cas d'erreur : la liste se charge dans tous les cas.
    this.agencyService.getTeamsV2$(this.agencyId).subscribe((teams) => {
      this.teams = teams;
      this.refresh();
    });
    this.loadStats();
  }

  setViewMode(mode: ViewMode): void {
    this.viewMode = mode;
    saveViewMode(VIEW_KEY, mode);
    this.refresh();
  }

  /** Recharge la vue affichée : tableau paginé côté serveur, ou semaine. */
  private refresh(): void {
    if (this.viewMode === 'card') this.loadWeek();
    else this.loadPage();
  }

  // ── Vue semaine ────────────────────────────────────────────────────────────
  get weekLabel(): string {
    const end = new Date(this.weekStart);
    end.setDate(end.getDate() + 6);
    const fmt = (d: Date, withYear: boolean) =>
      d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', ...(withYear ? { year: 'numeric' } : {}) });
    return `${fmt(this.weekStart, this.weekStart.getFullYear() !== end.getFullYear())} – ${fmt(end, true)}`;
  }

  get isCurrentWeek(): boolean {
    return toIsoDay(this.weekStart) === toIsoDay(mondayOf(new Date()));
  }

  get weekCount(): number {
    return this.weekDays.reduce((n, d) => n + d.rows.length, 0);
  }

  shiftWeek(delta: number): void {
    const d = new Date(this.weekStart);
    d.setDate(d.getDate() + 7 * delta);
    this.weekStart = d;
    this.buildWeek();
  }

  goToCurrentWeek(): void {
    this.weekStart = mondayOf(new Date());
    this.buildWeek();
  }

  /** Charge tous les plannings une fois, puis répartit ceux de la semaine par jour. */
  loadWeek(force = false): void {
    if (!this.agencyId) return;
    if (this.allRows && !force) { this.buildWeek(); return; }
    this.isLoadingWeek = true;
    this.agencyService.getAllPlanningsV2$(this.agencyId).subscribe((plannings) => {
      this.allRows = plannings.map((p: any) => this.toRow(p));
      this.isLoadingWeek = false;
      this.buildWeek();
    });
  }

  /** Répartit les plannings de la semaine, avec la recherche et le filtre de statut. */
  buildWeek(): void {
    const today = toIsoDay(new Date());
    const term = this.search.trim().toLowerCase();
    const rows = (this.allRows ?? []).filter((r) =>
      (this.statusFilter === 'all' || r.status === this.statusFilter)
      && (!term || r.reference.toLowerCase().includes(term) || r.libelle.toLowerCase().includes(term)));

    this.weekDays = DAY_LABELS.map((label, i) => {
      const date = new Date(this.weekStart);
      date.setDate(date.getDate() + i);
      const iso = toIsoDay(date);
      return {
        date, iso, label,
        dayNumber: date.getDate(),
        isToday: iso === today,
        isPast: iso < today,
        rows: rows
          .filter((r) => (r.date || '').slice(0, 10) === iso)
          .sort((a, b) => a.startTime.localeCompare(b.startTime)),
      };
    });
    this.cdr.markForCheck();
  }

  createForDay(day: WeekDay): void {
    this.router.navigate(['/planning/create'], { queryParams: { date: day.iso } });
  }

  ngOnDestroy(): void {
    this.pageSub?.unsubscribe();
    clearTimeout(this.searchTimer);
  }

  statusLabel(status: string): string {
    return PLANNING_STATUS_LABELS[status] || status;
  }

  countByStatus(status: string): number {
    return this.stats?.byStatus?.[status] ?? 0;
  }

  /** KPI par statut (agence entière, indépendants des filtres du tableau). */
  loadStats(): void {
    if (!this.agencyId) return;
    this.agencyService.getPlanningStats$(this.agencyId).subscribe({
      next: (stats) => {
        this.stats = stats ? { totalPlannings: stats.totalPlannings ?? 0, byStatus: stats.byStatus ?? {} } : null;
        this.cdr.markForCheck();
      },
      error: () => { this.stats = null; },
    });
  }

  /** Page courante, filtrée et paginée par le backend. Une requête plus récente annule la précédente. */
  loadPage(): void {
    if (!this.agencyId) return;
    this.pageSub?.unsubscribe();
    this.isLoading = true;
    this.pageSub = this.agencyService.getPlanningsPage$(this.agencyId, {
      page: this.page,
      pageSize: this.perPage,
      planningStatus: this.statusFilter,
      search: this.search,
    }).subscribe({
      next: ({ data, total, totalPages }) => {
        this.rows = data.map((p: any) => this.toRow(p));
        this.total = total;
        this.totalPages = Math.max(1, totalPages);
        // Page devenue vide (ex. suppression de la dernière ligne) → dernière page existante.
        if (!data.length && this.page > 1) {
          this.page = this.totalPages;
          this.loadPage();
          return;
        }
        this.isLoading = false;
        this.cdr.markForCheck();
      },
      error: () => {
        this.isLoading = false;
        this.notificationService.showError('Erreur', 'Impossible de charger les plannings.');
      },
    });
  }

  pageNumbers(): number[] {
    const max = 5;
    let start = Math.max(1, this.page - Math.floor(max / 2));
    const end = Math.min(this.totalPages, start + max - 1);
    if (end - start + 1 < max) start = Math.max(1, end - max + 1);
    const pages: number[] = [];
    for (let i = start; i <= end; i++) pages.push(i);
    return pages;
  }

  endItem(): number {
    return Math.min(this.page * this.perPage, this.total);
  }

  goToPage(page: number): void {
    if (page < 1 || page > this.totalPages || page === this.page) return;
    this.page = page;
    this.loadPage();
  }

  /** Filtre statut / recherche / taille de page : retour en page 1 et rechargement de la vue affichée. */
  onFilterChange(): void {
    this.page = 1;
    this.refresh();
  }

  /** Saisie de recherche : rechargement après 300 ms sans frappe. */
  onSearchInput(): void {
    clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(() => this.onFilterChange(), 300);
  }

  clearSearch(): void {
    this.search = '';
    this.onFilterChange();
  }

  toggleStatusFilter(status: string): void {
    this.statusFilter = this.statusFilter === status ? 'all' : status;
    this.onFilterChange();
  }

  /** Zone affichée sous le libellé seulement si elle apporte une info distincte. */
  subtitle(row: PlanningRow): string {
    const zone = (row.zone || '').trim();
    return zone && zone !== (row.libelle || '').trim() ? zone : '';
  }

  openDetail(row: PlanningRow): void {
    this.router.navigate(['/planning/detail', row._id]);
  }

  edit(row: PlanningRow): void {
    this.router.navigate(['/planning/create'], { queryParams: { edit: row._id } });
  }

  async remove(row: PlanningRow): Promise<void> {
    if (this.isDeleting || !row?._id) return;
    const ok = await this.confirmDialog.confirm({
      title: 'Supprimer ce planning ?',
      message: 'Êtes-vous sûr de vouloir supprimer ce planning ?',
      variant: 'danger',
      confirmLabel: 'Supprimer',
    });
    if (!ok) return;

    this.isDeleting = true;
    this.agencyService.deletePlanning$(row._id).subscribe({
      next: () => {
        this.isDeleting = false;
        this.notificationService.showSuccess('Succès', 'Le planning a été supprimé avec succès.');
        // Les deux vues sont invalidées : la semaine sera rechargée à sa prochaine ouverture.
        this.allRows = null;
        this.refresh();
        this.loadStats();
      },
      error: (error: any) => {
        this.isDeleting = false;
        // `error.error.error.message` en premier : forme renvoyée par deletePlanningV2
        // (ex. BUSINESS_RULE_VIOLATION quand le planning n'est plus au statut 'brouillon').
        const message = error?.error?.error?.message
          || error?.error?.message
          || (typeof error?.error?.error === 'string' ? error.error.error : '')
          || error?.message
          || 'Impossible de supprimer le planning';
        this.notificationService.showError('Erreur de suppression', message);
      },
    });
  }

  /** Planning V2 brut (API) → ligne affichée. */
  private toRow(p: any): PlanningRow {
    return {
      _id: p._id,
      libelle: p.libelle || '',
      reference: p.reference || '',
      date: p.date || '',
      startTime: p.startTime || '08:00',
      endTime: p.endTime || '',
      status: p.planningStatus || p.status || 'brouillon',
      zone: p.zone || p.quartier || p.secteur || p.ville || p.quartierId?.name || p.secteurId?.name || '',
      teamIds: Array.isArray(p.equipeIds) ? p.equipeIds : [],
      teamName: this.teamName(p),
    };
  }

  private teamName(p: any): string {
    // Plannings de type zone/secteur/groupe : équipes dans equipeIds (peuplé par le backend).
    if (Array.isArray(p.equipeIds) && p.equipeIds.length) {
      return p.equipeIds
        .map((e: any) => (typeof e === 'string' ? this.teams.find((t: any) => t._id === e)?.name : e?.name))
        .filter(Boolean)
        .join(', ');
    }
    // Champ hérité : teamId (identifiant ou objet peuplé).
    if (p.teamId) {
      if (typeof p.teamId === 'object') return p.teamId?.name ?? '';
      return this.teams.find((t: any) => t._id === p.teamId)?.name ?? '';
    }
    return '';
  }
}
