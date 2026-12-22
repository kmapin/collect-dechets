import {
  Component, OnInit, OnDestroy, signal, computed, inject,
  ViewChild, ElementRef,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';
import { TimelineModule } from 'primeng/timeline';
import { ChartModule } from 'primeng/chart';
import { TagModule } from 'primeng/tag';
import { ToastModule } from 'primeng/toast';
import { TooltipModule } from 'primeng/tooltip';
import { SkeletonModule } from 'primeng/skeleton';
import { MessageService } from 'primeng/api';
import { forkJoin } from 'rxjs';
import * as L from 'leaflet';
import { PlanningService } from '../services/planning.service';
import { Planning, TeamApi, PlanningTeamShare, describeRecurrence } from '../models/planning.model';
import { AgencyService } from '../../../services/agency.service';
import { TerritoryHttpService } from '../../../services/territory-http.service';
import { Arrondissement, City, Quartier, Sector } from '../../../models/countries-org.model';
import { formatFrDate, formatFrDateTime } from '../../../shared/format.util';
import { Breadcrumb, BreadcrumbItem } from '../../../shared/breadcrumb/breadcrumb';
import { AuthService } from '../../../services/auth.service';
import { dashboardRouteForRole, dashboardLabelForRole } from '../../../shared/notification-route.util';
import { ConfirmDialogService } from '../../../services/confirm-dialog.service';
import { readBreadcrumbTrail } from '../../../shared/breadcrumb-trail.util';
import { ScrollLockDirective } from '../../../shared/scroll-lock.directive';
import { resolvePhotoUrls } from '../../../shared/photo-url.util';
interface Incident {
  id: string; severity: 'critical' | 'warning' | 'info';
  title: string; description: string; reporter: string;
  reportedAt: string; resolved: boolean; resolvedAt?: string;
  /** T47 — photos jointes (adresses affichables). */
  photos: string[];
}
interface ActivityEvent {
  date: string; icon: string; color: string; title: string; detail: string;
}

interface PlanningCollecte {
  id: string; clientId: string; clientName: string; clientLocation: string; status: string;
  failureReason: string | null; comment: string | null;
  latitude: number | null; longitude: number | null;
  newDate: string | null;
  /** T25 — équipe chargée de cette collecte. */
  teamId: string | null; teamName: string;
}
type CoverageTerritoryLevel = 'ville' | 'arrondissement' | 'secteur' | 'quartier';
interface CoverageTerritory {
  id: string;
  parentId: string | undefined;
  level: CoverageTerritoryLevel;
  name: string;
  latitude: number | null;
  longitude: number | null;
}
interface PlanningStats {
  totalHouseholds: number; householdsCollected: number; completionRate: number;
}
const FAILURE_REASON_LABELS: Record<string, string> = {
  CLIENT_ABSENT: 'Client absent', ACCESS_IMPOSSIBLE: 'Accès impossible',
  CONTAINER_ABSENT: 'Bac/container absent', VEHICLE_PROBLEM: 'Problème véhicule',
  WEATHER: 'Intempéries', OTHER: 'Autre',
};
interface Notification {
  id: string; channel: 'sms' | 'email' | 'app';
  recipient: string; message: string;
  sentAt: string; status: 'sent' | 'delivered' | 'read' | 'failed';
}

@Component({
  selector: 'app-planning-detail',
  standalone: true,
  imports: [
    CommonModule, FormsModule, RouterLink, MatIconModule,
    TimelineModule, ChartModule, TagModule, ToastModule, TooltipModule, SkeletonModule,
    Breadcrumb,
    ScrollLockDirective,
  ],
  providers: [MessageService],
  templateUrl: './planning-detail.html',
  styleUrl: './planning-detail.scss',
})
export class PlanningDetailComponent implements OnInit, OnDestroy {
  @ViewChild('mapEl')
  set mapElRef(element: ElementRef<HTMLDivElement> | undefined) {
    if (element && !this.leafletMap) this._initMap(element.nativeElement);
  }

  private route        = inject(ActivatedRoute);
  private router       = inject(Router);
  private svc          = inject(PlanningService);
  private msg          = inject(MessageService);
  private agencySvc    = inject(AgencyService);
  private territorySvc = inject(TerritoryHttpService);
  private auth         = inject(AuthService);
  private confirmDialog = inject(ConfirmDialogService);

  private leafletMap?: L.Map;

  // ── Formatage de dates ─────
  formatFrDate     = formatFrDate;
  formatFrDateTime = formatFrDateTime;
  readonly todayIso = new Date().toISOString().slice(0, 10);

  // ── State ─────────────────────────────────────────────────────
  agencyName    = signal('');
  isLoading     = signal(true);
  notFound      = signal(false);
  activeSection = signal('info');
  isActioning   = signal(false);
  planning      = signal<Planning | null>(null);
  isCoveragePlanning = computed(() => {
    const type = this.planning()?.type;
    return type === 'zone' || type === 'secteur';
  });
  isLoadingCoverage = signal(false);
  coverageMarkerCount = signal(0);
  coverageMapError = signal<string | null>(null);
  private coverageTerritories: CoverageTerritory[] = [];

  // Chemin réel emprunté pour arriver ici (ex: depuis l'historique d'un client),
  // transporté via router state — voir shared/breadcrumb-trail.util.ts. Absent
  // si on arrive directement (liste des plannings, URL, notification, ...).
  private incomingTrail = readBreadcrumbTrail();

  breadcrumbItems = computed<BreadcrumbItem[]>(() => [
    { label: dashboardLabelForRole(this.auth.getCurrentUser()?.role), route: dashboardRouteForRole(this.auth.getCurrentUser()?.role), icon: 'home' },
    ...(this.incomingTrail ?? [{ label: 'Planning', route: '/planning/dashboard' }]),
    { label: this.planning()?.reference ?? 'Détails du planning' },
  ]);

  planningStats     = signal<PlanningStats>({ totalHouseholds: 0, householdsCollected: 0, completionRate: 0 });
  isLoadingStats    = signal(false);
  collectes         = signal<PlanningCollecte[]>([]);
  isLoadingCollectes = signal(false);
  missedCollectes   = computed(() => this.collectes().filter(c => c.status === 'Missed'));
  savingObservationId = signal<string | null>(null);
  retryingId          = signal<string | null>(null);
  cancellingId        = signal<string | null>(null);

  readonly failureReasonOptions = Object.entries(FAILURE_REASON_LABELS).map(([value, label]) => ({ value, label }));
  failureReasonLabel(code: string | null): string {
    return code ? (FAILURE_REASON_LABELS[code] ?? code) : '—';
  }

  // ── Collectes : switch carte/tableau, filtres, pagination — 100% client-side, la
  // liste complète est déjà chargée en un seul appel (voir _loadCollectes) exactement
  // comme le modèle déjà utilisé pour Clients/Employés dans agency-dashboard.ts.
  collecteViewMode      = signal<'card' | 'table'>('table');
  collecteSearch        = signal('');
  collecteStatusFilter  = signal<'all' | 'Collected' | 'Missed'>('all');
  collectePage          = signal(1);
  collecteItemsPerPage  = signal(10);

  filteredCollectes = computed(() => {
    const terme = this.collecteSearch().trim().toLowerCase();
    const statut = this.collecteStatusFilter();
    return this.collectes().filter((c) => {
      if (statut !== 'all' && c.status !== statut) return false;
      if (!terme) return true;
      return c.clientName.toLowerCase().includes(terme) || c.clientLocation.toLowerCase().includes(terme);
    });
  });
  collectesTotalItems = computed(() => this.filteredCollectes().length);
  collectesTotalPages = computed(() => Math.max(1, Math.ceil(this.collectesTotalItems() / this.collecteItemsPerPage())));
  pagedCollectes = computed(() => {
    const page = Math.min(this.collectePage(), this.collectesTotalPages());
    const start = (page - 1) * this.collecteItemsPerPage();
    return this.filteredCollectes().slice(start, start + this.collecteItemsPerPage());
  });

  changeCollecteStatusFilter(statut: 'all' | 'Collected' | 'Missed'): void {
    this.collecteStatusFilter.set(statut);
    this.collectePage.set(1);
  }
  onCollecteSearchChange(terme: string): void {
    this.collecteSearch.set(terme);
    this.collectePage.set(1);
  }
  changeCollecteItemsPerPage(taille: number): void {
    this.collecteItemsPerPage.set(taille);
    this.collectePage.set(1);
  }
  goToCollectePage(page: number): void {
    if (page >= 1 && page <= this.collectesTotalPages()) this.collectePage.set(page);
  }
  nextCollectePage(): void { this.goToCollectePage(this.collectePage() + 1); }
  previousCollectePage(): void { this.goToCollectePage(this.collectePage() - 1); }
  getCollectePaginationPages(): number[] {
    const pages: number[] = [];
    const maxPagesToShow = 5;
    const half = Math.floor(maxPagesToShow / 2);
    const total = this.collectesTotalPages();
    let start = Math.max(1, this.collectePage() - half);
    const end = Math.min(total, start + maxPagesToShow - 1);
    if (end - start + 1 < maxPagesToShow) start = Math.max(1, end - maxPagesToShow + 1);
    for (let i = start; i <= end; i += 1) pages.push(i);
    return pages;
  }
  getCollecteEndItemNumber(): number {
    return Math.min(this.collectePage() * this.collecteItemsPerPage(), this.collectesTotalItems());
  }

  // ── Teams (real API data) ─────────────────────────────────────
  allTeams         = signal<TeamApi[]>([]);
  isLoadingTeams   = signal(false);
  addTeamOpen      = signal(false);
  teamSaving       = signal(false);
  teamSearch       = signal('');

  /** T25 — toutes les équipes du planning, dans l'ordre de répartition. */
  assignedTeams = computed(() => {
    const p = this.planning();
    const ids = p?.equipeIds?.length ? p.equipeIds : (p?.teamId ? [p.teamId] : []);
    return ids
      .map(id => this.allTeams().find(x => x._id === id))
      .filter((t): t is TeamApi => !!t);
  });
  /** Un planning individuel n'a qu'une équipe ; les autres types peuvent en cumuler. */
  multiTeamAllowed = computed(() => this.planning()?.type !== 'individuel');
  availableTeams = computed(() => {
    const ids = this.assignedTeams().map(t => t._id);
    const q   = this.teamSearch().toLowerCase();
    return this.allTeams()
      .filter(t => !ids.includes(t._id))
      .filter(t => !q || t.name.toLowerCase().includes(q));
  });
  canEditTeams = computed(() =>
    ['brouillon', 'planifie'].includes(this.planning()?.status ?? '')
  );

  // ── Mock detail data (incidents, activities, notifications) ───
  incidents     = signal<Incident[]>([]);
  incidentsViewMode = signal<'card' | 'table'>('table');
  activities    = signal<ActivityEvent[]>([]);
  notifications = signal<Notification[]>([]);

  // ── Computed ──────────────────────────────────────────────────
  statusColor = computed(() => {
    const m: Record<string, string> = {
      brouillon: '#94a3b8', planifie: '#3b82f6', en_cours: '#f59e0b',
      termine: '#16a34a', annule: '#ef4444',
    };
    return m[this.planning()?.status ?? ''] ?? '#64748b';
  });

  statusLabel = computed(() => {
    const m: Record<string, string> = {
      brouillon: 'Brouillon', planifie: 'Planifié', en_cours: 'En cours',
      termine: 'Terminé', annule: 'Annulé',
    };
    return m[this.planning()?.status ?? ''] ?? '—';
  });

  typeLabel = computed(() => {
    const m: Record<string, string> = {
      individuel: 'Client individuel', groupe: 'Groupe', zone: 'Par zone', secteur: 'Par secteur',
    };
    return m[this.planning()?.type ?? ''] ?? '—';
  });

  typeIcon = computed(() => {
    return ({ individuel: 'person', groupe: 'groups', zone: 'map', secteur: 'grid_view' } as Record<string,string>)[this.planning()?.type ?? ''] ?? 'list_alt';
  });

  typeColor = computed(() => {
    return ({ individuel: '#3b82f6', groupe: '#8b5cf6', zone: '#16a34a', secteur: '#f59e0b' } as Record<string,string>)[this.planning()?.type ?? ''] ?? '#64748b';
  });

  frequencyLabel = computed(() => {
    const m: Record<string, string> = { unique: 'Collecte unique', quotidien: 'Quotidien', hebdomadaire: 'Hebdomadaire', bimensuel: 'Bimensuel', mensuel: 'Mensuel', personnalise: 'Personnalisée' };
    const p = this.planning();
    if (!p?.frequency) return '—';
    // T26 — jours de semaine, intervalle personnalisé et date de fin.
    return describeRecurrence(p.frequency, p, f => m[f] ?? f);
  });


  locationLabel = computed(() => this.planning()?.locationLabel ?? '—');

  criticalIncidents = computed(() => this.incidents().filter(i => i.severity === 'critical' && !i.resolved).length);


  notificationSummary = computed(() => {
    const notifs = this.notifications();
    if (!notifs.length) return null;
    const recipients = new Set(notifs.map(n => n.recipient));
    const lastSentAt = notifs.reduce((latest, n) => (!latest || n.sentAt > latest ? n.sentAt : latest), '' as string);
    return { count: notifs.length, recipientCount: recipients.size, lastSentAt };
  });

  canResendNotifications = computed(() =>
    this.planning()?.status !== 'brouillon' && this.notifications().length === 0
  );

  // ── Notifications : switch carte/tableau, filtres, pagination — même modèle
  // client-side que les Collectes ci-dessus (liste déjà chargée en une fois).
  notifViewMode     = signal<'card' | 'table'>('table');
  notifSearch       = signal('');
  notifStatusFilter = signal<'all' | 'sent' | 'delivered' | 'read' | 'failed'>('all');
  notifPage         = signal(1);
  notifItemsPerPage = signal(10);

  filteredNotifications = computed(() => {
    const terme = this.notifSearch().trim().toLowerCase();
    const statut = this.notifStatusFilter();
    return this.notifications().filter((n) => {
      if (statut !== 'all' && n.status !== statut) return false;
      if (!terme) return true;
      return n.recipient.toLowerCase().includes(terme) || n.message.toLowerCase().includes(terme);
    });
  });
  notifsTotalItems = computed(() => this.filteredNotifications().length);
  notifsTotalPages = computed(() => Math.max(1, Math.ceil(this.notifsTotalItems() / this.notifItemsPerPage())));
  pagedNotifications = computed(() => {
    const page = Math.min(this.notifPage(), this.notifsTotalPages());
    const start = (page - 1) * this.notifItemsPerPage();
    return this.filteredNotifications().slice(start, start + this.notifItemsPerPage());
  });

  changeNotifStatusFilter(statut: 'all' | 'sent' | 'delivered' | 'read' | 'failed'): void {
    this.notifStatusFilter.set(statut);
    this.notifPage.set(1);
  }
  onNotifSearchChange(terme: string): void {
    this.notifSearch.set(terme);
    this.notifPage.set(1);
  }
  changeNotifItemsPerPage(taille: number): void {
    this.notifItemsPerPage.set(taille);
    this.notifPage.set(1);
  }
  goToNotifPage(page: number): void {
    if (page >= 1 && page <= this.notifsTotalPages()) this.notifPage.set(page);
  }
  nextNotifPage(): void { this.goToNotifPage(this.notifPage() + 1); }
  previousNotifPage(): void { this.goToNotifPage(this.notifPage() - 1); }
  getNotifPaginationPages(): number[] {
    const pages: number[] = [];
    const maxPagesToShow = 5;
    const half = Math.floor(maxPagesToShow / 2);
    const total = this.notifsTotalPages();
    let start = Math.max(1, this.notifPage() - half);
    const end = Math.min(total, start + maxPagesToShow - 1);
    if (end - start + 1 < maxPagesToShow) start = Math.max(1, end - maxPagesToShow + 1);
    for (let i = start; i <= end; i += 1) pages.push(i);
    return pages;
  }
  getNotifEndItemNumber(): number {
    return Math.min(this.notifPage() * this.notifItemsPerPage(), this.notifsTotalItems());
  }

  isResendingNotifications = signal(false);

  resendNotifications(): void {
    const id = this.planning()?.id;
    if (!id) return;
    this.isResendingNotifications.set(true);
    this.svc.sendPlanningNotification(id, 'all').subscribe({
      next: () => {
        this.msg.add({ severity: 'success', summary: 'Notifications renvoyées', detail: 'Les destinataires ont été notifiés.' });
        this._loadExecutionIncidentsNotifications(id);
        this.isResendingNotifications.set(false);
      },
      error: () => {
        this.msg.add({ severity: 'error', summary: 'Échec', detail: "Le renvoi de la notification a échoué." });
        this.isResendingNotifications.set(false);
      },
    });
  }

  // ── Can perform transitions ───────────────────────────────────
  canPublish  = computed(() => this.planning()?.status === 'brouillon');
  canStart    = computed(() => this.planning()?.status === 'planifie');
  canComplete = computed(() => this.planning()?.status === 'en_cours');
  // T38 — un brouillon peut être annulé (il garde sa trace), pas seulement supprimé.
  canCancel   = computed(() => ['brouillon', 'planifie', 'en_cours'].includes(this.planning()?.status ?? ''));
  canDelete   = computed(() => ['brouillon', 'annule'].includes(this.planning()?.status ?? ''));

  // ── Charts ────────────────────────────────────────────────────

  completionChartData = computed(() => {
    const s = this.planningStats();
    return {
      labels: ['Collectés', 'Restants'],
      datasets: [{ data: [s.householdsCollected, s.totalHouseholds - s.householdsCollected], backgroundColor: ['#16a34a', '#f1f5f9'], borderWidth: 0 }],
    };
  });
  completionChartOpts = {
    responsive: true, maintainAspectRatio: false, cutout: '72%',
    plugins: { legend: { display: false } },
  };

  // ── Lifecycle ─────────────────────────────────────────────────
  ngOnInit(): void {
    const id = this.route.snapshot.paramMap.get('id') ?? '';
    this._fetchPlanning(id);
    this._loadTeams();
  }

  ngOnDestroy(): void {
    this.leafletMap?.remove();
    this.leafletMap = undefined;
  }


  private _fetchPlanning(id: string): void {
    this.svc.getPlanning(id).subscribe({
      next: (p) => {
        this.planning.set(p);
        this._buildActivities(p);
        this._loadExecutionIncidentsNotifications(id);
        this._loadAgencyName(p.agencyId);
        if (p.type === 'zone' || p.type === 'secteur') this._loadCoverageTerritories();
        this.isLoading.set(false);
      },
      error: () => {
        this.notFound.set(true);
        this.isLoading.set(false);
      },
    });
  }

 
  private _loadStats(planningId: string): void {
    this.isLoadingStats.set(true);
    this.svc.getPlanningStats(planningId).subscribe({
      next: stats => {
        this.planningStats.set({
          totalHouseholds: stats.totalHouseholds ?? 0,
          householdsCollected: stats.householdsCollected ?? 0,
          completionRate: stats.completionRate ?? 0,
        });
        this.isLoadingStats.set(false);
      },
      error: () => this.isLoadingStats.set(false),
    });
  }

  private _loadCollectes(planningId: string): void {
    this.isLoadingCollectes.set(true);
    this.svc.getPlanningCollectes(planningId).subscribe({
      next: list => {
        this.collectes.set(list.map((c: any) => this._mapCollecte(c)));
        this.isLoadingCollectes.set(false);
        this._renderCollectePoints();
        this._loadRepartition(planningId);
      },
      error: () => this.isLoadingCollectes.set(false),
    });
  }

  private _mapCollecte(c: any): PlanningCollecte {
    const client = c.clientId;
    const serviceLocation = typeof c.serviceLocationId === 'object' ? c.serviceLocationId : null;
    const serviceAddress = serviceLocation?.address;
    const clientAddress = client?.address;
    const serviceLocationAddress = [
      serviceAddress?.doorNumber,
      serviceAddress?.street,
      serviceAddress?.neighborhood,
      serviceAddress?.sector,
      serviceAddress?.arrondissement,
      serviceAddress?.city,
    ].filter(Boolean).join(', ');
    const clientAddressLabel = [
      clientAddress?.doorNumber,
      clientAddress?.street,
      clientAddress?.neighborhood,
      clientAddress?.sector,
      clientAddress?.arrondissement,
      clientAddress?.city,
    ].filter(Boolean).join(', ');
    const clientLocation = [
      serviceLocation?.name,
      serviceLocationAddress,
    ].filter(Boolean).join(' — ') || clientAddressLabel;
    const locationCoordinates = serviceAddress?.latitude != null && serviceAddress?.longitude != null
      ? serviceAddress
      : clientAddress;

    return {
      id: c._id,
      clientId: typeof client === 'string' ? client : client?._id,
      clientName: client?.firstName ? `${client.firstName} ${client.lastName}` : '—',
      clientLocation,
      status: c.status,
      failureReason: c.failureReason ?? null,
      comment: c.comment ?? null,
      latitude: typeof locationCoordinates?.latitude === 'number' ? locationCoordinates.latitude : null,
      longitude: typeof locationCoordinates?.longitude === 'number' ? locationCoordinates.longitude : null,
      newDate: this.todayIso,
      teamId: c.executedByTeamId ? (typeof c.executedByTeamId === 'string' ? c.executedByTeamId : c.executedByTeamId._id) : null,
      teamName: typeof c.executedByTeamId === 'object' && c.executedByTeamId
        ? (c.executedByTeamId.name || c.executedByTeamId.code || 'Équipe')
        : (this.allTeams().find(t => t._id === c.executedByTeamId)?.name ?? ''),
    };
  }

  // ── T25 — répartition des collectes entre les équipes ─────────
  teamShares     = signal<PlanningTeamShare[]>([]);
  reassigningId  = signal<string | null>(null);

  /** Plusieurs équipes : la colonne et la réaffectation n'ont de sens qu'à partir de deux. */
  hasMultipleTeams = computed(() => (this.planning()?.equipeIds?.length ?? 0) > 1);
  /** Réaffectation possible tant que la tournée n'est ni clôturée ni annulée. */
  canReassign = computed(() => ['planifie', 'en_cours'].includes(this.planning()?.status ?? ''));

  /** Nombre de collectes attribuées à une équipe (0 si inconnue). */
  teamShareTotal(teamId: string): number {
    return this.teamShares().find(s => s.teamId === teamId)?.total ?? 0;
  }

  private _loadRepartition(planningId: string): void {
    if (!this.hasMultipleTeams()) { this.teamShares.set([]); return; }
    this.svc.getPlanningRepartition(planningId).subscribe(shares => this.teamShares.set(shares));
  }

  /** Déplace une collecte programmée vers une autre équipe du planning. */
  reassignCollecte(c: PlanningCollecte, teamId: string): void {
    const pid = this.planning()?.id;
    if (!pid || !teamId || teamId === c.teamId || this.reassigningId()) return;
    this.reassigningId.set(c.id);
    this.svc.reassignCollectes(pid, [c.id], teamId).subscribe({
      next: () => {
        const name = this.allTeams().find(t => t._id === teamId)?.name ?? 'Équipe';
        this.updateCollecteField(c.id, { teamId, teamName: name });
        this.msg.add({ severity: 'success', summary: 'Collecte réaffectée', detail: `${c.clientName} → ${name}` });
        this.reassigningId.set(null);
        this._loadRepartition(pid);
      },
      error: err => {
        this.msg.add({ severity: 'error', summary: 'Erreur', detail: err?.error?.error?.message ?? err?.error?.message ?? 'Réaffectation impossible', life: 5000 });
        this.reassigningId.set(null);
      },
    });
  }

  updateCollecteField(id: string, patch: Partial<PlanningCollecte>): void {
    this.collectes.update(list => list.map(c => c.id === id ? { ...c, ...patch } : c));
  }

  
  saveObservation(c: PlanningCollecte): void {
    this.savingObservationId.set(c.id);
    this.svc.setCollecteObservation(c.id, { failureReason: c.failureReason || undefined, comment: c.comment || undefined }).subscribe({
      next: () => {
        this.msg.add({ severity: 'success', summary: 'Observation enregistrée' });
        this.savingObservationId.set(null);
      },
      error: (err) => {
        this.msg.add({ severity: 'error', summary: 'Erreur', detail: err?.error?.message ?? "Impossible d'enregistrer l'observation" });
        this.savingObservationId.set(null);
      },
    });
  }

 
  retryCollecte(c: PlanningCollecte): void {
    const p = this.planning();
    if (!p || this.retryingId()) return;
    this.retryingId.set(c.id);
    this.svc.retryCollecte(p.id, c.id, c.newDate).subscribe({
      next: () => {
        
        const detail = c.newDate
          ? `${c.clientName} sera retentée le ${this.formatFrDate(c.newDate)}.`
          : `${c.clientName} sera retentée.`;
        this.msg.add({ severity: 'success', summary: 'Collecte remise en programmation', detail });
        this._loadCollectes(p.id);
        this._loadStats(p.id);
        this.retryingId.set(null);
      },
      error: (err) => {
        this.msg.add({ severity: 'error', summary: 'Erreur', detail: err?.error?.error?.message ?? 'Impossible de retenter cette collecte' });
        this.retryingId.set(null);
      },
    });
  }

  /** Annule UNE collecte encore "Scheduled" (jamais le planning entier, voir cancelPlanning
   * dans le footer de la page) — réversible via "Replanifier" une fois annulée. */
  async cancelCollecte(c: PlanningCollecte): Promise<void> {
    const p = this.planning();
    if (!p || this.cancellingId()) return;
    const ok = await this.confirmDialog.confirm({
      title: 'Annuler cette collecte ?',
      message: `La collecte de ${c.clientName} prévue aujourd'hui sera annulée. Vous pourrez la replanifier ensuite si besoin.`,
      variant: 'danger',
      confirmLabel: 'Annuler la collecte',
      cancelLabel: 'Retour',
    });
    if (!ok) return;

    this.cancellingId.set(c.id);
    this.svc.cancelCollecte(p.id, c.id).subscribe({
      next: () => {
        this.msg.add({ severity: 'warn', summary: 'Collecte annulée', detail: `${c.clientName} a été retiré(e) du planning du jour.` });
        this._loadCollectes(p.id);
        this._loadStats(p.id);
        this.cancellingId.set(null);
      },
      error: (err) => {
        this.msg.add({ severity: 'error', summary: 'Erreur', detail: err?.error?.error?.message ?? 'Impossible d\'annuler cette collecte' });
        this.cancellingId.set(null);
      },
    });
  }

  // ── Exécution / Incidents / Notifications (données réelles) ────
  private _loadExecutionIncidentsNotifications(planningId: string): void {
    this._loadStats(planningId);
    this._loadCollectes(planningId);

   
    this.svc.getPlanningSignalements(planningId).subscribe(signalements => {
      this.incidents.set(signalements.map((s: any) => this._mapSignalementToIncident(s)));
    });

    this.svc.getPlanningNotifications(planningId).subscribe(notifs => {
      this.notifications.set(notifs.map((n: any) => ({
        id:        n._id,
        channel:   'app',
        recipient: n.user?.firstName ? `${n.user.firstName} ${n.user.lastName}` : 'Utilisateur',
        message:   n.message,
        sentAt:    n.createdAt,
        status:    n.read ? 'read' : 'sent',
      })));
    });
  }

  // ── Teams loader ─────────────────────────────────────────────
  private _loadTeams(): void {
    this.isLoadingTeams.set(true);
    this.svc.getTeamsForAgency().subscribe({
      next:  teams => { this.allTeams.set(teams); this.isLoadingTeams.set(false); },
      error: ()    => this.isLoadingTeams.set(false),
    });
  }

  // ── Agency name loader ────────────────────────────────────────
  // Prend l'agencyId du PLANNING affiché (this.planning()?.agencyId), jamais
  // this.svc.agencyId (l'agence du VIEWER connecté, dérivée de son propre profil en
  // localStorage) : pour un super_admin/municipality consultant un planning, agencyId
  // vaut toujours '' côté viewer (rôles sans agence propre), donc agencyName restait
  // vide pour toujours et le PDF retombait sur le fallback 'SAHELYS' — alors même que
  // le planning affiché appartient bien à une agence réelle.
  private _loadAgencyName(agencyId?: string): void {
    if (!agencyId) return;
    this.agencySvc.getAgencyByIdFromApi(agencyId).subscribe({
      next:  res => { if (res?.data?.name) this.agencyName.set(res.data.name); },
      error: ()  => {},
    });
  }

  // ── Team add / remove ─────────────────────────────────────────
  openAddTeamDrawer(): void {
    this.teamSearch.set('');
    this.addTeamOpen.set(true);
  }

  assignTeam(teamId: string): void {
    const pid = this.planning()?.id;
    if (!pid || this.teamSaving()) return;
    this.teamSaving.set(true);
    this.svc.addTeamToPlanning(pid, teamId).subscribe({
      next: p => {
        this.planning.update(prev => prev ? { ...prev, teamId: p.teamId, equipeIds: p.equipeIds, teams: p.teams } : prev);
        this.msg.add({ severity: 'success', summary: 'Équipe affectée', detail: `${this.allTeams().find(t => t._id === teamId)?.name ?? teamId} assignée` });
        this.teamSaving.set(false);
        this.addTeamOpen.set(false);
      },
      error: err => {
        this.msg.add({ severity: 'error', summary: 'Erreur', detail: err?.error?.message ?? 'Assignation impossible', life: 5000 });
        this.teamSaving.set(false);
      },
    });
  }

  removeTeam(teamId?: string): void {
    const pid = this.planning()?.id;
    if (!pid || this.teamSaving()) return;
    this.teamSaving.set(true);
    this.svc.removeTeamFromPlanning(pid, teamId).subscribe({
      next: p => {
        this.planning.update(prev => prev ? { ...prev, teamId: p.teamId, equipeIds: p.equipeIds, teams: p.teams } : prev);
        this.teamSaving.set(false);
      },
      error: err => {
        this.msg.add({ severity: 'error', summary: 'Erreur', detail: err?.error?.message ?? 'Impossible de retirer l\'équipe' });
        this.teamSaving.set(false);
      },
    });
  }

  teamMembersCount(t: TeamApi): number { return t.members?.length ?? t.collectors?.length ?? 0; }

  // ── Équipe affectée : switch carte/tableau (au plus 1 ligne — un seul teamId par
  // planning, voir assignedTeams() — donc pas de pagination/filtre ici). ──
  teamViewMode = signal<'card' | 'table'>('table');

  teamMembersNames(t: TeamApi): string {
    return t.members?.length ? t.members.map((m) => m.name).join(', ') : '—';
  }
  teamVehicleLabel(t: TeamApi): string {
    const v = t.vehicleId;
    return v && typeof v === 'object' ? `${v.plate} · ${v.model}` : '—';
  }

  teamStatusBadgeColor(status: string): string {
    return ({ active: '#16a34a', on_mission: '#f59e0b', inactive: '#ef4444', maintenance: '#64748b' } as Record<string,string>)[status] ?? '#94a3b8';
  }
  teamStatusBadgeLabel(status: string): string {
    return ({ active: 'Disponible', on_mission: 'En mission', inactive: 'Indisponible', maintenance: 'Maintenance' } as Record<string,string>)[status] ?? status;
  }

  // ── Scroll to section ─────────────────────────────────────────
  scrollTo(id: string): void {
    this.activeSection.set(id);
    document.getElementById('section-' + id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  // ── Status transitions ────────────────────────────────────────
  publishPlanning(): void {
    const p = this.planning();
    if (!p || this.isActioning()) return;
    this.isActioning.set(true);
    this.svc.publishPlanning(p.id).subscribe({
      next: (res) => {
        this.planning.update(prev => prev ? { ...prev, status: res.data?.planningStatus ?? 'planifie', publishedAt: res.data?.publishedAt ?? prev.publishedAt } : prev);
        if (this.planning()) this._buildActivities(this.planning()!);
        this.msg.add({ severity: 'success', summary: 'Publié', detail: `Planning "${p.reference}" planifié avec succès` });
        this.isActioning.set(false);
      },
      error: (err) => {
        this.msg.add({ severity: 'error', summary: 'Erreur', detail: err?.error?.error?.message ?? 'Impossible de publier' });
        this.isActioning.set(false);
      },
    });
  }

  async startPlanning(): Promise<void> {
    const p = this.planning();
    if (!p || this.isActioning()) return;
    const ok = await this.confirmDialog.confirm({
      title: 'Démarrer ce planning ?',
      message: `Le planning ${p.reference} – ${p.libelle} sera passé en cours. Les équipes seront notifiées.`,
      icon: 'play_circle',
      variant: 'primary',
      confirmLabel: 'Confirmer le démarrage',
    });
    if (!ok) return;
    this.isActioning.set(true);
    this.svc.startPlanning(p.id).subscribe({
      next: (res) => {
        this.planning.update(prev => prev ? { ...prev, status: res.data?.planningStatus ?? 'en_cours', startedAt: res.data?.startedAt ?? prev.startedAt } : prev);
        if (this.planning()) this._buildActivities(this.planning()!);
        this.msg.add({ severity: 'info', summary: 'Démarré', detail: `Planning "${p.reference}" en cours` });
        this._signalerClientsExclus(res.data?.skipped);
        this.isActioning.set(false);
      },
      error: (err) => {
        this.msg.add({ severity: 'error', summary: 'Erreur', detail: err?.error?.error?.message ?? 'Impossible de démarrer' });
        this.isActioning.set(false);
      },
    });
  }

  /** Rend visible ce qui jusqu'ici ne vivait que dans les logs serveur (voir
   * planning._skippedSummary, services/planning.js::startPlanning) : des clients du
   * planning peuvent être exclus de la génération de Collecte sans que l'agence le sache
   * — couverture de zone non confirmée,
   . */
  private _signalerClientsExclus(skipped: { skippedNoLocation?: number; skippedIneligible?: number; skippedDuplicate?: number; details?: Array<{ reason?: string }> } | null | undefined): void {
    const total = (skipped?.skippedNoLocation ?? 0) + (skipped?.skippedIneligible ?? 0) + (skipped?.skippedDuplicate ?? 0);
    if (total <= 0) return;
    const raisons = Array.from(new Set((skipped?.details || []).map((d) => d.reason).filter(Boolean)));
    this.msg.add({
      severity: 'warn',
      summary: `${total} client(s) non inclus dans cette collecte`,
      detail: raisons.join(' · ') || 'Voir les détails du planning pour en savoir plus.',
      sticky: true,
    });
  }

  async completePlanning(): Promise<void> {
    const p = this.planning();
    if (!p || this.isActioning()) return;
    const ok = await this.confirmDialog.confirm({
      title: 'Terminer ce planning ?',
      message: `Le planning ${p.reference} – ${p.libelle} sera marqué comme terminé. Cette action est irréversible.`,
      icon: 'task_alt',
      variant: 'success',
      confirmLabel: 'Confirmer la fin',
    });
    if (!ok) return;
    this.isActioning.set(true);
    this.svc.completePlanning(p.id).subscribe({
      next: (res) => {
        this.planning.update(prev => prev ? { ...prev, status: res.data?.planningStatus ?? 'termine', completedAt: res.data?.completedAt ?? prev.completedAt } : prev);
        if (this.planning()) this._buildActivities(this.planning()!);
        this.msg.add({ severity: 'success', summary: 'Terminé', detail: `Planning "${p.reference}" complété` });
        this.isActioning.set(false);
      },
      error: (err) => {
        this.msg.add({ severity: 'error', summary: 'Erreur', detail: err?.error?.error?.message ?? 'Impossible de terminer' });
        this.isActioning.set(false);
      },
    });
  }

  async cancelPlanning(): Promise<void> {
    const p = this.planning();
    if (!p || this.isActioning()) return;
    const ok = await this.confirmDialog.confirm({
      title: 'Annuler ce planning ?',
      message: `Cette action est irréversible. Le planning ${p.reference} sera marqué comme annulé.`,
      icon: 'cancel',
      variant: 'danger',
      confirmLabel: "Confirmer l'annulation",
    });
    if (!ok) return;
    this.isActioning.set(true);
    this.svc.cancelPlanning(p.id).subscribe({
      next: (res) => {
        this.planning.update(prev => prev ? { ...prev, status: res.data?.planningStatus ?? 'annule', cancelledAt: res.data?.cancelledAt ?? prev.cancelledAt } : prev);
        if (this.planning()) this._buildActivities(this.planning()!);
        const nbCollectes = res.data?.collectesAnnuleesCount ?? 0;
        const detail = nbCollectes > 0
          ? `Planning "${p.reference}" annulé — ${nbCollectes} collecte(s) en attente également annulée(s)`
          : `Planning "${p.reference}" annulé`;
        this.msg.add({ severity: 'warn', summary: 'Annulé', detail });
        this.isActioning.set(false);
      },
      error: (err) => {
        this.msg.add({ severity: 'error', summary: 'Erreur', detail: err?.error?.error?.message ?? 'Impossible d\'annuler' });
        this.isActioning.set(false);
      },
    });
  }

  async deletePlanning(): Promise<void> {
    const p = this.planning();
    if (!p || this.isActioning()) return;
    const ok = await this.confirmDialog.confirm({
      title: 'Supprimer ce planning ?',
      message: `Le planning ${p.reference} sera définitivement supprimé. Cette action est irréversible.`,
      icon: 'delete_forever',
      variant: 'danger',
      confirmLabel: 'Supprimer définitivement',
    });
    if (!ok) return;
    this.isActioning.set(true);
    this.svc.deletePlanning(p.id).subscribe({
      next: () => {
        this.msg.add({ severity: 'success', summary: 'Supprimé', detail: `Planning "${p.reference}" supprimé` });
        setTimeout(() => this.router.navigate(['/planning/dashboard']), 1000);
      },
      error: (err) => {
        this.msg.add({ severity: 'error', summary: 'Erreur', detail: err?.error?.error?.message ?? 'Impossible de supprimer' });
        this.isActioning.set(false);
      },
    });
  }

  editPlanning(): void {
    const p = this.planning();
    if (!p) return;
    this.router.navigate(['/planning/create'], { queryParams: { edit: p.id } });
  }

  async duplicatePlanning(): Promise<void> {
    const p = this.planning();
    if (!p) return;
    const ok = await this.confirmDialog.confirm({
      title: 'Dupliquer ce planning ?',
      message: `Une copie de ${p.libelle} sera créée pour la semaine prochaine (+7 jours).`,
      icon: 'content_copy',
      variant: 'primary',
      confirmLabel: 'Dupliquer',
    });
    if (!ok) return;
    this.router.navigate(['/planning/create'], { queryParams: { duplicate: p.id } });
  }

  // ── PDF export ────────────────────────────────────────────────
  async exportPDF(): Promise<void> {
    const p = this.planning();
    if (!p) return;
    this.msg.add({ severity: 'info', summary: 'Export…', detail: 'Génération du PDF en cours' });
    try {
      const { default: jsPDF }    = await import('jspdf');
      const { default: autoTable } = await import('jspdf-autotable');
      const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });

      doc.setFillColor(22, 163, 74);
      doc.rect(0, 0, 210, 30, 'F');
      doc.setTextColor(255, 255, 255);
      doc.setFontSize(18); doc.setFont('helvetica', 'bold');
      doc.text(`${this.agencyName() || 'WASTE MANAGEMENT'} – Planning de collecte`, 14, 14);
      doc.setFontSize(10); doc.setFont('helvetica', 'normal');
      doc.text(`Référence : ${p.reference}  •  Statut : ${this.statusLabel()}`, 14, 22);

      doc.setTextColor(15, 23, 42);
      doc.setFontSize(14); doc.setFont('helvetica', 'bold');
      doc.text(p.libelle, 14, 40);

      autoTable(doc, {
        startY: 46,
        head:   [['Champ', 'Valeur']],
        body:   [
          ['Type',        this.typeLabel()],
          ['Référence',   p.reference],
          ['Statut',      this.statusLabel()],
          ['Date',        p.date],
          ['Heure',       `${p.startTime}${p.endTime ? ' – ' + p.endTime : ''}`],
          ['Fréquence',   this.frequencyLabel()],
          ['Localisation',this.locationLabel()],
          ['Ménages',     String(p.clientsCount ?? '—')],
          ['Déchets',     p.wasteTypes.join(', ')],
          ['Équipes',     p.teams.join(', ')],
        ],
        headStyles: { fillColor: [59, 130, 246], textColor: 255, fontStyle: 'bold' },
        alternateRowStyles: { fillColor: [248, 250, 252] },
        styles: { fontSize: 10 },
      });

      const pages = doc.getNumberOfPages();
      for (let i = 1; i <= pages; i++) {
        doc.setPage(i);
        doc.setFontSize(8); doc.setTextColor(148, 163, 184);
        doc.text(`Généré le ${new Date().toLocaleDateString('fr-FR')} par ${this.agencyName() || 'SAHELYS'} – page ${i}/${pages}`, 14, 290);
      }

      doc.save(`planning-${p.reference}.pdf`);
      this.msg.add({ severity: 'success', summary: 'PDF prêt', detail: `planning-${p.reference}.pdf téléchargé` });
    } catch {
      this.msg.add({ severity: 'error', summary: 'Erreur', detail: 'Impossible de générer le PDF' });
    }
  }

  // ── UI helpers ────────────────────────────────────────────────
  teamStatusColor(s: string): string {
    return ({ disponible: '#16a34a', en_service: '#f59e0b', indisponible: '#ef4444' } as Record<string,string>)[s] ?? '#64748b';
  }
  teamStatusLabel(s: string): string {
    return ({ disponible: 'Disponible', en_service: 'En service', indisponible: 'Indisponible' } as Record<string,string>)[s] ?? s;
  }
  incidentColor(s: string): string {
    return ({ critical: '#ef4444', warning: '#f59e0b', info: '#3b82f6' } as Record<string,string>)[s] ?? '#64748b';
  }
  incidentLabel(s: string): string {
    return ({ critical: 'Critique', warning: 'Attention', info: 'Info' } as Record<string,string>)[s] ?? s;
  }

  /**
   * `Signalement.severity` (low|medium|high|critical|other) → les 3 niveaux
   * affichés par cette section (critical|warning|info) — 'high' devient
   * 'warning', tout le reste (medium/low/other) devient 'info'.
   */
  private _signalementSeverityToIncidentLevel(severity: string): 'critical' | 'warning' | 'info' {
    if (severity === 'critical') return 'critical';
    if (severity === 'high') return 'warning';
    return 'info';
  }

  private _signalementTypeLabel(type: string): string {
    const labels: Record<string, string> = {
      missed_collection: 'Collecte manquée',
      compliance_issue: 'Non-conformité',
      complaint: 'Réclamation',
      technical_issue: 'Problème technique',
      other: 'Autre',
    };
    return labels[type] || 'Signalement';
  }

  private _mapSignalementToIncident(s: any): Incident {
    // T47 — l'auteur réel du signalement (collecteur, client…), à défaut le client.
    const auteur = s.reportedBy?.firstName || s.reportedBy?.lastName ? s.reportedBy : s.clientId;
    const reporterName = auteur?.firstName || auteur?.lastName
      ? `${auteur?.firstName ?? ''} ${auteur?.lastName ?? ''}`.trim()
      : 'Client';
    return {
      id: s._id,
      severity: this._signalementSeverityToIncidentLevel(s.severity),
      title: this._signalementTypeLabel(s.type),
      description: s.comment || s.description || '',
      reporter: reporterName,
      reportedAt: s.createdAt,
      resolved: s.status === 'resolved',
      resolvedAt: s.resolvedAt,
      photos: resolvePhotoUrls(s.photos),
    };
  }
  notifIcon(c: string): string {
    return ({ sms: 'sms', email: 'email', app: 'notifications' } as Record<string,string>)[c] ?? 'send';
  }
  notifStatusColor(s: string): string {
    return ({ sent: '#94a3b8', delivered: '#3b82f6', read: '#16a34a', failed: '#ef4444' } as Record<string,string>)[s] ?? '#94a3b8';
  }
  notifStatusLabel(s: string): string {
    return ({ sent: 'Envoyé', delivered: 'Livré', read: 'Lu', failed: 'Échec' } as Record<string,string>)[s] ?? s;
  }

  // Chantier simplification Planning→Collecte (Prompt 0) — plus d'estimation devinée
  // (60% pour un planning en_cours) : la vraie valeur calculée depuis les Collecte.
  completionRate(): number {
    return this.planningStats().completionRate;
  }

  getStatusSeverity(status: string): 'success' | 'info' | 'warn' | 'danger' | 'secondary' {
    const m: Record<string, any> = {
      planifie: 'info', en_cours: 'warn', termine: 'success', brouillon: 'secondary', annule: 'danger',
    };
    return m[status] ?? 'secondary';
  }

  // ── Leaflet map ───────────────────────────────────────────────
  private collecteMarkersLayer?: L.LayerGroup;
  private coverageMarkersLayer?: L.LayerGroup;
  private coverageMarkerCoordinates: [number, number][] = [];

  private _initMap(container: HTMLDivElement): void {
    if (this.leafletMap) return;
    const center: [number, number] = [12.3647, -1.5337];

    const map = L.map(container, { center, zoom: 13, zoomControl: true });
    this.leafletMap = map;
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '© OpenStreetMap', maxZoom: 19,
    }).addTo(map);

    this.collecteMarkersLayer = L.layerGroup().addTo(map);
    this.coverageMarkersLayer = L.layerGroup().addTo(map);
    this._renderCoverageMarkers();
    // Les collectes peuvent arriver avant ou après la création du conteneur de carte.
    this._renderCollectePoints();
    requestAnimationFrame(() => map.invalidateSize({ pan: false }));
  }

  /**
   * Charge les unités territoriales pour représenter la cible du planning à partir des
   * coordonnées réellement enregistrées, sans inventer de centre ou de limite de zone.
   */
  private _loadCoverageTerritories(): void {
    this.isLoadingCoverage.set(true);
    this.coverageMapError.set(null);
    forkJoin({
      cities: this.territorySvc.getAllCities(),
      arrondissements: this.territorySvc.getAllArrondissements(),
      sectors: this.territorySvc.getAllSectors(),
      neighborhoods: this.territorySvc.getAllNeighborhoods(),
    }).subscribe({
      next: ({ cities, arrondissements, sectors, neighborhoods }) => {
        this.coverageTerritories = [
          ...cities.map((city: City) => ({
            id: city.id, parentId: city.countryId, level: 'ville' as const, name: city.name,
            latitude: city.latitude ?? null, longitude: city.longitude ?? null,
          })),
          ...arrondissements.map((arrondissement: Arrondissement) => ({
            id: arrondissement.id, parentId: arrondissement.cityId, level: 'arrondissement' as const,
            name: arrondissement.name, latitude: arrondissement.latitude ?? null,
            longitude: arrondissement.longitude ?? null,
          })),
          ...sectors.map((sector: Sector) => ({
            id: sector.id, parentId: sector.arrondissementId ?? sector.cityId, level: 'secteur' as const,
            name: sector.name, latitude: sector.latitude ?? null, longitude: sector.longitude ?? null,
          })),
          ...neighborhoods.map((neighborhood: Quartier) => ({
            id: neighborhood.id,
            parentId: neighborhood.sectorId ?? neighborhood.arrondissementId ?? neighborhood.cityId,
            level: 'quartier' as const, name: neighborhood.name,
            latitude: neighborhood.latitude ?? null, longitude: neighborhood.longitude ?? null,
          })),
        ];
        this.isLoadingCoverage.set(false);
        this._renderCoverageMarkers();
      },
      error: (error: unknown) => {
        console.error('Impossible de charger les coordonnées territoriales du planning.', error);
        this.coverageMapError.set('Les repères territoriaux n’ont pas pu être chargés.');
        this.isLoadingCoverage.set(false);
        this.coverageMarkerCount.set(0);
        this.msg.add({
          severity: 'warn',
          summary: 'Repères territoriaux indisponibles',
          detail: 'Les coordonnées des zones de couverture n’ont pas pu être chargées.',
        });
      },
    });
  }

  private _getCoverageTerritories(): CoverageTerritory[] {
    const planning = this.planning();
    if (!planning || (planning.type !== 'zone' && planning.type !== 'secteur')) return [];

    const rootId = planning.type === 'secteur'
      ? planning.secteurId
      : planning.quartierId ?? planning.secteurId;
    if (!rootId) return [];

    const root = this.coverageTerritories.find(territory => territory.id === rootId);
    if (!root) {
      if (!this.isLoadingCoverage()) {
        this.coverageMapError.set('Le territoire ciblé par ce planning est introuvable.');
      }
      return [];
    }
    this.coverageMapError.set(null);

    const scopedIds = new Set([rootId]);
    let hasNewDescendants = true;
    while (hasNewDescendants) {
      hasNewDescendants = false;
      for (const territory of this.coverageTerritories) {
        if (territory.parentId && scopedIds.has(territory.parentId) && !scopedIds.has(territory.id)) {
          scopedIds.add(territory.id);
          hasNewDescendants = true;
        }
      }
    }

    const scopedTerritories = this.coverageTerritories.filter(territory => scopedIds.has(territory.id));
    for (const level of ['quartier', 'secteur', 'arrondissement', 'ville'] as const) {
      const locatedTerritories = scopedTerritories.filter(territory =>
        territory.level === level && this._coordinatesFor(territory.latitude, territory.longitude) !== null,
      );
      if (locatedTerritories.length) return locatedTerritories;
    }

    return [];
  }

  private _coordinatesFor(latitude: number | null, longitude: number | null): [number, number] | null {
    if (typeof latitude !== 'number' || !Number.isFinite(latitude) || latitude < -90 || latitude > 90
      || typeof longitude !== 'number' || !Number.isFinite(longitude) || longitude < -180 || longitude > 180
      || (latitude === 0 && longitude === 0)) {
      return null;
    }
    return [latitude, longitude];
  }

  private _renderCoverageMarkers(): void {
    this.coverageMarkersLayer?.clearLayers();
    const territories = this._getCoverageTerritories();
    this.coverageMarkerCount.set(territories.length);
    this.coverageMarkerCoordinates = territories.flatMap(territory => {
      const coordinates = this._coordinatesFor(territory.latitude, territory.longitude);
      return coordinates ? [coordinates] : [];
    });

    if (!this.leafletMap || !this.coverageMarkersLayer) return;
    for (const territory of territories) {
      const coordinates = this._coordinatesFor(territory.latitude, territory.longitude);
      if (!coordinates) continue;
      const levelLabel = {
        ville: 'Ville',
        arrondissement: 'Arrondissement',
        secteur: 'Secteur',
        quartier: 'Quartier',
      }[territory.level];
      L.circleMarker(coordinates, {
        radius: 9, fillColor: '#16a34a', color: '#fff', weight: 2, fillOpacity: 0.95,
      })
        .bindTooltip(`Zone couverte — ${levelLabel} : ${territory.name}`)
        .addTo(this.coverageMarkersLayer);
    }
    this._fitMapToVisiblePoints();
  }

  private _renderCollectePoints(): void {
    if (!this.leafletMap || !this.collecteMarkersLayer) return;
    this.collecteMarkersLayer.clearLayers();

    const points = this.collectes().flatMap(c => {
      const latlng = this._coordinatesFor(c.latitude, c.longitude);
      return latlng ? [{ c, latlng }] : [];
    });
    const latlngs = points.map(pt => pt.latlng);
    if (latlngs.length > 1) {
      L.polyline(latlngs, { color: '#3b82f6', weight: 3, dashArray: '6,4' }).addTo(this.collecteMarkersLayer);
    }
    points.forEach((pt) => {
      L.circleMarker(pt.latlng, { radius: 7, fillColor: '#3b82f6', color: '#fff', weight: 2, fillOpacity: 1 })
        .bindTooltip(`Point de collecte — ${pt.c.clientName}${pt.c.clientLocation ? ' — ' + pt.c.clientLocation : ''}`)
        .addTo(this.collecteMarkersLayer!);
    });

    this._fitMapToVisiblePoints();
  }

  private _fitMapToVisiblePoints(): void {
    if (!this.leafletMap) return;
    const collecteCoordinates = this.collectes().flatMap(c => {
      const coordinates = this._coordinatesFor(c.latitude, c.longitude);
      return coordinates ? [coordinates] : [];
    });
    const coordinates = [...collecteCoordinates, ...this.coverageMarkerCoordinates];
    if (coordinates.length) this.leafletMap.fitBounds(L.latLngBounds(coordinates).pad(0.25));
  }

  // ── Journal d'activités — construit à partir des vraies dates de transition
  // (publishedAt/startedAt/completedAt/cancelledAt, posées par le backend dans
  // publishPlanning/startPlanning/completePlanning/cancelPlanning). Aucune heure
  // inventée : un événement n'apparaît que si son horodatage existe réellement.
  private _buildActivities(p: Planning): void {
    const events: ActivityEvent[] = [
      { date: p.createdAt, icon: 'add_circle', color: '#3b82f6', title: 'Planning créé', detail: 'Créé par le gestionnaire' },
    ];
    if (p.publishedAt) {
      events.push({ date: p.publishedAt, icon: 'send', color: '#16a34a', title: 'Planning publié', detail: 'Notifications envoyées aux équipes et clients' });
    }
    if (p.startedAt) {
      events.push({ date: p.startedAt, icon: 'play_circle', color: '#f59e0b', title: 'Collecte démarrée', detail: 'Équipes en route' });
    }
    if (p.completedAt) {
      events.push({ date: p.completedAt, icon: 'check_circle', color: '#16a34a', title: 'Collecte terminée', detail: `${p.clientsCount ?? 0} ménages collectés` });
    }
    if (p.cancelledAt) {
      events.push({ date: p.cancelledAt, icon: 'cancel', color: '#ef4444', title: 'Planning annulé', detail: 'Annulé par le gestionnaire' });
    }
    // "Mis à jour" seulement si updatedAt ne correspond à aucun événement déjà listé
    // (sinon on afficherait deux fois le même instant : la transition ET "mis à jour").
    const knownTimestamps = new Set([p.createdAt, p.publishedAt, p.startedAt, p.completedAt, p.cancelledAt].filter(Boolean));
    if (p.updatedAt && !knownTimestamps.has(p.updatedAt)) {
      events.push({ date: p.updatedAt, icon: 'verified', color: '#8b5cf6', title: 'Mis à jour', detail: 'Dernière modification' });
    }
    events.sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
    this.activities.set(events);
  }

  readonly navSections = [
    { id: 'info',    label: 'Informations', icon: 'info' },
    { id: 'teams',   label: 'Équipes',      icon: 'groups' },
    { id: 'map',     label: 'Carte',        icon: 'map' },
    { id: 'history', label: 'Collectes',    icon: 'fact_check' },
    { id: 'incidents',label:'Incidents',    icon: 'warning' },
    { id: 'timeline',label: 'Activités',    icon: 'timeline' },
    { id: 'stats',   label: 'Statistiques', icon: 'bar_chart' },
    { id: 'notifs',  label: 'Notifications',icon: 'notifications' },
  ];
}
