import { Component, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { finalize, Observable } from 'rxjs';
import { toSignal } from '@angular/core/rxjs-interop';
import { AuthService } from '../../../../../services/auth.service';
import { AgencyService } from '../../../../../services/agency.service';
import { ContratCompteurs, ContratService, PageContrats } from '../../../../../services/contrat.service';
import { ServiceLocationService } from '../../../../../services/service-location.service';
import { ServiceLocation } from '../../../../../models/service-location.model';
import { ContractChangeRequest, ContractChangeRequestType, Contrat, FrequenceCollecte } from '../../../../../models/contrat.model';
import { Tarif } from '../../../../../models/agency.model';
import { formatFrDate } from '../../../../../shared/format.util';
import { SearchSelectComponent, SearchSelectOption } from '../../../../../shared/search-select/search-select';
import { Client } from '../../models';
import { CLIENT_DATA_SERVICE } from '../../data-access/tokens/client-data.token';
import { SESSION_SERVICE } from '../../data-access/tokens/session.token';
import { aLaPermission } from '../../models';
import { NotificationService } from '../../../../../services/notification.service';
import { ConfirmDialogService } from '../../../../../services/confirm-dialog.service';
import { LoadingSpinnerComponent } from '../../../../../components/loading-spinner/loading-spinner.component';
import { StatusBadgeComponent } from '../../shared/status-badge/status-badge.component';
import { badgeContrat } from '../../shared/status-badge/status-badge.util';
import { SearchFilterComponent } from '../../shared/filters/search-filter/search-filter.component';
import { ResetFiltersButtonComponent } from '../../shared/filters/reset-filters-button/reset-filters-button.component';
import { hasNonDefaultFilters, loadFilters, saveFilters } from '../../../../../shared/filter-persistence.util';
import { ScrollLockDirective } from '../../../../../shared/scroll-lock.directive';
import { couleurAvatar, initiales } from '../../utils/avatar.util';

const FILTERS_KEY = 'financialDashboard.contracts';
interface ContractsFilters {
  statut: 'actif' | 'suspendu' | 'resilie' | 'expire' | 'Tous';
  search: string;
}
const FILTERS_DEFAULTS: ContractsFilters = { statut: 'Tous', search: '' };

type FiltreStatut = ContractsFilters['statut'];

const ONGLETS_STATUT: { valeur: FiltreStatut; label: string; cle: keyof ContratCompteurs }[] = [
  { valeur: 'Tous', label: 'Tous', cle: 'tous' },
  { valeur: 'actif', label: 'Actifs', cle: 'actif' },
  { valeur: 'suspendu', label: 'Suspendus', cle: 'suspendu' },
  { valeur: 'resilie', label: 'Résiliés', cle: 'resilie' },
  { valeur: 'expire', label: 'Expirés', cle: 'expire' },
];

@Component({
  selector: 'app-contracts',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, LoadingSpinnerComponent, StatusBadgeComponent, SearchFilterComponent, ResetFiltersButtonComponent, ScrollLockDirective, SearchSelectComponent],
  templateUrl: './contracts.component.html',
  styleUrl: './contracts.component.scss',
})
export class ContractsComponent {
  private readonly authService = inject(AuthService);
  private readonly agencyService = inject(AgencyService);
  private readonly contratService = inject(ContratService);
  private readonly serviceLocationService = inject(ServiceLocationService);
  private readonly clientData = inject(CLIENT_DATA_SERVICE);
  private readonly session = inject(SESSION_SERVICE);
  private readonly notificationService = inject(NotificationService);
  private readonly confirmDialog = inject(ConfirmDialogService);

