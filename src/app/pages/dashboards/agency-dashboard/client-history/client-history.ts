import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { forkJoin, of } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { ClientService } from '../../../../services/client.service';
import { Admin } from '../../../../services/admin';
import { AuthService } from '../../../../services/auth.service';
import { Breadcrumb, BreadcrumbItem } from '../../../../shared/breadcrumb/breadcrumb';
import { dashboardLabelForRole, dashboardRouteForRole } from '../../../../shared/notification-route.util';
import { formatFrDate } from '../../../../shared/format.util';
import { withBreadcrumbTrail } from '../../../../shared/breadcrumb-trail.util';
import { FAILURE_REASONS } from '../collecte-history/collecte-history';

type Bucket = 'a_venir' | 'en_cours' | 'terminee' | 'manquee' | 'annulee';
type StatusFilter = 'all' | Bucket;

interface HistoryRow {
  id: string;
  bucket: Bucket;
  statusLabel: string;
  statusColor: string;
  date: string | null;
  reference?: string;
  location?: string;
  locationType?: string;
  rating?: number;
  ratingComment?: string;
  planningId?: string;
  /** Heure de validation (collectes terminées). */
  doneAt?: string | null;
  collector?: string;
  failure?: string;
  wasteType?: string;
}

interface MonthHeader {
  kind: 'month';
  key: string;
  label: string;
  count: number;
}

/** Ligne du tableau : en-tête de mois ou collecte. */
export type HistoryItem = MonthHeader | { kind: 'row'; row: HistoryRow };

/** `serviceLocationId` est peuplé (name/type) sur les Collecte (voir
 * SERVICE_LOCATION_POPULATE côté back) mais reste un simple ObjectId — ou `null`
 * pour les plannings groupe/zone/secteur (models/planning.js:131-140) — sur les
 * Planning pas encore matérialisés en Collecte ("à venir"). */
function serviceLocationLabel(serviceLocationId: any): string | undefined {
  return typeof serviceLocationId === 'object' && serviceLocationId ? serviceLocationId.name : undefined;
}

function personName(u: any): string | undefined {
  if (!u || typeof u !== 'object') return undefined;
  return [u.firstName, u.lastName].filter(Boolean).join(' ') || undefined;
}

function agencyIdOf(item: any): string | undefined {
  const a = item?.agencyId;
  return (typeof a === 'object' && a ? a._id : a) || undefined;
}

// Collecte.status (models/Collecte.js) -> libellé + couleur d'affichage. 'Scheduled' n'apparaît
// jamais ici (traité à part comme "en cours", voir _buildRows).
const HISTORY_STATUS_LABELS: Record<string, { label: string; color: string }> = {
  Completed: { label: 'Terminée', color: '#16a34a' },
  Collected: { label: 'Terminée', color: '#16a34a' },
  Cancelled: { label: 'Annulée', color: '#94a3b8' },
  Reported:  { label: 'Signalée', color: '#f59e0b' },
  Missed:    { label: 'Manquée', color: '#ef4444' },
};

const BUCKET_LABELS: Record<Bucket, string> = {
  a_venir: 'À venir',
  en_cours: 'En cours',
  terminee: 'Terminée',
  manquee: 'Manquée',
  annulee: 'Annulée',
};

const BUCKET_ICONS: Record<Bucket, string> = {
  a_venir: 'event',
  en_cours: 'local_shipping',
  terminee: 'check_circle',
  manquee: 'cancel',
  annulee: 'block',
};

const WASTE_LABELS: Record<string, string> = {
  menagers: 'Ménagers', recyclables: 'Recyclables', verts: 'Déchets verts', encombrants: 'Encombrants', speciaux: 'Spéciaux',
};

// models/ServiceLocation.js (TYPES_LIEU)
const LOCATION_TYPE_LABELS: Record<string, string> = {
  maison: 'Maison', boutique: 'Boutique', bureau: 'Bureau', restaurant: 'Restaurant', entreprise: 'Entreprise',
  entrepot: 'Entrepôt', chantier: 'Chantier', evenement: 'Événement', autre: 'Autre',
};

const DAY_MS = 86400000;

@Component({
  selector: 'app-client-history',
  standalone: true,
  imports: [CommonModule, Breadcrumb],
  templateUrl: './client-history.html',
  styleUrl: './client-history.scss',
})
export class ClientHistory implements OnInit {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private clientService = inject(ClientService);
  private adminService = inject(Admin);
  private auth = inject(AuthService);

  formatFrDate = formatFrDate;
  bucketLabels = BUCKET_LABELS;
  bucketIcons = BUCKET_ICONS;

  clientId = '';
  client = signal<any | null>(null);
  isLoading = signal(true);
  rows = signal<HistoryRow[]>([]);
  statusFilter = signal<StatusFilter>('all');

