import { Component, EventEmitter, Input, OnDestroy, Output, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TerritoryOption, TerritorySelectComponent } from '../../../../shared/territory-select/territory-select';

export type ClientView = 'table' | 'cards';
export type SubscriptionState = 'actif' | 'suspendu' | 'resilie' | 'expire' | 'none';

const VIEW_STORAGE_KEY = 'agency.clients.view';

const STATE_LABELS: Record<SubscriptionState, string> = {
  actif: 'Abonné',
  suspendu: 'Suspendu',
  resilie: 'Résilié',
  expire: 'Expiré',
  none: 'Sans abonnement',
};

const FREQUENCY_LABELS: Record<string, string> = {
  daily: 'Quotidien',
  weekly: 'Hebdomadaire',
  monthly: 'Mensuel',
};

const AVATAR_COLORS = ['#6366f1', '#0ea5e9', '#14b8a6', '#f59e0b', '#ec4899', '#8b5cf6', '#22c55e', '#ef4444', '#64748b'];

/**
 * Onglet « Clients » du tableau de bord de l'agence. Composant d'affichage :
 * la recherche, les filtres et la pagination sont faits côté serveur par le
 * tableau de bord, qui reçoit ici les changements par les sorties.
 */
@Component({
  selector: 'app-agency-clients',
  standalone: true,
  imports: [CommonModule, TerritorySelectComponent],
  templateUrl: './agency-clients.html',
  styleUrl: './agency-clients.scss',
})
export class AgencyClients implements OnDestroy {
  @Input() clients: any[] = [];
  @Input() loading = false;
  @Input() totalItems = 0;
  @Input() page = 1;
  @Input() totalPages = 1;
  @Input() perPage = 10;
  @Input() search = '';
  @Input() city: string = 'all';
  @Input() neighborhood: string = 'all';
  @Input() cityOptions: TerritoryOption[] = [];
  @Input() neighborhoodOptions: TerritoryOption[] = [];

  @Output() searchChange = new EventEmitter<string>();
  @Output() cityChange = new EventEmitter<string>();
  @Output() neighborhoodChange = new EventEmitter<string>();
  @Output() pageChange = new EventEmitter<number>();
  @Output() perPageChange = new EventEmitter<number>();
  @Output() resetFilters = new EventEmitter<void>();
  @Output() openClient = new EventEmitter<string>();
  @Output() openHistory = new EventEmitter<string>();
  @Output() downloadTemplate = new EventEmitter<void>();
  @Output() importExcel = new EventEmitter<void>();

  readonly view = signal<ClientView>(AgencyClients.storedView());
  readonly perPageOptions = [10, 20, 50, 100];

  private searchTimer: ReturnType<typeof setTimeout> | null = null;

  get hasFilters(): boolean {
    return !!this.search || (this.city && this.city !== 'all') || (this.neighborhood && this.neighborhood !== 'all') ? true : false;
  }

  get rangeStart(): number {
    return this.totalItems ? (this.page - 1) * this.perPage + 1 : 0;
  }

  get rangeEnd(): number {
    return Math.min(this.page * this.perPage, this.totalItems);
  }

  /** Pages affichées : la première, la dernière et deux de part et d'autre de la page courante. */
  get pages(): (number | null)[] {
    const total = this.totalPages || 1;
    const wanted = new Set([1, total, this.page - 1, this.page, this.page + 1]);
    const list = [...wanted].filter((p) => p >= 1 && p <= total).sort((a, b) => a - b);
    const out: (number | null)[] = [];
    list.forEach((p, i) => {
      if (i && p - list[i - 1] > 1) out.push(null);
      out.push(p);
    });
    return out;
  }

  ngOnDestroy(): void {
    if (this.searchTimer) clearTimeout(this.searchTimer);
  }

  setView(view: ClientView): void {
    this.view.set(view);
    try {
      localStorage.setItem(VIEW_STORAGE_KEY, view);
    } catch {
      /* stockage indisponible : le choix vaut pour la session */
    }
  }

  private static storedView(): ClientView {
    try {
      return localStorage.getItem(VIEW_STORAGE_KEY) === 'cards' ? 'cards' : 'table';
    } catch {
      return 'table';
    }
  }

  /** Recherche envoyée au serveur 300 ms après la dernière frappe. */
  onSearchInput(value: string): void {
    if (this.searchTimer) clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(() => this.searchChange.emit(value.trim()), 300);
  }

  clearSearch(input: HTMLInputElement): void {
    input.value = '';
    if (this.searchTimer) clearTimeout(this.searchTimer);
    this.searchChange.emit('');
  }

  goTo(page: number | null): void {
    if (page && page !== this.page && page >= 1 && page <= this.totalPages) this.pageChange.emit(page);
  }

  // ─── Lecture d'un client ──────────────────────────────────────────────

  fullName(c: any): string {
    return [c?.firstName, c?.lastName].filter(Boolean).join(' ') || 'Client sans nom';
  }

  initials(c: any): string {
    return ((c?.firstName?.[0] || '') + (c?.lastName?.[0] || '')).toUpperCase() || '?';
  }

  avatarColor(c: any): string {
    const key = String(c?._id || this.fullName(c));
    let hash = 0;
    for (let i = 0; i < key.length; i++) hash = (hash * 31 + key.charCodeAt(i)) >>> 0;
    return AVATAR_COLORS[hash % AVATAR_COLORS.length];
  }

  address(c: any): string {
    const a = c?.address || {};
    return [a.neighborhood, a.city].filter((p: string) => p && String(p).trim()).join(', ');
  }

  /**
   * État de l'abonnement auprès de l'agence. La liste arrive triée du plus
   * récent au plus ancien ; un contrat actif l'emporte sur un contrat plus récent mais terminé.
   */
  subscriptionState(c: any): SubscriptionState {
    const history: any[] = Array.isArray(c?.historyAbonnement) ? c.historyAbonnement : [];
    if (!history.length) return 'none';
    if (history.some((h) => h?.status === 'actif')) return 'actif';
    const status = history[0]?.status as SubscriptionState;
    return STATE_LABELS[status] ? status : 'none';
  }

  stateLabel(c: any): string {
    return STATE_LABELS[this.subscriptionState(c)];
  }

  /** Contrat qui justifie l'état affiché : l'actif s'il existe, sinon le plus récent. */
  shownContract(c: any): any | null {
    const history: any[] = Array.isArray(c?.historyAbonnement) ? c.historyAbonnement : [];
    return history.find((h) => h?.status === 'actif') || history[0] || null;
  }

  frequencyLabel(contract: any): string {
    return FREQUENCY_LABELS[contract?.frequenceCollecte] || '';
  }
}