  private readonly currentUser = toSignal(this.session.currentUser$, { initialValue: this.session.getCurrentUser() });
  readonly peutCreer = computed(() => aLaPermission(this.currentUser(), 'contracts.create'));
  // Résiliation / suspension / réactivation / génération de document — gestion du contrat
  // lui-même, distincte du droit de paiement manuel (voir peutPayerManuel ci-dessous).
  readonly peutGerer = computed(() => aLaPermission(this.currentUser(), 'contracts.manage'));
  // Droit dédié au paiement manuel (redevances.component.ts::peutPayerManuel) — n'autorise
  // PAS la résiliation/suspension/réactivation, juste l'accès au lien "Voir les redevances"
  // qui mène à la page où ce paiement s'effectue.
  readonly peutPayerManuel = computed(() => aLaPermission(this.currentUser(), 'contracts.pay_manual'));
  readonly peutVoirColonneActions = computed(() => this.peutGerer() || this.peutPayerManuel());

  readonly badgeContrat = badgeContrat;
  readonly formatDate = formatFrDate;

  readonly contrats = signal<Contrat[]>([]);
  readonly ongletsStatut = ONGLETS_STATUT;
  /** Compteurs des onglets (null tant que le serveur ne les a pas fournis). */
  readonly compteurs = signal<ContratCompteurs | null>(null);
  /** Somme mensuelle des contrats actifs (recherche comprise). */
  readonly revenuActif = signal(0);
  readonly demandesEnAttente = signal<ContractChangeRequest[]>([]);
  readonly demandesHistorique = signal<ContractChangeRequest[]>([]);
  readonly afficherHistoriqueDemandes = signal(false);
  readonly chargementDemandes = signal(false);
  readonly chargementHistoriqueDemandes = signal(false);
  readonly demandeMutationEnCours = signal<string | null>(null);
  /** Contrats visés par une demande en attente : signalés dans le tableau. */
  readonly contratsAvecDemande = computed(() => new Set(this.demandesEnAttente().map((d) => this.demandeContratReference(d))));
  private readonly historiqueDemandesCharge = signal(false);
  readonly chargement = signal(true);
  readonly erreur = signal<string | null>(null);

  // Pagination + filtres (même modèle que ClientListComponent) :
  private static readonly TAILLE_PAGE_DEFAUT = 10;
  private static readonly TAILLES_PAGE_DISPONIBLES = [5, 10, 20, 50, 100];
  readonly taillesPageDisponibles = ContractsComponent.TAILLES_PAGE_DISPONIBLES;
  readonly page = signal(1);
  readonly itemsPerPage = signal(ContractsComponent.TAILLE_PAGE_DEFAUT);
  readonly total = signal(0);
  private readonly persistedFiltres = loadFilters(FILTERS_KEY, FILTERS_DEFAULTS);
  readonly filtreStatut = signal<'actif' | 'suspendu' | 'resilie' | 'expire' | 'Tous'>(this.persistedFiltres.statut);
  readonly filtreSearch = signal(this.persistedFiltres.search);
  readonly filtresNonDefaut = computed(() =>
    hasNonDefaultFilters({ statut: this.filtreStatut(), search: this.filtreSearch() }, FILTERS_DEFAULTS),
  );

  get totalPages(): number {
    return Math.max(1, Math.ceil(this.total() / this.itemsPerPage()));
  }

  get finDePage(): number {
    return Math.min(this.page() * this.itemsPerPage(), this.total());
  }

  readonly creationContratEnCours = signal(false);
  readonly contratMutationEnCours = signal<string | null>(null);

  // Création d'un contrat 
  readonly showCreateModal = signal(false);
  readonly clients = signal<Client[]>([]);
  readonly tariffs = signal<Tarif[]>([]);
  readonly tariffOptions = computed<SearchSelectOption[]>(() =>
    this.tariffs().map((t) => ({ value: t._id!, label: `${t.planType} — ${t.price} FCFA` })),
  );
  // frequenceCollecte : champ requis par le backend (controllers/contrat.js) mais la
  // facturation est TOUJOURS mensuelle quel que soit le contrat (voir
  // services/contratScheduler.js::calculerProchaineDateEcheance, qui ignore ce paramètre
  // et avance systématiquement d'un mois) — plus de sélecteur dans le formulaire, on
  // envoie 'monthly' sans jamais le faire varier.
  readonly newContrat = signal<{ clientId: string; pricingId: string; frequenceCollecte: FrequenceCollecte; endDate: string }>({
    clientId: '',
    pricingId: '',
    frequenceCollecte: 'monthly',
    endDate: '',
  });
  readonly clientSearch = signal('');
  readonly clientDropdownOpen = signal(false);