  readonly filters: { id: StatusFilter; label: string }[] = [
    { id: 'all', label: 'Toutes' },
    { id: 'a_venir', label: 'À venir' },
    { id: 'en_cours', label: 'En cours' },
    { id: 'terminee', label: 'Terminées' },
    { id: 'manquee', label: 'Manquées' },
    { id: 'annulee', label: 'Annulées' },
  ];

  breadcrumbItems = computed<BreadcrumbItem[]>(() => {
    const role = this.auth.getCurrentUser()?.role;
    const c = this.client();
    return [
      { label: dashboardLabelForRole(role), route: dashboardRouteForRole(role), icon: 'home' },
      { label: 'Clients', route: '/dashboard/agency', queryParams: { tab: 'clients' } },
      { label: c ? `${c.firstName} ${c.lastName}` : 'Historique des collectes' },
    ];
  });

  counts = computed<Record<StatusFilter, number>>(() => {
    const list = this.rows();
    const c: Record<StatusFilter, number> = { all: list.length, a_venir: 0, en_cours: 0, terminee: 0, manquee: 0, annulee: 0 };
    for (const r of list) c[r.bucket]++;
    return c;
  });

  /** Réussite (terminées / (terminées + manquées)), dernière et prochaine collecte, note moyenne. */
  stats = computed(() => {
    const list = this.rows();
    const done = list.filter((r) => r.bucket === 'terminee');
    const missed = list.filter((r) => r.bucket === 'manquee').length;
    const since = Date.now() - DAY_MS;
    const last = done.find((r) => r.date) ?? null; // liste triée du plus récent au plus ancien
    const next =
      list
        .filter((r) => (r.bucket === 'a_venir' || r.bucket === 'en_cours') && r.date && new Date(r.date).getTime() >= since)
        .sort((a, b) => new Date(a.date!).getTime() - new Date(b.date!).getTime())[0] ?? null;
    const rated = list.filter((r) => r.rating);
    const total = done.length + missed;
    return {
      successRate: total ? Math.round((done.length / total) * 100) : null,
      done: done.length,
      missed,
      last,
      next,
      avgRating: rated.length ? Math.round((rated.reduce((s, r) => s + (r.rating || 0), 0) / rated.length) * 10) / 10 : null,
      ratedCount: rated.length,
    };
  });

  filteredRows = computed(() => {
    const filter = this.statusFilter();
    const list = this.rows();
    return filter === 'all' ? list : list.filter(r => r.bucket === filter);
  });

  /** Lignes filtrées, précédées d'un en-tête par mois. */
  items = computed<HistoryItem[]>(() => {
    const out: HistoryItem[] = [];
    let current: MonthHeader | null = null;
    for (const row of this.filteredRows()) {
      const d = row.date ? new Date(row.date) : null;
      const key = d ? d.getFullYear() + '-' + d.getMonth() : 'none';
      if (!current || current.key !== key) {
        const label = d ? d.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' }) : 'Date inconnue';
        current = { kind: 'month', key, label, count: 0 };
        out.push(current);
      }
      current.count++;
      out.push({ kind: 'row', row });
    }
    return out;
  });

  ngOnInit(): void {
    this.clientId = this.route.snapshot.paramMap.get('id') ?? '';
    if (!this.clientId) return;
    this._loadClient();
    this._loadHistory();
  }

  setStatusFilter(filter: StatusFilter): void {
    this.statusFilter.set(filter);
  }

  initials(c: any): string {
    return ((c?.firstName?.[0] || '') + (c?.lastName?.[0] || '')).toUpperCase() || '?';
  }

  /** Couleur d'avatar stable pour un même client. */
  avatarColor(c: any): string {
    const colors = ['#6366f1', '#0ea5e9', '#14b8a6', '#f59e0b', '#ec4899', '#8b5cf6', '#22c55e', '#ef4444'];
    const key = String(c?._id || this.clientId);
    let hash = 0;
    for (let i = 0; i < key.length; i++) hash = (hash * 31 + key.charCodeAt(i)) >>> 0;
    return colors[hash % colors.length];
  }

  /** « aujourd'hui », « hier », « il y a 5 j », « dans 3 j ». */
  relative(date: string | null | undefined): string {
    if (!date) return '';
    const day = (x: Date) => Date.UTC(x.getFullYear(), x.getMonth(), x.getDate());
    const diff = Math.round((day(new Date(date)) - day(new Date())) / DAY_MS);
    if (diff === 0) return "aujourd'hui";
    if (diff === -1) return 'hier';
    if (diff === 1) return 'demain';
    return diff < 0 ? 'il y a ' + -diff + ' j' : 'dans ' + diff + ' j';
  }

