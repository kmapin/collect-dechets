import { Component, computed, inject, OnDestroy, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { Subscription } from 'rxjs';
import { Webstockets, SocketNotification } from '../../../../../core/services/webstockets';
import { aLaPermission, Periode, Retrait } from '../../models';
import { FINANCE_DATA_SERVICE } from '../../data-access/tokens/finance-data.token';
import { SESSION_SERVICE } from '../../data-access/tokens/session.token';
import { formatMontantXof } from '../../utils/money.util';
import { formatFrDate } from '../../../../../shared/format.util';
import { DataTableBadge, DataTableColumn, DataTableComponent } from '../../shared/data-table/data-table.component';
import { SearchFilterComponent } from '../../shared/filters/search-filter/search-filter.component';
import { MonthFilterComponent } from '../../shared/filters/month-filter/month-filter.component';
import { ResetFiltersButtonComponent } from '../../shared/filters/reset-filters-button/reset-filters-button.component';
import { ErrorStateComponent } from '../../shared/states/error-state/error-state.component';
import { CreateWithdrawalDialogComponent } from './create-withdrawal-dialog/create-withdrawal-dialog.component';
import { FinPaginationComponent } from '../../shared/pagination/fin-pagination.component';
import { hasNonDefaultFilters, loadFilters, saveFilters } from '../../../../../shared/filter-persistence.util';

const TAILLES_PAGE = [10, 20, 50, 100];

const FILTERS_KEY = 'financialDashboard.withdrawals';
interface WithdrawalsFilters {
  recherche: string;
  periode: Periode | null;
}
const FILTERS_DEFAULTS: WithdrawalsFilters = { recherche: '', periode: null };


const LIBELLES_STATUT: Record<string, string> = {
  EN_ATTENTE_VALIDATION: 'En attente',
  INITIATED: 'Approuvé',
  COMPLETED: 'Payé',
  COMPLETED_WITH_ERROR: 'Traité avec erreur',
  FAILED: 'Échoué',
  REJETE: 'Rejeté',
  A_VERIFIER_MANUELLEMENT: 'À vérifier manuellement',
};

// Variante de pastille par statut — voir DataTableBadgeVariant (data-table.component.ts).
// A_VERIFIER_MANUELLEMENT en "danger" : l'opérateur n'a renvoyé aucune réponse, une
// vérification manuelle est requise avant de considérer le retrait traité.
const VARIANTES_STATUT: Record<string, DataTableBadge['variant']> = {
  EN_ATTENTE_VALIDATION: 'warning',
  INITIATED: 'info',
  COMPLETED: 'success',
  COMPLETED_WITH_ERROR: 'warning',
  FAILED: 'danger',
  REJETE: 'danger',
  A_VERIFIER_MANUELLEMENT: 'danger',
};

function libelleStatut(statut?: string): string {
  if (!statut) return '—';
  return LIBELLES_STATUT[statut] ?? statut;
}

function badgeStatut(statut?: string): DataTableBadge | null {
  if (!statut) return null;
  return { text: libelleStatut(statut), variant: VARIANTES_STATUT[statut] ?? 'neutral' };
}

//  Historique des retraits de l'agence 
@Component({
  selector: 'app-withdrawals',
  standalone: true,
  imports: [
    CommonModule,
    DataTableComponent,
    SearchFilterComponent,
    MonthFilterComponent,
    ResetFiltersButtonComponent,
    ErrorStateComponent,
    MatButtonModule,
    MatIconModule,
    CreateWithdrawalDialogComponent,
    FinPaginationComponent,
  ],
  templateUrl: './withdrawals.component.html',
  styleUrl: './withdrawals.component.scss',
})
export class WithdrawalsComponent implements OnInit, OnDestroy {
  private readonly financeData = inject(FINANCE_DATA_SERVICE);
  private readonly snackBar = inject(MatSnackBar);
  private readonly session = inject(SESSION_SERVICE);
  private readonly websocketService = inject(Webstockets);
  private nouveauRetraitSub?: Subscription;
  private readonly currentUser = toSignal(this.session.currentUser$, { initialValue: null });

  
  readonly peutCreer = computed(() => aLaPermission(this.currentUser(), 'withdrawals.create'));

  private readonly persistedFiltres = loadFilters(FILTERS_KEY, FILTERS_DEFAULTS);
  readonly recherche = signal(this.persistedFiltres.recherche);
  readonly periode = signal<Periode | null>(this.persistedFiltres.periode);
  readonly filtresNonDefaut = computed(() =>
    hasNonDefaultFilters({ recherche: this.recherche(), periode: this.periode() }, FILTERS_DEFAULTS),
  );
  readonly page = signal(1);
  readonly taillesPage = TAILLES_PAGE;
  readonly taillePage = signal(TAILLES_PAGE[0]);
  /** Solde disponible de l'agence ; null s'il n'est pas consultable (droit absent, erreur). */
  readonly solde = signal<number | null>(null);
  readonly formatMontant = formatMontantXof;
  readonly items = signal<Retrait[]>([]);
  readonly total = signal(0);
  readonly chargement = signal(true);
  readonly erreur = signal<string | null>(null);
  readonly afficherFormulaireCreation = signal(false);

  // Frais plateforme 
  readonly colonnes: DataTableColumn<Retrait>[] = [
    { key: 'dateRetrait', label: 'Date', sortable: true, format: r => formatFrDate(r.dateRetrait) },
    { key: 'motif', label: 'Motif', format: r => r.motif ?? '—' },
    { key: 'initiateurNom', label: 'Initié par', format: r => r.initiateurNom ?? '—' },
    { key: 'montant', label: 'Montant demandé', align: 'right', sortable: true, format: r => formatMontantXof(r.montant) },
    { key: 'feeAmount', label: 'Frais', align: 'right', format: r => (r.feeAmount !== undefined ? formatMontantXof(r.feeAmount) : '—') },
    { key: 'netAmountReceived', label: 'Net reçu', align: 'right', format: r => (r.netAmountReceived !== undefined ? formatMontantXof(r.netAmountReceived) : '—') },
    {
      key: 'statut',
      label: 'Statut',
      format: r => (r.statut === 'REJETE' && r.motifRejet ? `${libelleStatut(r.statut)} — ${r.motifRejet}` : libelleStatut(r.statut)),
      badge: r => {
        const badge = badgeStatut(r.statut);
        if (!badge) return null;
        return r.statut === 'REJETE' && r.motifRejet ? { ...badge, text: `${badge.text} — ${r.motifRejet}` } : badge;
      },
    },
  ];

  get totalPages(): number {
    return Math.max(1, Math.ceil(this.total() / this.taillePage()));
  }

  constructor() {
    this.charger();
    this.chargerSolde();
  }

  /** Même droit que l'indicateur du tableau de bord (GET /finance/dashboard/kpi). */
  private chargerSolde(): void {
    const user = this.session.getCurrentUser();
    if (!aLaPermission(user, 'dashboard.view', 'agent_payments.view')) return;
    this.financeData.getDashboardKpi().subscribe({
      next: (kpi) => this.solde.set(kpi.soldeDisponible),
      error: () => this.solde.set(null),
    });
  }

  ngOnInit(): void {
    // TEMPS-REEL-WEBSOCKET.md §4 (Admin/Finance) — jusqu'ici seuls les 2
    // boutons "Actualiser" manuels (reessayer/resetFiltres) rafraîchissaient
    // cette liste. controllers/financeStats.js::enregistrerRetrait et
    // controllers/adminRetraits.js notifient désormais tous deux les Super
    // Admin via le type 'Retrait' sur le même canal `newNotification`.
    this.nouveauRetraitSub = this.websocketService.onNewNotification().subscribe((notification: SocketNotification) => {
      if (notification?.type === 'Retrait') {
        this.charger();
      }
    });
  }

  ngOnDestroy(): void {
    this.nouveauRetraitSub?.unsubscribe();
  }

  onRechercheChange(valeur: string): void {
    this.recherche.set(valeur);
    this.page.set(1);
    this.charger();
  }

  onPeriodeChange(periode: Periode | null): void {
    this.periode.set(periode);
    this.page.set(1);
    this.charger();
  }

  changerPage(page: number): void {
    if (page < 1 || page > this.totalPages) return;
    this.page.set(page);
    this.charger();
  }

  changerTaillePage(taille: number): void {
    this.taillePage.set(taille);
    this.page.set(1);
    this.charger();
  }

  reessayer(): void {
    this.charger();
  }

  resetFiltres(): void {
    this.recherche.set(FILTERS_DEFAULTS.recherche);
    this.periode.set(FILTERS_DEFAULTS.periode);
    this.page.set(1);
    this.charger();
  }

  ouvrirNouveauRetrait(): void {
    this.afficherFormulaireCreation.set(true);
  }

  onFormulaireCreationFerme(succes: boolean): void {
    this.afficherFormulaireCreation.set(false);
    if (!succes) return;
    this.snackBar.open('Retrait enregistré avec succès.', 'Fermer', { duration: 5000 });
    this.page.set(1);
    this.charger();
    this.chargerSolde();
  }

  private charger(): void {
    this.chargement.set(true);
    this.erreur.set(null);
    saveFilters(FILTERS_KEY, { recherche: this.recherche(), periode: this.periode() });

    this.financeData
      .getRetraits({
        page: this.page(),
        pageSize: this.taillePage(),
        filter: this.recherche() ? { search: this.recherche() } : undefined,
        periode: this.periode() ?? undefined,
      })
      .subscribe({
        next: page => {
          this.items.set(page.items);
          this.total.set(page.total);
          this.chargement.set(false);
        },
        error: () => {
          this.erreur.set("Impossible de charger l'historique des retraits pour le moment.");
          this.chargement.set(false);
        },
      });
  }
}