  // Contrat couvrant plusieurs lieux (le client demande, l'agence sélectionne les zones
  // concernées) — un Contrat distinct est créé par lieu sélectionné côté backend, jamais
  // un contrat unique multi-lieux (voir services/contrat.js::creerContratsMultiLieux).
  // Sélection vide = comportement inchangé (contrat "compte entier", un seul créé).
  readonly clientServiceLocations = signal<ServiceLocation[]>([]);
  readonly isLoadingClientLocations = signal(false);
  readonly selectedServiceLocationIds = signal<string[]>([]);

  readonly selectedTarifPrice = computed(() => {
    const pricingId = this.newContrat().pricingId;
    return this.tariffs().find(t => t._id === pricingId)?.price ?? 0;
  });

  readonly montantTotalPreview = computed(() => {
    const nombreLieux = this.selectedServiceLocationIds().length || 1;
    return this.selectedTarifPrice() * nombreLieux;
  });

  readonly filteredClients = computed(() => {
    const terme = this.clientSearch().trim().toLowerCase();
    const tous = this.clients();
    if (!terme) return tous;
    return tous.filter(c => `${c.nom} ${c.prenom}`.toLowerCase().includes(terme));
  });

  readonly selectedClientLabel = computed(() => {
    const client = this.clients().find(c => c.idClient === this.newContrat().clientId);
    return client ? `${client.nom} ${client.prenom}` : '';
  });

  constructor() {
    this.charger();
  }

  reessayer(): void {
    this.charger();
  }

  resetFiltres(): void {
    this.filtreStatut.set(FILTERS_DEFAULTS.statut);
    this.filtreSearch.set(FILTERS_DEFAULTS.search);
    this.page.set(1);
    this.charger();
  }

  private agencyId(): string | undefined {
    return this.authService.getCurrentUser()?.agencyId;
  }

  private charger(): void {
    const agencyId = this.agencyId();
    if (!agencyId) {
      this.erreur.set("Aucune agence associée à votre compte.");
      this.chargement.set(false);
      return;
    }
    this.chargement.set(true);
    this.erreur.set(null);
    const statut = this.filtreStatut();
    saveFilters(FILTERS_KEY, { statut, search: this.filtreSearch() });
    this.contratService
      .getContratsByAgence$(agencyId, {
        page: this.page(),
        pageSize: this.itemsPerPage(),
        statut: statut === 'Tous' ? undefined : statut,
        search: this.filtreSearch() || undefined,
      })
      .subscribe({
        next: (resultat: PageContrats) => {
          this.contrats.set(resultat.items);
          this.total.set(resultat.total);
          this.compteurs.set(resultat.compteurs ?? null);
          this.revenuActif.set(resultat.revenuActif ?? 0);
          this.chargement.set(false);
          this.chargerDemandesEnAttente();
        },
        error: () => {
          this.erreur.set('Impossible de charger les contrats pour le moment.');
          this.chargement.set(false);
        },
      });
  }

  private chargerDemandesEnAttente(): void {
    if (!this.peutGerer()) return;
    this.chargementDemandes.set(true);
    this.contratService.getDemandesContratAgence$().subscribe({
      next: (demandes) => {
        this.demandesEnAttente.set(demandes);
        this.chargementDemandes.set(false);
      },
      error: () => {
        this.chargementDemandes.set(false);
        this.notificationService.showError('Erreur', 'Impossible de charger les demandes de modification de contrat.');
      },
    });
  }

  toggleHistoriqueDemandes(): void {
    const afficher = !this.afficherHistoriqueDemandes();
    this.afficherHistoriqueDemandes.set(afficher);
    if (!afficher || this.historiqueDemandesCharge()) return;

    this.chargementHistoriqueDemandes.set(true);
    this.contratService.getDemandesContratAgence$(true).subscribe({
      next: (demandes) => {
        this.demandesHistorique.set(demandes);
        this.historiqueDemandesCharge.set(true);
        this.chargementHistoriqueDemandes.set(false);
      },
      error: () => {
        this.afficherHistoriqueDemandes.set(false);
        this.chargementHistoriqueDemandes.set(false);
        this.notificationService.showError('Erreur', 'Impossible de charger l’historique des demandes.');
      },
    });
  }

