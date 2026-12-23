import { Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { Subscription } from 'rxjs';
import {
  AgencyService,
  CollecteHistoryFilters,
  CollecteHistoryStats,
} from '../../../../services/agency.service';
import { AuthService } from '../../../../services/auth.service';
import { NotificationService } from '../../../../services/notification.service';
import { Breadcrumb, BreadcrumbItem } from '../../../../shared/breadcrumb/breadcrumb';
import { ScrollLockDirective } from '../../../../shared/scroll-lock.directive';
import { dashboardLabelForRole, dashboardRouteForRole } from '../../../../shared/notification-route.util';
import { withBreadcrumbTrail } from '../../../../shared/breadcrumb-trail.util';
import { resolvePhotoUrl } from '../../../../shared/photo-url.util';
import { SearchSelectComponent, SearchSelectOption } from '../../../../shared/search-select/search-select';

type Periode = '7' | '30' | '90' | 'all' | 'custom';
type StatusFilter = NonNullable<CollecteHistoryFilters['status']>;

export const HISTORY_STATUS_META: Record<string, { label: string; color: string; icon: string }> = {
  Collected: { label: 'Collectée', color: '#16a34a', icon: 'task_alt' },
  Completed: { label: 'Collectée', color: '#16a34a', icon: 'task_alt' },
  Missed: { label: 'Manquée', color: '#dc2626', icon: 'event_busy' },
  Cancelled: { label: 'Annulée', color: '#64748b', icon: 'block' },
  Scheduled: { label: 'Programmée', color: '#2563eb', icon: 'event' },
  Reported: { label: 'Signalée', color: '#d97706', icon: 'report_problem' },
};

export const FAILURE_REASONS: { value: string; label: string }[] = [
  { value: 'CLIENT_ABSENT', label: 'Client absent' },
  { value: 'ACCESS_IMPOSSIBLE', label: 'Accès impossible' },
  { value: 'CONTAINER_ABSENT', label: 'Bac absent' },
  { value: 'VEHICLE_PROBLEM', label: 'Problème de véhicule' },
  { value: 'WEATHER', label: 'Météo' },
  { value: 'OTHER', label: 'Autre' },
];

const WASTE_LABELS: Record<string, string> = {
  menagers: 'Ménagers', recyclables: 'Recyclables', verts: 'Déchets verts',
  encombrants: 'Encombrants', speciaux: 'Spéciaux',
};

const isoDay = (d: Date) => {
  const z = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
  return z.toISOString().slice(0, 10);
};

/**
 * Page « Historique des collectes » de l'agence. Filtres, tri, pagination et
 * comptages faits par le serveur (GET /collectes/agency-history) ; les filtres sont
 * reflétés dans l'URL pour qu'un retour arrière ou un lien partagé retrouve la même vue.
 */
@Component({
  selector: 'app-collecte-history',
  standalone: true,
  imports: [CommonModule, FormsModule, Breadcrumb, ScrollLockDirective, SearchSelectComponent],
  templateUrl: './collecte-history.html',
  styleUrl: './collecte-history.scss',
})
export class CollecteHistory implements OnInit, OnDestroy {
  private agencyService = inject(AgencyService);
  private auth = inject(AuthService);
  private notifications = inject(NotificationService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);

  readonly statusMeta = HISTORY_STATUS_META;
  readonly failureReasons = FAILURE_REASONS;
  readonly wasteLabels = WASTE_LABELS;
  readonly wasteTypes = Object.keys(WASTE_LABELS);
  readonly statusKpis: { value: StatusFilter; label: string; icon: string; color: string; key: keyof CollecteHistoryStats }[] = [
    { value: 'collected', label: 'Collectées', icon: 'task_alt', color: '#16a34a', key: 'collected' },
    { value: 'missed', label: 'Manquées', icon: 'event_busy', color: '#dc2626', key: 'missed' },
    { value: 'cancelled', label: 'Annulées', icon: 'block', color: '#64748b', key: 'cancelled' },
    { value: 'scheduled', label: 'Non clôturées', icon: 'pending_actions', color: '#2563eb', key: 'scheduled' },
  ];

  // ── Filtres
  periode = signal<Periode>('30');
  from = signal('');
  to = signal('');
  status = signal<StatusFilter>('all');
  search = signal('');
  teamId = signal('');
  wasteType = signal('');
  // Contexte reçu d'une autre page (ex. « Missions de l'agent ») : id + libellé affiché.
  planningFilterId = signal('');
  planningRef = signal('');
  collectorId = signal('');
  collectorName = signal('');
  sort = signal<'desc' | 'asc'>('desc');
  page = signal(1);
  pageSize = signal(20);

  // ── Données
  items = signal<any[]>([]);
  total = signal(0);
  totalPages = signal(1);
  stats = signal<CollecteHistoryStats | null>(null);
  teams = signal<any[]>([]);
  teamOptions = computed<SearchSelectOption[]>(() =>
    this.teams().map((t) => ({ value: t._id, label: t.name, color: t.color || undefined })),
  );
  loading = signal(false);
  exporting = signal(false);
  error = signal<string | null>(null);

  // ── Détail / observation
  detail = signal<any | null>(null);
  obsEditing = signal(false);
  obsReason = signal('');
  obsComment = signal('');
  obsSaving = signal(false);
  photoOpen = signal<string | null>(null);

  private sub?: Subscription;
  private searchTimer?: ReturnType<typeof setTimeout>;

  breadcrumbItems = computed<BreadcrumbItem[]>(() => {
    const role = this.auth.getCurrentUser()?.role;
    return [
      { label: dashboardLabelForRole(role), route: dashboardRouteForRole(role), icon: 'home' },
      { label: 'Collectes', route: '/dashboard/agency', queryParams: { tab: 'collections' } },
      { label: 'Historique des collectes' },
    ];
  });

  hasActiveFilters = computed(() =>
    this.status() !== 'all' || !!this.search().trim() || !!this.teamId() || !!this.wasteType()
    || !!this.planningFilterId() || !!this.collectorId() || this.periode() !== '30');

  pageNumbers = computed(() => {
    const total = this.totalPages();
    const max = 5;
    let start = Math.max(1, this.page() - Math.floor(max / 2));
    const end = Math.min(total, start + max - 1);
    if (end - start + 1 < max) start = Math.max(1, end - max + 1);
    return Array.from({ length: end - start + 1 }, (_, i) => start + i);
  });

  pageStart = computed(() => (this.total() ? (this.page() - 1) * this.pageSize() + 1 : 0));
  pageEnd = computed(() => Math.min(this.page() * this.pageSize(), this.total()));

  ngOnInit(): void {
    this.readQueryParams();
    this.loadTeams();
    this.load();
  }

  ngOnDestroy(): void {
    this.sub?.unsubscribe();
    clearTimeout(this.searchTimer);
  }

  // ─── Chargement ────────────────────────────────────────────────────────────

  private currentFilters(): CollecteHistoryFilters {
    return {
      status: this.status(),
      from: this.from() || undefined,
      to: this.to() || undefined,
      search: this.search().trim() || undefined,
      teamId: this.teamId() || undefined,
      wasteType: this.wasteType() || undefined,
      planningId: this.planningFilterId() || undefined,
      collectorId: this.collectorId() || undefined,
      sort: this.sort(),
      page: this.page(),
      pageSize: this.pageSize(),
    };
  }

  load(): void {
    if (this.from() && this.to() && this.from() > this.to()) {
      this.error.set('La date de début doit précéder la date de fin.');
      return;
    }
    this.sub?.unsubscribe();
    this.loading.set(true);
    this.error.set(null);
    this.writeQueryParams();
    this.sub = this.agencyService.getAgencyCollecteHistory$(this.currentFilters()).subscribe({
      next: ({ items, total, totalPages, stats }) => {
        // Page devenue hors limites (filtre plus restrictif) → dernière page existante.
        if (!items.length && total > 0 && this.page() > totalPages) {
          this.page.set(totalPages);
          this.load();
          return;
        }
        this.items.set(items);
        this.total.set(total);
        this.totalPages.set(Math.max(1, totalPages));
        this.stats.set(stats);
        this.loading.set(false);
      },
      error: (err) => {
        this.loading.set(false);
        this.error.set(err?.error?.message ?? "Impossible de charger l'historique des collectes.");
      },
    });
  }

  private loadTeams(): void {
    const agencyId = this.auth.getCurrentUser()?.agencyId;
    if (!agencyId) return;
    this.agencyService.getTeamsV2$(agencyId).subscribe((teams) => this.teams.set(teams || []));
  }

  /** Tout changement de filtre repart de la page 1. */
  applyFilters(): void {
    this.page.set(1);
    this.load();
  }

  onSearchInput(value: string): void {
    this.search.set(value);
    clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(() => this.applyFilters(), 350);
  }

  setPeriode(p: Periode): void {
    this.periode.set(p);
    if (p === 'custom') {
      if (!this.from()) this.from.set(isoDay(new Date(Date.now() - 29 * 86400000)));
      if (!this.to()) this.to.set(isoDay(new Date()));
      return; // attend « Appliquer »
    }
    if (p === 'all') {
      this.from.set('');
      this.to.set('');
    } else {
      this.from.set(isoDay(new Date(Date.now() - (Number(p) - 1) * 86400000)));
      this.to.set(isoDay(new Date()));
    }
    this.applyFilters();
  }

  toggleStatus(s: StatusFilter): void {
    this.status.set(this.status() === s ? 'all' : s);
    this.applyFilters();
  }

  toggleSort(): void {
    this.sort.set(this.sort() === 'desc' ? 'asc' : 'desc');
    this.applyFilters();
  }

  resetFilters(): void {
    this.status.set('all');
    this.search.set('');
    this.teamId.set('');
    this.wasteType.set('');
    this.planningFilterId.set('');
    this.planningRef.set('');
    this.collectorId.set('');
    this.collectorName.set('');
    this.sort.set('desc');
    this.setPeriode('30');
  }

  clearPlanningFilter(): void {
    this.planningFilterId.set('');
    this.planningRef.set('');
    this.applyFilters();
  }

  clearCollectorFilter(): void {
    this.collectorId.set('');
    this.collectorName.set('');
    this.applyFilters();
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
    const periode = (q.get('periode') as Periode) || '30';
    this.periode.set(['7', '30', '90', 'all', 'custom'].includes(periode) ? periode : '30');
    this.status.set((q.get('status') as StatusFilter) || 'all');
    this.search.set(q.get('search') || '');
    this.teamId.set(q.get('teamId') || '');
    this.wasteType.set(q.get('wasteType') || '');
    this.planningFilterId.set(q.get('planningId') || '');
    this.planningRef.set(q.get('planningRef') || '');
    this.collectorId.set(q.get('collectorId') || '');
    this.collectorName.set(q.get('collectorName') || '');
    this.sort.set(q.get('sort') === 'asc' ? 'asc' : 'desc');
    this.page.set(Math.max(1, Number(q.get('page')) || 1));
    this.pageSize.set([10, 20, 50, 100].includes(Number(q.get('pageSize'))) ? Number(q.get('pageSize')) : 20);
    if (this.periode() === 'custom') {
      this.from.set(q.get('from') || '');
      this.to.set(q.get('to') || '');
    } else if (this.periode() !== 'all') {
      this.from.set(isoDay(new Date(Date.now() - (Number(this.periode()) - 1) * 86400000)));
      this.to.set(isoDay(new Date()));
    }
  }

  private writeQueryParams(): void {
    const custom = this.periode() === 'custom';
    this.router.navigate([], {
      relativeTo: this.route,
      replaceUrl: true,
      queryParams: {
        periode: this.periode() === '30' ? null : this.periode(),
        from: custom ? this.from() || null : null,
        to: custom ? this.to() || null : null,
        status: this.status() === 'all' ? null : this.status(),
        search: this.search().trim() || null,
        teamId: this.teamId() || null,
        wasteType: this.wasteType() || null,
        planningId: this.planningFilterId() || null,
        planningRef: this.planningFilterId() ? this.planningRef() || null : null,
        collectorId: this.collectorId() || null,
        collectorName: this.collectorId() ? this.collectorName() || null : null,
        sort: this.sort() === 'desc' ? null : 'asc',
        page: this.page() === 1 ? null : this.page(),
        pageSize: this.pageSize() === 20 ? null : this.pageSize(),
      },
    });
  }

  // ─── Actions globales ──────────────────────────────────────────────────────

  exportCsv(): void {
    this.exporting.set(true);
    this.agencyService.exportAgencyCollecteHistory$(this.currentFilters()).subscribe({
      next: (blob) => {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = `historique-collectes-${this.from() || 'debut'}_${this.to() || isoDay(new Date())}.csv`;
        a.click();
        URL.revokeObjectURL(a.href);
        this.exporting.set(false);
        if (this.total() > 5000) {
          this.notifications.showWarning('Export partiel', "L'export est limité aux 5 000 premières lignes. Affinez les filtres pour tout exporter.");
        }
      },
      error: () => {
        this.exporting.set(false);
        this.notifications.showError('Erreur', "L'export CSV a échoué.");
      },
    });
  }

  backToCollectes(): void {
    this.router.navigate(['/dashboard/agency'], { queryParams: { tab: 'collections' } });
  }

  // ─── Actions par collecte ──────────────────────────────────────────────────

  openDetail(c: any): void {
    this.detail.set(c);
    this.obsEditing.set(false);
  }

  closeDetail(): void {
    this.detail.set(null);
    this.obsEditing.set(false);
    this.photoOpen.set(null);
  }

  planningId(c: any): string | null {
    return typeof c?.code === 'object' ? c.code?._id ?? null : c?.code ?? null;
  }

  openPlanning(c: any): void {
    const id = this.planningId(c);
    if (!id) return;
    this.router.navigate(['/planning/detail', id], withBreadcrumbTrail([
      { label: 'Collectes', route: '/dashboard/agency', queryParams: { tab: 'collections' } },
      { label: 'Historique des collectes', route: '/dashboard/agency/collectes/historique' },
    ]));
  }

  openClientHistory(c: any): void {
    const id = c?.clientId?._id;
    if (id) this.router.navigate(['/dashboard/agency/clients', id, 'historique']);
  }

  mapUrl(c: any): string | null {
    const loc = c?.collectedLocation;
    if (!loc?.latitude || !loc?.longitude) return null;
    return `https://www.openstreetmap.org/?mlat=${loc.latitude}&mlon=${loc.longitude}#map=18/${loc.latitude}/${loc.longitude}`;
  }

  /** L'observation n'est plus modifiable une fois la collecte réalisée (règle serveur). */
  canEditObservation(c: any): boolean {
    return !!c && c.status !== 'Collected' && c.status !== 'Completed';
  }

  startObservation(c: any): void {
    this.openDetail(c);
    this.obsReason.set(c.failureReason || '');
    this.obsComment.set(c.comment || '');
    this.obsEditing.set(true);
  }

  saveObservation(): void {
    const c = this.detail();
    if (!c) return;
    this.obsSaving.set(true);
    this.agencyService.setCollecteObservation$(c._id, {
      failureReason: this.obsReason(),
      comment: this.obsComment().trim(),
    }).subscribe({
      next: () => {
        const maj = { ...c, failureReason: this.obsReason() || undefined, comment: this.obsComment().trim() };
        this.items.set(this.items().map((i) => (i._id === c._id ? maj : i)));
        this.detail.set(maj);
        this.obsEditing.set(false);
        this.obsSaving.set(false);
        this.notifications.showSuccess('Observation enregistrée', 'La collecte a été mise à jour.');
      },
      error: (err) => {
        this.obsSaving.set(false);
        this.notifications.showError('Erreur', err?.error?.message ?? "Impossible d'enregistrer l'observation.");
      },
    });
  }

  // ─── Affichage ─────────────────────────────────────────────────────────────

  clientName(c: any): string {
    const u = c?.clientId;
    return u ? `${u.firstName ?? ''} ${u.lastName ?? ''}`.trim() || '—' : '—';
  }

  initials(c: any): string {
    const u = c?.clientId;
    return `${u?.firstName?.[0] ?? ''}${u?.lastName?.[0] ?? ''}`.toUpperCase() || '?';
  }

  teamName(c: any): string {
    return c?.executedByTeamName
      || (c?.code?.equipeIds || []).map((e: any) => e?.name).filter(Boolean).join(', ')
      || '';
  }

  personName(u: any): string {
    return u ? `${u.firstName ?? ''} ${u.lastName ?? ''}`.trim() : '';
  }

  failureLabel(v: string | undefined): string {
    return FAILURE_REASONS.find((r) => r.value === v)?.label ?? v ?? '';
  }

  wasteLabel(list: string[] | undefined): string {
    return (list || []).map((w) => WASTE_LABELS[w] ?? w).join(', ');
  }

  photoSrc(p: string): string | null {
    return resolvePhotoUrl(p);
  }

  stars(n: number): number[] {
    return Array.from({ length: Math.max(0, Math.min(5, Math.round(n || 0))) });
  }
}
