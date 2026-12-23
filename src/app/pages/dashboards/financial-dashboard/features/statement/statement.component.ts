import { Component, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute } from '@angular/router';
import { Client, FactureStatut, LigneReleve, Periode } from '../../models';
import { initiales } from '../../utils/avatar.util';
import { CLIENT_DATA_SERVICE } from '../../data-access/tokens/client-data.token';
import { FACTURE_DATA_SERVICE } from '../../data-access/tokens/facture-data.token';
import { EXPORT_SERVICE } from '../../data-access/tokens/export.token';
import { SESSION_SERVICE } from '../../data-access/tokens/session.token';
import { formatMontantXof } from '../../utils/money.util';
import { bornesPeriode } from '../../utils/periode.util';
import { formatFrDate } from '../../../../../shared/format.util';
import { SearchFilterComponent } from '../../shared/filters/search-filter/search-filter.component';
import { MonthFilterComponent } from '../../shared/filters/month-filter/month-filter.component';
import { ResetFiltersButtonComponent } from '../../shared/filters/reset-filters-button/reset-filters-button.component';
import { ErrorStateComponent } from '../../shared/states/error-state/error-state.component';
import { EmptyStateComponent } from '../../shared/states/empty-state/empty-state.component';
import { StatusBadgeComponent } from '../../shared/status-badge/status-badge.component';
import { badgeFacture } from '../../shared/status-badge/status-badge.util';
import { hasNonDefaultFilters, loadFilters, saveFilters } from '../../../../../shared/filter-persistence.util';

const FILTERS_KEY = 'financialDashboard.statement';
interface StatementFilters {
  debut: Periode | null;
  fin: Periode | null;
}
const FILTERS_DEFAULTS: StatementFilters = { debut: null, fin: null };

// Relevé de paiement.
@Component({
  selector: 'app-statement',
  standalone: true,
  imports: [CommonModule, SearchFilterComponent, MonthFilterComponent, ResetFiltersButtonComponent, ErrorStateComponent, EmptyStateComponent, StatusBadgeComponent],
  templateUrl: './statement.component.html',
  styleUrls: ['./statement.component.scss', './statement-print.scss'],
})
export class StatementComponent {
  private readonly route = inject(ActivatedRoute);
  private readonly clientData = inject(CLIENT_DATA_SERVICE);
  private readonly factureData = inject(FACTURE_DATA_SERVICE);
  private readonly exportService = inject(EXPORT_SERVICE);
  private readonly session = inject(SESSION_SERVICE);

  readonly recherche = signal('');
  readonly resultatsRecherche = signal<Client[]>([]);
  readonly clientSelectionne = signal<Client | null>(null);

  // Plage optionnelle — persistée en sessionStorage (voir shared/filter-persistence.util.ts)
  private readonly persistedFiltres = loadFilters(FILTERS_KEY, FILTERS_DEFAULTS);
  readonly debut = signal<Periode | null>(this.persistedFiltres.debut);
  readonly fin = signal<Periode | null>(this.persistedFiltres.fin);
  readonly filtresNonDefaut = computed(() =>
    hasNonDefaultFilters({ debut: this.debut(), fin: this.fin() }, FILTERS_DEFAULTS),
  );

  readonly lignes = signal<LigneReleve[]>([]);
  readonly rechercheEffectuee = signal(false);
  readonly chargement = signal(false);
  readonly erreur = signal<string | null>(null);

  readonly formatMontant = formatMontantXof;
  readonly formatDate = formatFrDate;
  readonly badgeStatut = badgeFacture;

  readonly totalMontant = computed(() => this.lignes().reduce((somme, ligne) => somme + ligne.montant, 0));
  readonly nbPayees = computed(() => this.lignes().filter((l) => l.statut === FactureStatut.PAYEE).length);
  readonly totalPaye = computed(() => this.lignes().filter((l) => l.statut === FactureStatut.PAYEE).reduce((s, l) => s + l.montant, 0));
  readonly resteAPayer = computed(() => this.totalMontant() - this.totalPaye());

  readonly initiales = initiales;

  constructor() {
    const idClientParam = this.route.snapshot.queryParamMap.get('idClient');
    if (idClientParam) this.chargerClientParId(idClientParam);
  }

  onRechercheChange(valeur: string): void {
    this.recherche.set(valeur);
    if (!valeur.trim()) {
      this.resultatsRecherche.set([]);
      return;
    }
    this.clientData.getClients({ pageSize: 8, filter: { search: valeur } }).subscribe(page => {
      this.resultatsRecherche.set(page.items);
    });
  }