  async approuverDemande(demande: ContractChangeRequest): Promise<void> {
    if (this.demandeMutationEnCours()) return;
    const ok = await this.confirmDialog.confirm({
      title: 'Approuver cette demande ?',
      message: 'Le statut du contrat sera modifié après votre confirmation.',
      variant: 'success',
      confirmLabel: 'Approuver',
    });
    if (!ok) return;

    this.demandeMutationEnCours.set(demande._id);
    this.contratService.approuverDemandeContrat$(demande._id)
      .pipe(finalize(() => this.demandeMutationEnCours.set(null)))
      .subscribe({
        next: () => {
          this.notificationService.showSuccess('Demande approuvée', 'Le contrat a été mis à jour.');
          this.historiqueDemandesCharge.set(false);
          this.charger();
        },
        error: (err: any) => this.notificationService.showError('Erreur', err?.error?.message ?? 'Impossible d’approuver la demande.'),
      });
  }

  async refuserDemande(demande: ContractChangeRequest): Promise<void> {
    if (this.demandeMutationEnCours()) return;
    const rejectionReason = await this.confirmDialog.confirmWithInput({
      title: 'Refuser cette demande ?',
      message: 'Le motif du refus sera transmis au client.',
      variant: 'danger',
      confirmLabel: 'Refuser la demande',
      inputField: { placeholder: 'Motif du refus', multiline: true, required: true },
    });
    if (rejectionReason === null) return;
    if (!rejectionReason.trim()) {
      this.notificationService.showError('Motif obligatoire', 'Veuillez renseigner le motif du refus.');
      return;
    }

    this.demandeMutationEnCours.set(demande._id);
    this.contratService.refuserDemandeContrat$(demande._id, rejectionReason.trim())
      .pipe(finalize(() => this.demandeMutationEnCours.set(null)))
      .subscribe({
        next: () => {
          this.notificationService.showSuccess('Demande refusée', 'Le contrat conserve son statut actuel.');
          this.historiqueDemandesCharge.set(false);
          this.charger();
        },
        error: (err: any) => this.notificationService.showError('Erreur', err?.error?.message ?? 'Impossible de refuser la demande.'),
      });
  }

  demandeTypeLabel(type: ContractChangeRequestType): string {
    return type === 'SUSPENSION' ? 'Suspension' : 'Résiliation';
  }

  demandeClientName(demande: ContractChangeRequest): string {
    if (typeof demande.clientId === 'string') return 'Client';
    return `${demande.clientId.firstName} ${demande.clientId.lastName}`;
  }

  demandeContratReference(demande: ContractChangeRequest): string {
    return typeof demande.contractId === 'string' ? demande.contractId : demande.contractId._id;
  }

  /** Couleur de la puce de statut d'une demande traitée. */
  demandeStatusTone(status: ContractChangeRequest['status']): 'success' | 'danger' | 'muted' | 'warning' {
    if (status === 'APPROVED') return 'success';
    if (status === 'REJECTED') return 'danger';
    if (status === 'CANCELLED') return 'muted';
    return 'warning';
  }

  demandeClientPhone(demande: ContractChangeRequest): string {
    return typeof demande.clientId === 'object' ? demande.clientId.phone ?? '' : '';
  }

  demandeReviewerName(demande: ContractChangeRequest): string {
    const r = demande.reviewedBy;
    return r && typeof r === 'object' ? `${r.firstName} ${r.lastName}` : '';
  }

  demandeStatusLabel(status: ContractChangeRequest['status']): string {
    const labels: Record<ContractChangeRequest['status'], string> = {
      PENDING: 'En attente',
      APPROVED: 'Acceptée',
      REJECTED: 'Refusée',
      CANCELLED: 'Annulée par le client',
    };
    return labels[status];
  }

