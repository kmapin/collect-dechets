import { Component, computed, effect, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { AgencyService } from '../../../../../../services/agency.service';
import { AuthService } from '../../../../../../services/auth.service';
import { NotificationService } from '../../../../../../services/notification.service';
import {
  ADMINISTRATION_PERMISSIONS,
  AdministrationPermission,
  DEFAULT_OWNER_PERMISSIONS,
  GroupeDroitsAdministration,
  GROUPES_DROITS_ADMINISTRATION,
  PERMISSIONS_GOUVERNANCE,
  aLaPermissionAdministration,
} from '../../../../agency-dashboard/features/administration/models/administration-permission';
import { ManagerRoleAccess, agencesDesManagers, filtrerManagers } from '../shared/manager-role-access.model';
import { ManagerRoleAccessListService } from '../shared/manager-role-access-list.service';
import { ResetFiltersButtonComponent } from '../../../../financial-dashboard/shared/filters/reset-filters-button/reset-filters-button.component';
import { hasNonDefaultFilters, loadFilters, saveFilters } from '../../../../../../shared/filter-persistence.util';

const FILTERS_KEY = 'adminDashboard.administrationPermissions';
const FILTERS_DEFAULTS = { recherche: '', filtreAgence: '' };

/**
 * Onglet "Permissions Administration" du dashboard super_admin — pendant plateforme
 * entière de agency-dashboard/features/administration/administration-permissions/, mais
 * personnel = managers de toutes agences (même liste source que l'onglet Droits
 * financiers, voir ManagerRoleAccessListService — pas de duplication de chargement).
 */
@Component({
  selector: 'app-admin-administration-permissions',
  standalone: true,
  imports: [CommonModule, FormsModule, ResetFiltersButtonComponent],
  templateUrl: './admin-administration-permissions.html',
  styleUrl: '../admin-roles-access-shared.scss',
})
export class AdminAdministrationPermissions {
  private readonly listeService = inject(ManagerRoleAccessListService);
  private readonly agencyService = inject(AgencyService);
  private readonly notification = inject(NotificationService);
  private readonly authService = inject(AuthService);

  readonly groupesDroitsAdministration = GROUPES_DROITS_ADMINISTRATION;
  readonly totalDroits = ADMINISTRATION_PERMISSIONS.length;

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

  private readonly brouillon = signal<Set<AdministrationPermission>>(new Set());
  readonly enregistrementEnCours = signal(false);

  /** Passe à vrai un instant quand un clic sur un autre manager est bloqué par des
   * modifications non enregistrées : fait vibrer le bandeau d'avertissement. */
  readonly selectionBloquee = signal(false);

  // Calculé une fois à la construction (snapshot du token courant) — après l'affectation
  // des propriétés de paramètres du constructeur, jamais en initialiseur de champ (piège
  // déjà rencontré/corrigé dans employees-list.ts et roles-access.ts). Toujours true ici
  // (super_admin), conservé pour cohérence avec l'écran agence et défense en profondeur.
  readonly peutGerer: boolean;

  constructor() {
    const currentUser = this.authService.getCurrentUser();
    this.peutGerer = aLaPermissionAdministration(currentUser as any, 'roles.manage');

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

  readonly modifie = computed(() => {
    const u = this.utilisateurSelectionne();
    if (!u) return false;
    const projet = this.brouillon();
    if (u.administrationPermissions.length !== projet.size) return true;
    return u.administrationPermissions.some((cle) => !projet.has(cle));
  });

  /** Nombre de droits ajoutés ou retirés par rapport à l'enregistrement. */
  readonly nbModifications = computed(() => {
    const u = this.utilisateurSelectionne();
    if (!u) return 0;
    const actuel = new Set(u.administrationPermissions);
    const projet = this.brouillon();
    let n = 0;
    projet.forEach((cle) => { if (!actuel.has(cle)) n++; });
    actuel.forEach((cle) => { if (!projet.has(cle)) n++; });
    return n;
  });

  /** Managers disposant d'au moins un droit de gouvernance (roles.view / roles.manage). */
  readonly nbAvecGouvernance = computed(
    () => this.utilisateurs().filter((u) => u.administrationPermissions.some((p) => PERMISSIONS_GOUVERNANCE.includes(p))).length,
  );

  selectionner(u: ManagerRoleAccess): void {
    if (u.idUtilisateur === this.selectionId()) return;
    if (this.modifie()) {
      this.selectionBloquee.set(true);
      setTimeout(() => this.selectionBloquee.set(false), 450);
      return;
    }
    this.selectionId.set(u.idUtilisateur);
    this.brouillon.set(new Set(u.administrationPermissions));
  }

  initiales(identifiants: string): string {
    return identifiants
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((mot) => mot.charAt(0).toUpperCase())
      .join('');
  }

  /** Droits enregistrés d'un manager, parmi les clés connues. */
  nbDroits(u: ManagerRoleAccess): number {
    return u.administrationPermissions.filter((p) => ADMINISTRATION_PERMISSIONS.includes(p)).length;
  }

  nbCochesGroupe(groupe: GroupeDroitsAdministration): number {
    return groupe.droits.filter((d) => this.estCoche(d.cle)).length;
  }

  /** Coche tout le groupe s'il n'est pas complet, sinon le décoche. */
  basculerGroupe(groupe: GroupeDroitsAdministration): void {
    if (!this.peutModifier()) return;
    const tout = this.nbCochesGroupe(groupe) === groupe.droits.length;
    const projet = new Set(this.brouillon());
    groupe.droits.forEach((d) => (tout ? projet.delete(d.cle) : projet.add(d.cle)));
    this.brouillon.set(projet);
  }

  /** Raison de la lecture seule, pour le bandeau d'information. */
  raisonLectureSeule(): string {
    const u = this.utilisateurSelectionne();
    if (!u) return '';
    if (u.idUtilisateur === this.authService.getCurrentUser()?._id) {
      return 'Vous ne pouvez pas modifier vos propres droits. Demandez à un autre administrateur.';
    }
    return "Lecture seule : le droit « Administrer les droits d'accès des employés » est nécessaire pour modifier.";
  }

  estGouvernance(cle: AdministrationPermission): boolean {
    return PERMISSIONS_GOUVERNANCE.includes(cle);
  }

  estCoche(cle: AdministrationPermission): boolean {
    return this.brouillon().has(cle);
  }

  // Préréglages rapides — même paire que le select du tableau Utilisateurs
  // (admin-dashboard.ts::assignAdministrationPermissions, options "employees"/
  // "employees_roles") : juste un raccourci pour peupler le brouillon, toujours soumis à
  // Enregistrer/Annuler comme n'importe quelle case cochée à la main.
  appliquerPreregleEmployes(): void {
    if (!this.peutModifier()) return;
    this.brouillon.set(new Set(DEFAULT_OWNER_PERMISSIONS));
  }

  appliquerPreregleEmployesEtRoles(): void {
    if (!this.peutModifier()) return;
    this.brouillon.set(new Set(ADMINISTRATION_PERMISSIONS));
  }

  /** Le brouillon correspond-il exactement à ce préréglage ? (bouton mis en avant) */
  estPreregle(cles: readonly AdministrationPermission[]): boolean {
    const projet = this.brouillon();
    return projet.size === cles.length && cles.every((c) => projet.has(c));
  }

  readonly preregleEmployes = DEFAULT_OWNER_PERMISSIONS;
  readonly preregleEmployesEtRoles = ADMINISTRATION_PERMISSIONS;

  /** Désactivé (pas juste masqué) sur l'appelant lui-même — le backend refuserait de
   * toute façon (controllers/administrationUsers.js). Pas de blocage "cible super_admin"
   * ici : la liste ne contient que des managers. */
  peutModifier(): boolean {
    const u = this.utilisateurSelectionne();
    if (!u) return false;
    const estSoiMeme = u.idUtilisateur === this.authService.getCurrentUser()?._id;
    return this.peutGerer && !estSoiMeme;
  }

  basculerPermission(cle: AdministrationPermission): void {
    if (!this.peutModifier()) return;
    const projet = new Set(this.brouillon());
    if (projet.has(cle)) projet.delete(cle);
    else projet.add(cle);
    this.brouillon.set(projet);
  }

  enregistrer(): void {
    const u = this.utilisateurSelectionne();
    if (!u) return;
    this.enregistrementEnCours.set(true);
    this.agencyService.setEmployeeAdministrationPermissions$(u.idUtilisateur, [...this.brouillon()], u.agencyId).subscribe({
      next: () => {
        this.enregistrementEnCours.set(false);
        this.notification.showSuccess('Permissions mises à jour', 'Les accès Administration de ' + u.identifiants + ' ont été enregistrés.');
        this.charger();
      },
      error: (err: HttpErrorResponse) => {
        this.enregistrementEnCours.set(false);
        this.notification.showError('Permissions non enregistrées', (err.error as any)?.message ?? 'Action impossible pour le moment.');
      },
    });
  }

  annuler(): void {
    const u = this.utilisateurSelectionne();
    if (u) this.brouillon.set(new Set(u.administrationPermissions));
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
          this.brouillon.set(new Set(selectionne.administrationPermissions));
        }
      },
      error: () => {
        this.chargement.set(false);
        this.erreurChargement.set(true);
      },
    });
  }
}