  onRechercheFocus(): void {
    if (this.recherche().trim()) return;
    this.clientData.getClients({ pageSize: 8 }).subscribe(page => {
      this.resultatsRecherche.set(page.items);
    });
  }

  selectionnerClient(client: Client): void {
    this.clientSelectionne.set(client);
    this.resultatsRecherche.set([]);
    this.recherche.set(`${client.nom} ${client.prenom}`);
    this.chargerReleve();
  }

  onDebutChange(periode: Periode | null): void {
    this.debut.set(periode);
    if (this.clientSelectionne()) this.chargerReleve();
  }

  onFinChange(periode: Periode | null): void {
    this.fin.set(periode);
    if (this.clientSelectionne()) this.chargerReleve();
  }

  reessayer(): void {
    this.chargerReleve();
  }

  resetFiltres(): void {
    this.debut.set(FILTERS_DEFAULTS.debut);
    this.fin.set(FILTERS_DEFAULTS.fin);
    saveFilters(FILTERS_KEY, { ...FILTERS_DEFAULTS });
    if (this.clientSelectionne()) this.chargerReleve();
  }

  // Génère un vrai document PDF téléchargeable 
  telechargerPdf(): void {
    const client = this.clientSelectionne();
    if (!client) return;

    const rows = this.lignes().map(ligne => ({
      factureLe: this.formatDate(ligne.factureLe),
      payeLe: ligne.payeLe ? this.formatDate(ligne.payeLe) : '—',
      statut: this.badgeStatut(ligne.statut).label,
      montant: this.formatMontant(ligne.montant),
    }));

    const agence = this.session.getCurrentUser().agence;
    const ligneAgence = agence
      ? `${agence.nom}${agence.quartier ? ' — ' + agence.quartier : ''}${agence.ville ? ', ' + agence.ville : ''}`
      : undefined;
    const ligneClient = `${client.nom} ${client.prenom}${client.quartier ? ' — ' + client.quartier : ''}`;


    const lignePeriode = this.libellePeriode();

    this.exportService.exportToPdf(
      rows,
      [
        { key: 'factureLe', label: 'Facturé le' },
        { key: 'payeLe', label: 'Payé le' },
        { key: 'statut', label: 'Statut' },
        { key: 'montant', label: 'Montant' },
      ],
      `releve-${client.nom}-${client.prenom}`.toLowerCase().replace(/\s+/g, '-'),
      {
        titre: 'Relevé de paiement',
        sousTitre: ligneAgence ? [ligneAgence, ligneClient, lignePeriode] : [ligneClient, lignePeriode],
        total: { label: 'Total', valeur: this.formatMontant(this.totalMontant()) },
      },
    );
  }


  readonly libellePeriode = computed(() => {
    const debut = this.debut();
    const fin = this.fin();
    if (!debut && !fin) return 'Historique complet';

    const optionsDate: Intl.DateTimeFormatOptions = { day: '2-digit', month: 'long', year: 'numeric' };
    const dateDebut = debut ? bornesPeriode(debut).debut : null;
    const dateFin = fin ? bornesPeriode(fin).fin : null;

    if (dateDebut && dateFin) return `Période du ${dateDebut.toLocaleDateString('fr-FR', optionsDate)} au ${dateFin.toLocaleDateString('fr-FR', optionsDate)}`;
    if (dateDebut) return `Période à partir du ${dateDebut.toLocaleDateString('fr-FR', optionsDate)}`;
    return `Période jusqu'au ${dateFin!.toLocaleDateString('fr-FR', optionsDate)}`;
  });

  private chargerClientParId(idClient: string): void {
    this.clientData.getClient(idClient).subscribe(client => {
      this.clientSelectionne.set(client);
      this.recherche.set(`${client.nom} ${client.prenom}`);
      this.chargerReleve();
    });
  }

  private chargerReleve(): void {
    const client = this.clientSelectionne();
    if (!client) return;

    this.chargement.set(true);
    this.erreur.set(null);
    saveFilters(FILTERS_KEY, { debut: this.debut(), fin: this.fin() });
    const plage = this.debut() || this.fin() ? { debut: this.debut() ?? undefined, fin: this.fin() ?? undefined } : undefined;

    this.factureData.getReleve(client.idClient, plage).subscribe({
      next: lignes => {
        this.lignes.set(lignes);
        this.rechercheEffectuee.set(true);
        this.chargement.set(false);
      },
      error: () => {
        this.erreur.set('Impossible de charger le relevé de ce client pour le moment.');
        this.chargement.set(false);
      },
    });
  }
}