  changerFiltreStatut(statut: FiltreStatut): void {
    if (statut === this.filtreStatut()) return;
    this.filtreStatut.set(statut);
    this.page.set(1);
    this.charger();
  }

  onRechercheChange(search: string): void {
    this.filtreSearch.set(search);
    this.page.set(1);
    this.charger();
  }

  changerPage(page: number): void {
    if (page < 1 || page > this.totalPages) return;
    this.page.set(page);
    this.charger();
  }

  changerTaillePage(taille: number): void {
    this.itemsPerPage.set(taille);
    this.page.set(1);
    this.charger();
  }

  /** Fenêtre glissante de 5 numéros de page — même algorithme que
   * ClientListComponent (financial-dashboard) et agency-dashboard.ts::getClientPaginationPages. */
  getPageNumbers(): number[] {
    const pages: number[] = [];
    const maxPagesToShow = 5;
    const half = Math.floor(maxPagesToShow / 2);

    let start = Math.max(1, this.page() - half);
    const end = Math.min(this.totalPages, start + maxPagesToShow - 1);
    if (end - start + 1 < maxPagesToShow) {
      start = Math.max(1, end - maxPagesToShow + 1);
    }

    for (let i = start; i <= end; i += 1) {
      pages.push(i);
    }
    return pages;
  }

  contratClientName(contrat: Contrat): string {
    const client = contrat.clientId;
    return typeof client === 'object' ? `${client.firstName} ${client.lastName}` : '';
  }

  contratClientPhone(contrat: Contrat): string {
    const client = contrat.clientId;
    return typeof client === 'object' ? client.phone ?? '' : '';
  }

  readonly initiales = initiales;
  readonly couleurAvatar = couleurAvatar;

  contratPlanLabel(contrat: Contrat): string {
    const plan = contrat.pricingId;
    return typeof plan === 'object' && plan ? plan.planType : '';
  }

  /** Suffixe de période affiché après le prix. */
  contratPeriodeSuffixe(frequence: string): string {
    const suffixes: Record<string, string> = { daily: '/ jour', weekly: '/ semaine', monthly: '/ mois' };
    return suffixes[frequence] ?? '';
  }

  /** Référence courte lisible d'un contrat (6 derniers caractères). */
  referenceCourte(id: string): string {
    return id ? id.slice(-6).toUpperCase() : '';
  }

  /** Date clé selon le statut : résiliation, suspension ou fin prévue. */
  contratDateCle(contrat: Contrat): { label: string; date: string } | null {
    if (contrat.status === 'resilie' && contrat.dateResiliation) return { label: 'Résilié le', date: contrat.dateResiliation };
    if (contrat.status === 'suspendu' && contrat.dateSuspension) return { label: 'Suspendu le', date: contrat.dateSuspension };
    if (contrat.endDate) return { label: contrat.status === 'expire' ? 'Expiré le' : "Jusqu'au", date: contrat.endDate };
    return null;
  }

  contratFrequenceLabel(frequence: string): string {
    const labels: Record<string, string> = { daily: 'Quotidienne', weekly: 'Hebdomadaire', monthly: 'Mensuelle' };
    return labels[frequence] ?? frequence;
  }

  /** "Tous les lieux" = contrat "compte entier" (serviceLocationId absent — voir
   * services/eligibility.service.js pour sa portée réelle, limitée au lieu principal). */
  contratServiceLocationLabel(contrat: Contrat): string {
    const lieu = contrat.serviceLocationId;
    return typeof lieu === 'object' && lieu ? lieu.name : 'Tous les lieux';
  }

  // Création 

  openCreateModal(): void {
    this.newContrat.set({ clientId: '', pricingId: '', frequenceCollecte: 'monthly', endDate: '' });
    this.clientSearch.set('');
    this.clientDropdownOpen.set(false);
    this.clientServiceLocations.set([]);
    this.selectedServiceLocationIds.set([]);
    this.showCreateModal.set(true);
    this.chargerClients();
    this.chargerTarifs();
  }

  closeCreateModal(): void {
    this.showCreateModal.set(false);
  }

  toggleClientDropdown(): void {
    this.clientDropdownOpen.update(v => !v);
  }

