import { Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { Subscription } from 'rxjs';
import { EmployeeAdministrationService } from '../employee-administration.service';
import {
  Employee,
  EmployeeMission,
  EmployeeMissionsFilters,
  EmployeeMissionsResult,
  MissionStatus,
  MissionsSort,
} from '../employee.model';
import { EmployeeForm } from '../employee-form/employee-form';
import { AuthService } from '../../../../../../../services/auth.service';
import { NotificationService } from '../../../../../../../services/notification.service';
import { SharedService } from '../../../../../../../services/shared-service';
import { Breadcrumb, BreadcrumbItem } from '../../../../../../../shared/breadcrumb/breadcrumb';
import { ScrollLockDirective } from '../../../../../../../shared/scroll-lock.directive';
import { dashboardLabelForRole, dashboardRouteForRole } from '../../../../../../../shared/notification-route.util';
import { withBreadcrumbTrail } from '../../../../../../../shared/breadcrumb-trail.util';
import { aLaPermissionAdministration } from '../../models/administration-permission';
import { SearchSelectComponent, SearchSelectOption } from '../../../../../../../shared/search-select/search-select';

export type MissionsPeriode = '7' | '30' | '90' | 'all' | 'custom';

export const MISSION_STATUS_META: Record<MissionStatus, { label: string; color: string; icon: string }> = {
  planifie: { label: 'Planifiée', color: '#2563eb', icon: 'event' },
  en_cours: { label: 'En cours', color: '#d97706', icon: 'local_shipping' },
  termine: { label: 'Terminée', color: '#16a34a', icon: 'task_alt' },
  annule: { label: 'Annulée', color: '#64748b', icon: 'block' },
};

const PERIODES: MissionsPeriode[] = ['7', '30', '90', 'all', 'custom'];
const PAGE_SIZES = [10, 20, 50, 100];

/** Date locale AAAA-MM-JJ (jamais toISOString : décalage UTC). */
export function jourLocal(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/**
 * Page « Missions de l'agent » : plannings auxquels un employé a participé (ses
 * équipes à la date du planning, et les plannings où il a validé des collectes).
 * Filtres, tri, pagination et indicateurs calculés par le serveur
 * (GET /planning/collector/:id/missions) ; les filtres sont reflétés dans l'URL.
 */
@Component({
  selector: 'app-employee-missions-page',
  standalone: true,
  imports: [CommonModule, FormsModule, Breadcrumb, ScrollLockDirective, EmployeeForm, SearchSelectComponent],
  templateUrl: './employee-missions-page.html',
  styleUrl: './employee-missions-page.scss',
})
export class EmployeeMissionsPage implements OnInit, OnDestroy {
  private readonly service = inject(EmployeeAdministrationService);
  private readonly auth = inject(AuthService);
  private readonly notifications = inject(NotificationService);
  private readonly shared = inject(SharedService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  readonly statusMeta = MISSION_STATUS_META;
  readonly statusKeys = Object.keys(MISSION_STATUS_META) as MissionStatus[];
  readonly pageSizes = PAGE_SIZES;
  readonly periodes: { value: MissionsPeriode; label: string }[] = [
    { value: '7', label: '7 jours' },
    { value: '30', label: '30 jours' },
    { value: '90', label: '90 jours' },
    { value: 'all', label: 'Tout' },
    { value: 'custom', label: 'Personnalisée' },
  ];

  readonly peutModifier = aLaPermissionAdministration(this.auth.getCurrentUser() as any, 'employees.update');

  // ── Agent
  readonly employeeId = signal('');
  readonly employee = signal<Employee | null>(null);
  readonly employeeError = signal<string | null>(null);
  /** Agents de l'agence, pour passer d'un agent à l'autre sans revenir à la liste. */
  readonly agents = signal<Employee[]>([]);

  // ── Filtres
  readonly periode = signal<MissionsPeriode>('all');
  readonly from = signal('');
  readonly to = signal('');
  readonly status = signal<MissionStatus | ''>('');
  readonly search = signal('');
  readonly teamId = signal('');
  readonly sort = signal<MissionsSort>('recent');
  readonly page = signal(1);
  readonly pageSize = signal(20);

  // ── Données
  readonly result = signal<EmployeeMissionsResult | null>(null);
  readonly loading = signal(false);
  readonly exporting = signal(false);
  readonly error = signal<string | null>(null);

  // ── Édition de la fiche
  readonly afficherFormulaire = signal(false);

  private missionsSub?: Subscription;
  private paramsSub?: Subscription;
  private searchTimer?: ReturnType<typeof setTimeout>;

  readonly nomComplet = computed(() => {
    const e = this.employee();
    return e ? `${e.firstName ?? ''} ${e.lastName ?? ''}`.trim() : '';
  });

  readonly breadcrumbItems = computed<BreadcrumbItem[]>(() => {
    const role = this.auth.getCurrentUser()?.role;
    return [
      { label: dashboardLabelForRole(role), route: dashboardRouteForRole(role), icon: 'home' },
      { label: 'Employés', route: '/dashboard/agency/administration/employees' },
      { label: this.nomComplet() ? `Missions de ${this.nomComplet()}` : 'Missions' },
    ];
  });

  readonly missions = computed(() => this.result()?.missions ?? []);
  readonly summary = computed(() => this.result()?.summary ?? null);
  readonly total = computed(() => this.result()?.pagination.total ?? 0);
  readonly totalPages = computed(() => Math.max(1, this.result()?.pagination.pages ?? 1));
  readonly teams = computed(() => this.summary()?.teams ?? []);
  readonly teamOptions = computed<SearchSelectOption[]>(() =>
    this.teams().map((t) => ({ value: t._id, label: t.name, color: t.color || undefined })),
  );
  readonly agentOptions = computed<SearchSelectOption[]>(() =>
    this.agents().map((a) => ({
      value: a._id,
      label: `${a.lastName} ${a.firstName}`,
      sublabel: [a.role === 'manager' ? 'Manager' : 'Collecteur', a.phone].filter(Boolean).join(' · '),
    })),
  );

  readonly tauxRealisation = computed(() => {
    const c = this.summary()?.collectes;
    return c?.total ? Math.round((c.collected / c.total) * 100) : 0;
  });

  readonly hasActiveFilters = computed(
    () => !!this.status() || !!this.search().trim() || !!this.teamId() || this.periode() !== 'all' || this.sort() !== 'recent',
  );

  readonly pageNumbers = computed(() => {
    const total = this.totalPages();
    const max = 5;
    let start = Math.max(1, this.page() - Math.floor(max / 2));
    const end = Math.min(total, start + max - 1);
    if (end - start + 1 < max) start = Math.max(1, end - max + 1);
    return Array.from({ length: end - start + 1 }, (_, i) => start + i);
  });

  readonly pageStart = computed(() => (this.total() ? (this.page() - 1) * this.pageSize() + 1 : 0));
  readonly pageEnd = computed(() => Math.min(this.page() * this.pageSize(), this.total()));

  ngOnInit(): void {
    this.readQueryParams();
    this.loadAgents();
    // Le même composant sert quand on change d'agent (sélecteur) : on suit l'id de l'URL.
    this.paramsSub = this.route.paramMap.subscribe((params) => {
      const id = params.get('id') || '';
      if (!id || id === this.employeeId()) return;
      this.employeeId.set(id);
      this.loadEmployee();
      this.load();
    });
  }

  ngOnDestroy(): void {
    this.missionsSub?.unsubscribe();
    this.paramsSub?.unsubscribe();
    clearTimeout(this.searchTimer);
  }

  // ─── Chargement ────────────────────────────────────────────────────────────

  private loadEmployee(): void {
    this.employeeError.set(null);
    this.service.getById(this.employeeId()).subscribe({
      next: (e) => this.employee.set(e),
      error: (err: HttpErrorResponse) => {
        this.employee.set(null);
        this.employeeError.set(err.status === 404 ? 'Cet employé est introuvable dans votre agence.' : "Impossible de charger la fiche de l'employé.");
      },
    });
  }

  private loadAgents(): void {
    this.service.list({ sort: 'name', limit: 100, page: 1 }).subscribe({
      next: (r) => this.agents.set(r.data),
      error: () => this.agents.set([]),
    });
  }

  currentFilters(): EmployeeMissionsFilters {
    return {
      from: this.from() || undefined,
      to: this.to() || undefined,
      status: this.status() || undefined,
      search: this.search().trim() || undefined,
      teamId: this.teamId() || undefined,
      sort: this.sort(),
      page: this.page(),
      limit: this.pageSize(),
    };
  }

  load(): void {
    if (!this.employeeId()) return;
    if (this.from() && this.to() && this.from() > this.to()) {
      this.error.set('La date de début doit précéder la date de fin.');
      return;
    }
    this.missionsSub?.unsubscribe();
    this.loading.set(true);
    this.error.set(null);
    this.writeQueryParams();
    this.missionsSub = this.service.missions(this.employeeId(), this.currentFilters()).subscribe({
      next: (r) => {
        // Page devenue hors limites (filtre plus restrictif) → dernière page existante.
        if (!r.missions.length && r.pagination.total > 0 && this.page() > r.pagination.pages) {
          this.page.set(r.pagination.pages);
          this.load();
          return;
        }
        this.result.set(r);
        this.loading.set(false);
      },
      error: (err: unknown) => {
        this.loading.set(false);
        const message = err instanceof HttpErrorResponse ? err.error?.error?.message || err.error?.message : null;
        this.error.set(message || 'Impossible de charger les missions.');
      },
    });
  }

  // ─── Filtres ───────────────────────────────────────────────────────────────

  /** Tout changement de filtre repart de la page 1. */
  applyFilters(): void {
    clearTimeout(this.searchTimer);
    this.page.set(1);
    this.load();
  }

  onSearchInput(value: string): void {
    this.search.set(value);
    clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(() => this.applyFilters(), 350);
  }

  clearSearch(): void {
    this.search.set('');
    this.applyFilters();
  }

  setPeriode(p: MissionsPeriode): void {
    this.periode.set(p);
    if (p === 'custom') {
      if (!this.from()) this.from.set(jourLocal(new Date(Date.now() - 29 * 86400000)));
      if (!this.to()) this.to.set(jourLocal(new Date()));
      return; // attend « Appliquer »
    }
    this.appliquerPeriodeRelative();
    this.applyFilters();
  }

  private appliquerPeriodeRelative(): void {
    const p = this.periode();
    if (p === 'all') {
      this.from.set('');
      this.to.set('');
    } else if (p !== 'custom') {
      this.from.set(jourLocal(new Date(Date.now() - (Number(p) - 1) * 86400000)));
      this.to.set(jourLocal(new Date()));
    }
  }

  toggleStatus(s: MissionStatus | ''): void {
    this.status.set(s === '' || this.status() === s ? '' : s);
    this.applyFilters();
  }

  toggleSort(): void {
    this.sort.set(this.sort() === 'recent' ? 'oldest' : 'recent');
    this.applyFilters();
  }

  resetFilters(): void {
    this.status.set('');
    this.search.set('');
    this.teamId.set('');
    this.sort.set('recent');
    this.setPeriode('all');
  }

  goToPage(p: number): void {
    if (p < 1 || p > this.totalPages() || p === this.page()) return;
    this.page.set(p);
    this.load();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  changePageSize(size: number): void {
    this.pageSize.set(size);
    this.applyFilters();
  }

  // ─── URL ↔ filtres ─────────────────────────────────────────────────────────

  private readQueryParams(): void {
    const q = this.route.snapshot.queryParamMap;
    const periode = q.get('periode') as MissionsPeriode;
    this.periode.set(PERIODES.includes(periode) ? periode : 'all');
    const status = q.get('status') as MissionStatus;
    this.status.set(this.statusKeys.includes(status) ? status : '');
    this.search.set(q.get('search') || '');
    this.teamId.set(q.get('teamId') || '');
    this.sort.set(q.get('sort') === 'oldest' ? 'oldest' : 'recent');
    this.page.set(Math.max(1, Number(q.get('page')) || 1));
    this.pageSize.set(PAGE_SIZES.includes(Number(q.get('pageSize'))) ? Number(q.get('pageSize')) : 20);
    if (this.periode() === 'custom') {
      this.from.set(q.get('from') || '');
      this.to.set(q.get('to') || '');
    } else {
      this.appliquerPeriodeRelative();
    }
  }

  private writeQueryParams(): void {
    const custom = this.periode() === 'custom';
    this.router.navigate([], {
      relativeTo: this.route,
      replaceUrl: true,
      queryParams: {
        periode: this.periode() === 'all' ? null : this.periode(),
        from: custom ? this.from() || null : null,
        to: custom ? this.to() || null : null,
        status: this.status() || null,
        search: this.search().trim() || null,
        teamId: this.teamId() || null,
        sort: this.sort() === 'recent' ? null : this.sort(),
        page: this.page() === 1 ? null : this.page(),
        pageSize: this.pageSize() === 20 ? null : this.pageSize(),
      },
    });
  }

  // ─── Actions sur l'agent ───────────────────────────────────────────────────

  changerAgent(id: string): void {
    if (!id || id === this.employeeId()) return;
    // Les filtres de période/statut restent ; l'équipe et la page dépendent de l'agent.
    this.teamId.set('');
    this.page.set(1);
    this.router.navigate(['/dashboard/agency/administration/employees', id, 'missions'], {
      queryParamsHandling: 'merge',
      queryParams: { teamId: null, page: null },
    });
  }

  retourListe(): void {
    this.router.navigate(['/dashboard/agency/administration/employees']);
  }

  /** Historique des collectes validées ou tentées par l'agent. */
  voirCollectesAgent(): void {
    this.router.navigate(['/dashboard/agency/collectes/historique'], {
      queryParams: { collectorId: this.employeeId(), collectorName: this.nomComplet() || null, periode: 'all' },
    });
  }

  exportCsv(): void {
    this.exporting.set(true);
    this.service.exportMissions(this.employeeId(), this.currentFilters()).subscribe({
      next: (blob) => {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        const nom = (this.nomComplet() || 'agent').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9]+/g, '-').toLowerCase();
        a.download = `missions-${nom}-${jourLocal(new Date())}.csv`;
        a.click();
        URL.revokeObjectURL(a.href);
        this.exporting.set(false);
        if (this.total() > 5000) {
          this.notifications.showWarning('Export partiel', "L'export est limité aux 5 000 premières missions. Affinez les filtres pour tout exporter.");
        }
      },
      error: () => {
        this.exporting.set(false);
        this.notifications.showError('Erreur', "L'export CSV a échoué.");
      },
    });
  }

  ouvrirEdition(): void {
    this.afficherFormulaire.set(true);
  }

  fermerFormulaire(): void {
    this.afficherFormulaire.set(false);
  }

  surEnregistrement(): void {
    this.afficherFormulaire.set(false);
    this.loadEmployee();
    this.notifications.showSuccess('Fiche mise à jour', `La fiche de ${this.nomComplet()} a été enregistrée.`);
  }

  // ─── Actions par mission ───────────────────────────────────────────────────

  private trail(): BreadcrumbItem[] {
    return [
      { label: 'Employés', route: '/dashboard/agency/administration/employees' },
      { label: `Missions de ${this.nomComplet() || "l'agent"}`, route: ['/dashboard/agency/administration/employees', this.employeeId(), 'missions'] },
    ];
  }

  ouvrirPlanning(m: EmployeeMission): void {
    this.router.navigate(['/planning/detail', m.planningId], withBreadcrumbTrail(this.trail()));
  }

  /** Toutes les collectes de la mission, ou seulement celles de l'agent. */
  voirCollectesMission(m: EmployeeMission, seulementAgent = false): void {
    this.router.navigate(['/dashboard/agency/collectes/historique'], {
      queryParams: {
        planningId: m.planningId,
        planningRef: m.reference,
        periode: 'all',
        collectorId: seulementAgent ? this.employeeId() : null,
        collectorName: seulementAgent ? this.nomComplet() || null : null,
      },
    });
  }

  filtrerEquipe(teamId: string): void {
    this.teamId.set(this.teamId() === teamId ? '' : teamId);
    this.applyFilters();
  }

  // ─── Affichage ─────────────────────────────────────────────────────────────

  initiales(): string {
    return this.shared.getInitials(this.nomComplet() || '?');
  }

  couleurAvatar(): string {
    const e = this.employee();
    return e ? this.shared.getRandomColor(e) : '#94a3b8';
  }

  labelStatutAgent(s: Employee['status'] | undefined): string {
    return s === 'active' ? 'Actif' : s === 'inactive' ? 'Inactif' : s === 'pending_activation' ? 'En attente' : '';
  }

  classeStatutAgent(s: Employee['status'] | undefined): string {
    return s === 'pending_activation' ? 'pending' : s || '';
  }

  progression(m: EmployeeMission): number {
    return m.collectes.total ? Math.round((m.collectes.collected / m.collectes.total) * 100) : 0;
  }

  horaires(m: EmployeeMission): string {
    if (m.startTime && m.endTime) return `${m.startTime} – ${m.endTime}`;
    return m.startTime ? `Dès ${m.startTime}` : 'Journée';
  }

  estMonEquipe(m: EmployeeMission, nom: string): boolean {
    return m.myTeams.includes(nom);
  }

  pourcentageStatut(s: MissionStatus): number {
    const sum = this.summary();
    return sum?.total ? Math.round(((sum.byStatus[s] ?? 0) / sum.total) * 100) : 0;
  }
}
