import { Component, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, RouterModule } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { map } from 'rxjs';
import { Client } from '../../models';
import { CLIENT_DATA_SERVICE } from '../../data-access/tokens/client-data.token';
import { SESSION_SERVICE } from '../../data-access/tokens/session.token';
import { InfoTabComponent } from './tabs/info-tab/info-tab.component';
import { BillingTabComponent } from './tabs/billing-tab/billing-tab.component';
import { SubscriptionTabComponent } from './tabs/subscription-tab/subscription-tab.component';
import { ErrorStateComponent } from '../../shared/states/error-state/error-state.component';
import { StatusBadgeComponent } from '../../shared/status-badge/status-badge.component';
import { badgeStatutClient } from '../../shared/status-badge/status-badge.util';
import { couleurAvatar, initiales } from '../../utils/avatar.util';

type OngletClientSheet = 'info' | 'facturation' | 'abonnements';

// Fiche client
@Component({
  selector: 'app-client-sheet',
  standalone: true,
  imports: [CommonModule, RouterModule, InfoTabComponent, BillingTabComponent, SubscriptionTabComponent, ErrorStateComponent, StatusBadgeComponent],
  templateUrl: './client-sheet.component.html',
  styleUrl: './client-sheet.component.scss',
})
export class ClientSheetComponent {
  private readonly route = inject(ActivatedRoute);
  private readonly clientData = inject(CLIENT_DATA_SERVICE);
  private readonly session = inject(SESSION_SERVICE);

  private readonly currentUser = toSignal(this.session.currentUser$, { initialValue: this.session.getCurrentUser() });
  readonly afficherFacturation = computed(() => this.currentUser().droitsFinance);

  readonly idClient = toSignal(
    this.route.paramMap.pipe(map(params => params.get('idClient') ?? '')),
    { initialValue: this.route.snapshot.paramMap.get('idClient') ?? '' },
  );

  readonly badgeStatut = badgeStatutClient;
  readonly initiales = initiales;
  readonly couleurAvatar = couleurAvatar;

  readonly client = signal<Client | null>(null);
  readonly chargement = signal(true);
  readonly erreur = signal<string | null>(null);
  // ?onglet=facturation : retour depuis la page Redevances (voir
  // redevances.component.ts::retour et billing-tab.component.ts::allerVersPaiementManuel)
  // — rouvre directement sur Facturation plutôt que sur Informations par défaut. Filtré
  // par afficherFacturation() comme le fait déjà changerOnglet() pour un clic manuel.
  readonly ongletActif = signal<OngletClientSheet>(
    (() => {
      const onglet = this.route.snapshot.queryParamMap.get('onglet');
      return (onglet === 'facturation' || onglet === 'abonnements') && this.afficherFacturation() ? onglet : 'info';
    })(),
  );

  constructor() {
    this.charger();
  }

  changerOnglet(onglet: OngletClientSheet): void {
    if ((onglet === 'facturation' || onglet === 'abonnements') && !this.afficherFacturation()) return;
    this.ongletActif.set(onglet);
  }

  reessayer(): void {
    this.charger();
  }

  private charger(): void {
    this.chargement.set(true);
    this.erreur.set(null);
    this.clientData.getClient(this.idClient()).subscribe({
      next: client => {
        this.client.set(client);
        this.chargement.set(false);
      },
      error: () => {
        this.erreur.set('Impossible de charger la fiche client.');
        this.chargement.set(false);
      },
    });
  }
}