  selectClient(client: Client): void {
    this.newContrat.update(v => ({ ...v, clientId: client.idClient }));
    this.clientDropdownOpen.set(false);
    this.clientSearch.set('');
    this.chargerLieuxClient(client.idClient);
  }

  private chargerLieuxClient(clientId: string): void {
    this.selectedServiceLocationIds.set([]);
    this.clientServiceLocations.set([]);
    if (!clientId) return;
    this.isLoadingClientLocations.set(true);
    this.serviceLocationService.listByClient$(clientId).subscribe({
      next: ({ data }) => {
        this.clientServiceLocations.set(data || []);
        this.isLoadingClientLocations.set(false);
      },
      error: () => {
        this.clientServiceLocations.set([]);
        this.isLoadingClientLocations.set(false);
      },
    });
  }

  toggleServiceLocationSelection(locationId: string): void {
    this.selectedServiceLocationIds.update((ids) =>
      ids.includes(locationId) ? ids.filter((id) => id !== locationId) : [...ids, locationId],
    );
  }

  //  Setters plutôt qu'un binding inline dans le HTML.
  setPricingId(pricingId: string): void {
    this.newContrat.update(v => ({ ...v, pricingId }));
  }

  setEndDate(endDate: string): void {
    this.newContrat.update(v => ({ ...v, endDate }));
  }

  onCreerContrat(): void {
    if (this.creationContratEnCours()) return;
    const agencyId = this.agencyId();
    const { clientId, pricingId, frequenceCollecte, endDate } = this.newContrat();
    if (!agencyId || !clientId || !pricingId || !frequenceCollecte) {
      this.notificationService.showError('Erreur', 'Merci de renseigner le client, le plan tarifaire et la fréquence.');
      return;
    }

    const serviceLocationIds = this.selectedServiceLocationIds();
    this.creationContratEnCours.set(true);

    // Un ou plusieurs lieux sélectionnés -> un Contrat par lieu (montant total = tarif ×
    // nombre de lieux) ; aucun lieu sélectionné -> comportement historique inchangé (un
    // seul contrat "compte entier").
    const requete: Observable<any> = serviceLocationIds.length > 0
      ? this.contratService.creerContratsMultiLieux$({ clientId, agencyId, pricingId, frequenceCollecte, endDate: endDate || undefined, serviceLocationIds })
      : this.contratService.creerContrat$({ clientId, agencyId, pricingId, frequenceCollecte, endDate: endDate || undefined });

    requete
      .pipe(finalize(() => this.creationContratEnCours.set(false)))
      .subscribe({
        next: (res: any) => {
          const message = serviceLocationIds.length > 0
            ? `${serviceLocationIds.length} contrat(s) créé(s) avec succès (${res.montantTotal} FCFA au total).`
            : 'Contrat créé avec succès.';
          this.notificationService.showSuccess('Succès', message);
          this.closeCreateModal();
          this.charger();
        },
        error: (err: any) => {
          this.notificationService.showError('Erreur', err?.error?.message ?? 'Impossible de créer le contrat.');
        },
      });
  }

  async onResilierContrat(contrat: Contrat): Promise<void> {
    if (this.contratMutationEnCours()) return;
    const raisonSaisie = await this.confirmDialog.confirmWithInput({
      title: 'Résilier ce contrat ?',
      message: 'Êtes-vous sûr de vouloir résilier ce contrat ? Le motif est conservé sur le contrat.',
      variant: 'danger',
      confirmLabel: 'Résilier',
      inputField: { placeholder: 'Motif de résiliation (optionnel)' },
    });
    if (raisonSaisie === null) return;
    const raison = raisonSaisie || undefined;
    this.contratMutationEnCours.set(contrat._id);
    this.contratService.resilierContrat$(contrat._id, raison)
      .pipe(finalize(() => this.contratMutationEnCours.set(null)))
      .subscribe({
        next: () => {
          this.notificationService.showSuccess('Succès', 'Contrat résilié avec succès.');
          this.charger();
        },
        error: (err: any) => this.notificationService.showError('Erreur', err?.error?.message ?? 'Impossible de résilier le contrat.'),
      });
  }