  stars(n: number | undefined): number[] {
    return [1, 2, 3, 4, 5].map((i) => (i <= Math.round(n || 0) ? 1 : 0));
  }

  goToPlanning(planningId: string | undefined): void {
    if (!planningId) return;
    const c = this.client();
    const trail = [
      { label: 'Clients', route: '/dashboard/agency', queryParams: { tab: 'clients' } },
      {
        label: c ? `${c.firstName} ${c.lastName}` : 'Historique des collectes',
        route: `/dashboard/agency/clients/${this.clientId}/historique`,
      },
    ];
    this.router.navigate(['/planning/detail', planningId], withBreadcrumbTrail(trail));
  }

  goBackToClients(): void {
    this.router.navigate(['/dashboard/agency'], { queryParams: { tab: 'clients' } });
  }

  private _loadClient(): void {
    this.adminService.getUserById(this.clientId).subscribe({
      next: (res: any) => this.client.set(res?.user ?? null),
      error: () => this.client.set(null),
    });
  }

  private _loadHistory(): void {
    this.isLoading.set(true);
    forkJoin({
      upcoming: this.clientService.getClientUpcomingPlannings(this.clientId).pipe(catchError(() => of([]))),
      scheduled: this.clientService.getClientPlanning(this.clientId).pipe(catchError(() => of([]))),
      history: this.clientService.getClientPlanningHistory(this.clientId).pipe(catchError(() => of([]))),
    }).subscribe(({ upcoming, scheduled, history }) => {
      this.rows.set(this._buildRows(upcoming, scheduled, history));
      this.isLoading.set(false);
    });
  }

  /** Fusionne les 3 sources déjà utilisées par client-dashboard.ts (mêmes endpoints, même
   * logique de statut) en une seule liste normalisée, triée du plus récent au plus ancien.
   * Côté agence, seules les collectes de l'agence connectée sont gardées : un client peut
   * aussi avoir un historique avec une autre agence. */
  private _buildRows(upcoming: any[], scheduled: any[], history: any[]): HistoryRow[] {
    const myAgency = this.auth.getCurrentUser()?.agencyId;
    const mine = (item: any) => {
      const id = agencyIdOf(item);
      return !myAgency || !id || String(id) === String(myAgency);
    };
    const place = (sl: any) => ({
      location: serviceLocationLabel(sl),
      locationType: typeof sl === 'object' && sl ? LOCATION_TYPE_LABELS[sl.type] : undefined,
    });

    const fromUpcoming: HistoryRow[] = (upcoming || []).filter(mine).map((p) => {
      const bucket: Bucket = p.planningStatus === 'en_cours' ? 'en_cours' : 'a_venir';
      return {
        id: p._id,
        bucket,
        statusLabel: bucket === 'en_cours' ? 'En cours' : 'À venir',
        statusColor: bucket === 'en_cours' ? '#f59e0b' : '#3b82f6',
        date: p.date ?? null,
        reference: p.reference,
        ...place(p.serviceLocationId),
        planningId: p._id,
      };
    });

    const fromScheduled: HistoryRow[] = (scheduled || []).filter(mine).map((c) => ({
      id: c._id,
      bucket: 'en_cours' as const,
      statusLabel: 'En cours',
      statusColor: '#f59e0b',
      date: c.date ?? null,
      ...place(c.serviceLocationId),
      wasteType: WASTE_LABELS[c.wasteType],
      planningId: typeof c.code === 'object' ? c.code?._id : c.code,
    }));

    const fromHistory: HistoryRow[] = (history || []).filter(mine).map((h) => {
      const status = h.status === 'Collected' ? 'Completed' : h.status;
      const meta = HISTORY_STATUS_LABELS[status] ?? { label: status, color: '#94a3b8' };
      const bucket: Bucket = status === 'Missed' ? 'manquee' : status === 'Cancelled' ? 'annulee' : 'terminee';
      return {
        id: h._id,
        bucket,
        statusLabel: meta.label,
        statusColor: meta.color,
        date: h.date ?? h.createdAt ?? null,
        ...place(h.serviceLocationId),
        rating: h.rating?.stars,
        ratingComment: h.rating?.comment || undefined,
        planningId: typeof h.code === 'object' ? h.code?._id : h.code,
        doneAt: bucket === 'terminee' ? h.collectedAt ?? null : null,
        collector: personName(h.collectedBy),
        failure: h.failureReason
          ? FAILURE_REASONS.find((r) => r.value === h.failureReason)?.label ?? h.failureReason
          : undefined,
        wasteType: WASTE_LABELS[h.wasteType],
      };
    });

    return [...fromUpcoming, ...fromScheduled, ...fromHistory].sort((a, b) => {
      const da = a.date ? new Date(a.date).getTime() : 0;
      const db = b.date ? new Date(b.date).getTime() : 0;
      return db - da;
    });
  }
}
