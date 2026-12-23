import { Component, computed, effect, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { AgencyService } from '../../../../../../services/agency.service';
import { NotificationService } from '../../../../../../services/notification.service';
import { ConfirmDialogService } from '../../../../../../services/confirm-dialog.service';
import {
  FinancePermission,
  GROUPES_DROITS_FINANCIERS,
  PERMISSIONS_GOUVERNANCE as FINANCE_PERMISSIONS_GOUVERNANCE,
  PERMISSIONS_ONGLETS,
  PRESETS_ROLE,
  Role,
} from '../../../../financial-dashboard/models';
import { ResetFiltersButtonComponent } from '../../../../financial-dashboard/shared/filters/reset-filters-button/reset-filters-button.component';
import { FINANCIAL_ROLE_FRONTEND_VERS_BACKEND, ManagerRoleAccess, agencesDesManagers, filtrerManagers } from '../shared/manager-role-access.model';
import { ManagerRoleAccessListService } from '../shared/manager-role-access-list.service';
import { hasNonDefaultFilters, loadFilters, saveFilters } from '../../../../../../shared/filter-persistence.util';

const LABEL_ROLE_FINANCE: Record<Role, string> = {
  [Role.COMPTABLE]: 'Comptable',
  [Role.MANAGER_TERRAIN]: 'Manager terrain',
  [Role.ADMINISTRATEUR]: 'Administrateur',
};

/** Ce que recouvre chaque rôle financier (aide au choix, voir PRESETS_ROLE). */
const DESCRIPTION_ROLE_FINANCE: Record<Role, string> = {
  [Role.COMPTABLE]: 'Paiements, retraits, facturation mensuelle, contrats et paiements des agents.',
  [Role.MANAGER_TERRAIN]: 'Consultation des statistiques, paiements, abonnés et contrats, sans action financière.',
  [Role.ADMINISTRATEUR]: 'Tous les droits du module, y compris la gestion des droits financiers.',
};

const FILTERS_KEY = 'adminDashboard.financeAccess';
const FILTERS_DEFAULTS = { recherche: '', filtreAgence: '' };

/**
 * Onglet "Droits financiers" du dashboard super_admin — pendant plateforme entière des
 * sections 1-4 de agency-dashboard/features/administration/roles-access/roles-access.ts
 * (Rôle attribué, Accès au module financier, Accès aux onglets, Droits financiers
 * détaillés), personnel = managers de toutes agences. Séparé de l'onglet Permissions
 * Administration (même scission que côté agence : roles-access vs administration-
 * permissions) — chaque onglet ne touche que son propre domaine, même liste source
 * partagée (ManagerRoleAccessListService) pour ne pas dupliquer le chargement.
 */
@Component({
  selector: 'app-admin-finance-access',
  standalone: true,
  imports: [CommonModule, FormsModule, ResetFiltersButtonComponent],
  templateUrl: './admin-finance-access.html',
  styleUrl: '../admin-roles-access-shared.scss',
})
export class AdminFinanceAccess {
  private readonly listeService = inject(ManagerRoleAccessListService);
  private readonly agencyService = inject(AgencyService);
  private readonly notification = inject(NotificationService);
  private readonly confirmDialog = inject(ConfirmDialogService);

  readonly descriptionRoleFinance = DESCRIPTION_ROLE_FINANCE;
  readonly labelRoleFinance = LABEL_ROLE_FINANCE;
  readonly rolesFinance = Object.values(Role);
  readonly permissionsOnglets = PERMISSIONS_ONGLETS;
  readonly groupesDroitsFinanciers = GROUPES_DROITS_FINANCIERS;

  readonly utilisateurs = signal<ManagerRoleAccess[]>([]);
  readonly chargement = signal(true);
  readonly erreurChargement = signal(false);
  private readonly persistedFiltres = loadFilters(FILTERS_KEY, FILTERS_DEFAULTS);
  readonly recherche = signal(this.persistedFiltres.recherche);
  readonly filtreAgence = signal(this.persistedFiltres.filtreAgence);
  readonly filtresNonDefaut = computed(() =>
    hasNonDefaultFilters({ recherche: this.recherche(), filtreAgence: this.filtreAgence() }, FILTERS_DEFAULTS),
  );
  private readonly selectionId = signal<string | null>(null);

  private readonly brouillon = signal<Set<FinancePermission>>(new Set());
  readonly enregistrementEnCours = signal(false);

  /** Passe à vrai un instant quand un clic sur un autre manager est bloqué par des
   * modifications non enregistrées : fait vibrer le bandeau d'avertissement. */
  readonly selectionBloquee = signal(false);

  /** Toutes les clés réglables à la main (onglets + droits détaillés). */
  private readonly toutesCles: FinancePermission[] = [
    ...PERMISSIONS_ONGLETS.map((o) => o.cle),
    ...GROUPES_DROITS_FINANCIERS.flatMap((g) => g.droits.map((d) => d.cle)),
  ];
  readonly totalDroits = this.toutesCles.length;
  readonly clesOnglets: FinancePermission[] = PERMISSIONS_ONGLETS.map((o) => o.cle);

  constructor() {
    effect(() => saveFilters(FILTERS_KEY, { recherche: this.recherche(), filtreAgence: this.filtreAgence() }));
    this.charger();
  }

  resetFiltres(): void {
    this.recherche.set(FILTERS_DEFAULTS.recherche);
    this.filtreAgence.set(FILTERS_DEFAULTS.filtreAgence);
  }

  readonly agences = computed(() => agencesDesManagers(this.utilisateurs()));

  readonly utilisateursFiltres = computed(() =>
    filtrerManagers(this.utilisateurs(), this.recherche(), this.filtreAgence()),
  );

  readonly utilisateurSelectionne = computed(
    () => this.utilisateurs().find((u) => u.idUtilisateur === this.selectionId()) ?? null,
  );

  readonly droitsFinanceActifs = computed(() => this.utilisateurSelectionne()?.droitsFinance ?? false);

  readonly modifie = computed(() => {
    const u = this.utilisateurSelectionne();
    if (!u) return false;
    const projet = this.brouillon();
    if (u.financePermissions.length !== projet.size) return true;
    return u.financePermissions.some((cle) => !projet.has(cle));
  });

  /** Nombre de droits ajoutés ou retirés par rapport à l'enregistrement. */
  readonly nbModifications = computed(() => {
    const u = this.utilisateurSelectionne();
    if (!u) return 0;
    const actuel = new Set(u.financePermissions);
    const projet = this.brouillon();
    let n = 0;
    projet.forEach((cle) => { if (!actuel.has(cle)) n++; });
    actuel.forEach((cle) => { if (!projet.has(cle)) n++; });
    return n;
  });

  /** Managers ayant l'accès au module financier activé. */
  readonly nbAvecAcces = computed(() => this.utilisateurs().filter((u) => u.droitsFinance).length);
  /** Managers ayant un rôle financier attribué. */
  readonly nbAvecRole = computed(() => this.utilisateurs().filter((u) => !!u.financialRole).length);

  selectionner(u: ManagerRoleAccess): void {
    if (u.idUtilisateur === this.selectionId()) return;
    if (this.modifie()) {
      this.selectionBloquee.set(true);
      setTimeout(() => this.selectionBloquee.set(false), 450);
      return;
    }
    this.selectionId.set(u.idUtilisateur);
    this.brouillon.set(new Set(u.financePermissions));
  }

  /** Droits accordés (enregistrés) parmi les clés réglables. */
  nbDroits(u: ManagerRoleAccess): number {
    return this.toutesCles.filter(
      (cle) => u.financePermissions.includes(cle) || (u.financialRole === Role.ADMINISTRATEUR && FINANCE_PERMISSIONS_GOUVERNANCE.includes(cle)),
    ).length;
  }

  nbCoches(cles: FinancePermission[]): number {
    return cles.filter((c) => this.estCoche(c)).length;
  }

  /** Coche toutes les clés modifiables si elles ne le sont pas déjà toutes, sinon les décoche. */
  basculerEnsemble(cles: FinancePermission[]): void {
    if (!this.droitsFinanceActifs()) return;
    const modifiables = cles.filter((c) => !this.estImplicite(c));
    const tout = modifiables.every((c) => this.brouillon().has(c));
    const projet = new Set(this.brouillon());
    modifiables.forEach((c) => (tout ? projet.delete(c) : projet.add(c)));
    this.brouillon.set(projet);
  }

  /** Changement de rôle depuis l'écran : appliqué immédiatement, donc confirmé d'abord. */
  async demanderChangementRole(u: ManagerRoleAccess, role: Role | null): Promise<void> {
    if (u.financialRole === role) return;
    const ok = await this.confirmDialog.confirm({
      title: role ? 'Attribuer le rôle ' + this.labelRoleFinance[role] + ' ?' : 'Retirer le rôle financier ?',
      message: role
        ? 'Le changement est appliqué immédiatement. Les droits détaillés de ' + u.identifiants + ' (' + u.agenceNom + ') seront remplacés par ceux du rôle.'
        : 'Le changement est appliqué immédiatement. ' + u.identifiants + ' (' + u.agenceNom + ') perdra les droits liés à son rôle financier.',
      variant: role ? ('primary' as const) : ('danger' as const),
      confirmLabel: role ? 'Attribuer' : 'Retirer',
    });
    if (ok) this.changerRole(u, role);
  }

  /** Coupure de l'accès au module confirmée ; l'activation se fait directement. */
  async demanderBasculeDroitsFinance(u: ManagerRoleAccess): Promise<void> {
    if (u.droitsFinance) {
      const ok = await this.confirmDialog.confirm({
        title: "Couper l'accès au module financier ?",
        message: u.identifiants + " n'aura plus accès à aucun écran financier, quels que soient ses droits détaillés. Ses droits sont conservés pour une réactivation.",
        variant: 'danger',
        confirmLabel: "Couper l'accès",
      });
      if (!ok) return;
    }
    this.basculerDroitsFinance(u);
  }

  initiales(identifiants: string): string {
    return identifiants
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((mot) => mot.charAt(0).toUpperCase())
      .join('');
  }

  // role=null retire le rôle financier (et donc tous les droits qui en dépendent) — même
  // capacité que le select rapide "Aucun rôle financier" du tableau Utilisateurs
  // (admin-dashboard.ts::assignFinancialRole), qui manquait à cet écran plus détaillé :
  // seuls Comptable/Manager terrain/Administrateur étaient sélectionnables, jamais "Aucun".
  changerRole(u: ManagerRoleAccess, role: Role | null): void {
    const financialRole = role ? FINANCIAL_ROLE_FRONTEND_VERS_BACKEND[role] : null;
    this.agencyService.setEmployeeFinancialRole$(u.idUtilisateur, financialRole, u.agencyId).subscribe({
      next: () => {
        this.notification.showSuccess(
          'Rôle mis à jour',
          role ? `${u.identifiants} est maintenant ${this.labelRoleFinance[role]}.` : `Rôle financier retiré à ${u.identifiants}.`,
        );
        this.charger();
      },
      error: (err: HttpErrorResponse) => this.notification.showError('Rôle non mis à jour', this.messageErreur(err)),
    });
  }

  basculerDroitsFinance(u: ManagerRoleAccess): void {
    this.agencyService.toggleEmployeeDroitsFinance$(u.idUtilisateur, u.agencyId).subscribe({
      next: (maj) => {
        this.notification.showSuccess(
          'Droits financiers mis à jour',
          maj?.droitsFinance ? 'Accès au module financier activé.' : 'Accès au module financier désactivé.',
        );
        this.charger();
      },
      error: (err: HttpErrorResponse) => this.notification.showError('Droits non mis à jour', this.messageErreur(err)),
    });
  }

  estImplicite(cle: FinancePermission): boolean {
    const u = this.utilisateurSelectionne();
    return !!u && u.financialRole === Role.ADMINISTRATEUR && FINANCE_PERMISSIONS_GOUVERNANCE.includes(cle);
  }

  estCoche(cle: FinancePermission): boolean {
    return this.estImplicite(cle) || this.brouillon().has(cle);
  }

  basculerPermission(cle: FinancePermission): void {
    if (this.estImplicite(cle) || !this.droitsFinanceActifs()) return;
    const projet = new Set(this.brouillon());
    if (projet.has(cle)) projet.delete(cle);
    else projet.add(cle);
    this.brouillon.set(projet);
  }

  appliquerPreregleRole(): void {
    const u = this.utilisateurSelectionne();
    if (!u || !this.droitsFinanceActifs() || !u.financialRole) return;
    this.brouillon.set(new Set(PRESETS_ROLE[u.financialRole]));
  }

  enregistrer(): void {
    const u = this.utilisateurSelectionne();
    if (!u) return;
    this.enregistrementEnCours.set(true);
    this.agencyService.setEmployeeFinancePermissions$(u.idUtilisateur, [...this.brouillon()], u.agencyId).subscribe({
      next: () => {
        this.enregistrementEnCours.set(false);
        this.notification.showSuccess('Droits mis à jour', 'Les accès financiers de ' + u.identifiants + ' ont été enregistrés.');
        this.charger();
      },
      error: (err: HttpErrorResponse) => {
        this.enregistrementEnCours.set(false);
        this.notification.showError('Droits non enregistrés', this.messageErreur(err));
      },
    });
  }

  annuler(): void {
    const u = this.utilisateurSelectionne();
    if (u) this.brouillon.set(new Set(u.financePermissions));
  }

  private messageErreur(err: HttpErrorResponse): string {
    return (err.error as any)?.message ?? 'Action impossible pour le moment.';
  }

  recharger(): void {
    this.charger();
  }

  private charger(): void {
    this.chargement.set(true);
    this.erreurChargement.set(false);
    this.listeService.charger().subscribe({
      next: (liste) => {
        this.utilisateurs.set(liste);
        this.chargement.set(false);

        if (!this.selectionId() && liste.length > 0) {
          this.selectionId.set(liste[0].idUtilisateur);
        }
        const selectionne = liste.find((u) => u.idUtilisateur === this.selectionId());
        if (selectionne) {
          this.brouillon.set(new Set(selectionne.financePermissions));
        }
      },
      error: () => {
        this.chargement.set(false);
        this.erreurChargement.set(true);
      },
    });
  }
}