  async onSuspendreContrat(contrat: Contrat): Promise<void> {
    if (this.contratMutationEnCours()) return;
    const ok = await this.confirmDialog.confirm({
      title: 'Suspendre ce contrat ?',
      message: 'Êtes-vous sûr de vouloir suspendre ce contrat ?',
      variant: 'primary',
      confirmLabel: 'Suspendre',
    });
    if (!ok) return;
    this.contratMutationEnCours.set(contrat._id);
    this.contratService.suspendreContrat$(contrat._id)
      .pipe(finalize(() => this.contratMutationEnCours.set(null)))
      .subscribe({
        next: () => {
          this.notificationService.showSuccess('Succès', 'Contrat suspendu avec succès.');
          this.charger();
        },
        error: (err: any) => this.notificationService.showError('Erreur', err?.error?.message ?? 'Impossible de suspendre le contrat.'),
      });
  }

  async onReactiverContrat(contrat: Contrat): Promise<void> {
    if (this.contratMutationEnCours()) return;
    const ok = await this.confirmDialog.confirm({
      title: 'Réactiver ce contrat ?',
      message: 'Êtes-vous sûr de vouloir réactiver ce contrat ?',
      variant: 'success',
      confirmLabel: 'Réactiver',
    });
    if (!ok) return;
    this.contratMutationEnCours.set(contrat._id);
    this.contratService.reactiverContrat$(contrat._id)
      .pipe(finalize(() => this.contratMutationEnCours.set(null)))
      .subscribe({
        next: () => {
          this.notificationService.showSuccess('Succès', 'Contrat réactivé avec succès.');
          this.charger();
        },
        error: (err: any) => this.notificationService.showError('Erreur', err?.error?.message ?? 'Impossible de réactiver le contrat.'),
      });
  }

  /**
   * `contrat.documentUrl` (stocké en base) n'est plus consultable directement — PDF en
   * type Cloudinary 'private' (backend, services/pdfContrat.js) : une URL signée à
   * durée limitée doit être régénérée à chaque consultation.
   */
  onVoirDocument(contrat: Contrat): void {
    this.contratService.getDocumentUrl$(contrat._id).subscribe({
      next: (res) => window.open(res.documentUrl, '_blank'),
      error: (err: any) => this.notificationService.showError('Erreur', err?.error?.message ?? 'Impossible d\'ouvrir le document.'),
    });
  }

  onGenererDocument(contrat: Contrat): void {
    if (this.contratMutationEnCours()) return;
    this.contratMutationEnCours.set(contrat._id);
    this.contratService.genererDocument$(contrat._id)
      .pipe(finalize(() => this.contratMutationEnCours.set(null)))
      .subscribe({
        next: (reponse: any) => {
          this.notificationService.showSuccess('Succès', 'Document généré avec succès.');
          if (reponse?.documentUrl) window.open(reponse.documentUrl, '_blank');
          this.charger();
        },
        error: (err: any) => this.notificationService.showError('Erreur', err?.error?.message ?? 'Impossible de générer le document.'),
      });
  }

  private chargerClients(): void {
    this.clientData.getClients({ page: 1, pageSize: 200 }).subscribe({
      next: page => this.clients.set(page.items),
      error: () => this.clients.set([]),
    });
  }

  // Le typage `Observable<Tarif[]>` de `AgencyService.getAgencyAllTarifs$` ne correspond
  // pas à la réponse réelle du serveur : `getPricingsController` renvoie
  // `{success, data: Tarif[]}` (routes/pricingAgency.js), jamais un tableau nu — tous les
  // autres appelants (agency-dashboard.ts, agencies.ts, agency-details.ts) lisent déjà
  // `response.data`, ce n'était pas un bug à corriger.
  private chargerTarifs(): void {
    const agencyId = this.agencyId();
    if (!agencyId) return;
    this.agencyService.getAgencyAllTarifs$(agencyId).subscribe({
      next: (response: any) => this.tariffs.set(response?.data ?? []),
      error: () => this.tariffs.set([]),
    });
  }
}
