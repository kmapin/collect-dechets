import { Component, computed, effect, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { forkJoin, of } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { NotificationService } from '../../../../../../services/notification.service';
import { ConfirmDialogService } from '../../../../../../services/confirm-dialog.service';
import { AuthService } from '../../../../../../services/auth.service';
import { AdministrationUsersService } from '../services/administration-users.service';
import { SESSION_SERVICE } from '../../../../financial-dashboard/data-access/tokens/session.token';
import { ResetFiltersButtonComponent } from '../../../../financial-dashboard/shared/filters/reset-filters-button/reset-filters-button.component';
import {
  FinancePermission,
  GROUPES_DROITS_FINANCIERS,
  PERMISSIONS_GOUVERNANCE as FINANCE_PERMISSIONS_GOUVERNANCE,
  PERMISSIONS_ONGLETS,
  PRESETS_ROLE,
  Role,
  Utilisateur,
} from '../../../../financial-dashboard/models';
import { hasNonDefaultFilters, loadFilters, saveFilters } from '../../../../../../shared/filter-persistence.util';

const FILTERS_KEY = 'agencyAdministration.rolesAccess';
const FILTERS_DEFAULTS = { recherche: '', filtreRole: '' };

/**
 * Écran "Droits financiers" d'Administration — déplacé tel quel depuis financial-dashboard/
 * features/roles-admin/roles-admin.component.ts (mêmes méthodes/comportement, même service
 * SESSION_SERVICE — fourni en racine, voir main.ts — pour ne pas dupliquer le moteur de
 * permissions finance). Le volet Administration (jadis affiché en bas de cet écran) a sa
 * propre page dédiée depuis l'ajout de l'onglet "Permissions Administration" (voir
 * administration-permissions/) — l'afficher aussi ici aurait été redondant. Cet écran
 * continue toutefois d'interroger AdministrationUsersService.getUtilisateurs() pour une
 * seule raison : en dériver roleOperationnel (manager/collector), utile à l'avatar, au
 * badge de rôle et au filtre de la liste Personnel — jamais pour éditer des permissions
 * d'administration, qui n'existent plus sur cet écran.
 */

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

const LABEL_ROLE_OPERATIONNEL: Record<string, string> = {
  manager: 'Manager',
  collector: 'Collecteur',
  super_admin: 'Super admin',
};

interface UtilisateurCombine {
  idUtilisateur: string;
  identifiants: string;
  /** Rôle opérationnel (manager/collector/...), depuis le domaine Administration —
   * vide si cette personne n'apparaît que côté Finance (ne devrait pas arriver en
   * pratique, les deux domaines listant le même personnel d'agence). Utilisé seulement
   * pour l'avatar/le badge/le filtre de la liste — plus aucune permission Administration
   * n'est éditée sur cet écran (voir administration-permissions/). */
  roleOperationnel: string;
  finance: Utilisateur | null;
}

@Component({
  selector: 'app-administration-roles-access',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, ResetFiltersButtonComponent],
  templateUrl: './roles-access.html',
  styleUrl: './roles-access.scss',
})
export class RolesAccess {
  private readonly session = inject(SESSION_SERVICE);
  private readonly administrationUsersService = inject(AdministrationUsersService);
  private readonly notification = inject(NotificationService);
  private readonly authService = inject(AuthService);
  private readonly confirmDialog = inject(ConfirmDialogService);

  readonly labelRoleFinance = LABEL_ROLE_FINANCE;
  readonly descriptionRoleFinance = DESCRIPTION_ROLE_FINANCE;
  readonly labelRoleOperationnel = LABEL_ROLE_OPERATIONNEL;
  readonly rolesFinance = Object.values(Role);
  readonly permissionsOnglets = PERMISSIONS_ONGLETS;
  readonly groupesDroitsFinanciers = GROUPES_DROITS_FINANCIERS;

  readonly utilisateurs = signal<UtilisateurCombine[]>([]);
  readonly chargement = signal(true);
  private readonly persistedFiltres = loadFilters(FILTERS_KEY, FILTERS_DEFAULTS);
  readonly recherche = signal(this.persistedFiltres.recherche);
  readonly filtreRole = signal(this.persistedFiltres.filtreRole);
  readonly filtresNonDefaut = computed(() => hasNonDefaultFilters(
    { recherche: this.recherche(), filtreRole: this.filtreRole() }, FILTERS_DEFAULTS,
  ));
  private readonly selectionId = signal<string | null>(null);

  // Dépend des droits de L'APPELANT (pas de la personne sélectionnée) — un appel 403 sur
  // un domaine masque toute sa section plutôt que de faire échouer toute la page.
  readonly accesFinanceDisponible = signal(false);
  readonly accesAdministrationDisponible = signal(false);

  private readonly brouillonFinance = signal<Set<FinancePermission>>(new Set());
  readonly enregistrementFinanceEnCours = signal(false);

  /** Passe à vrai un instant quand un clic sur un autre utilisateur est bloqué par des
   * modifications non enregistrées : fait vibrer le bandeau d'avertissement. */
  readonly selectionBloquee = signal(false);

  /** Toutes les clés réglables à la main (onglets + droits détaillés). */
  private readonly toutesClesFinance: FinancePermission[] = [
    ...PERMISSIONS_ONGLETS.map((o) => o.cle),
    ...GROUPES_DROITS_FINANCIERS.flatMap((g) => g.droits.map((d) => d.cle)),
  ];
  readonly totalDroitsFinance = this.toutesClesFinance.length;

  constructor() {
    effect(() => saveFilters(FILTERS_KEY, { recherche: this.recherche(), filtreRole: this.filtreRole() }));
    this.charger();
  }

  resetFiltres(): void {
    this.recherche.set(FILTERS_DEFAULTS.recherche);
    this.filtreRole.set(FILTERS_DEFAULTS.filtreRole);
  }

  readonly utilisateursFiltres = computed(() => {
    const terme = this.recherche().trim().toLowerCase();
    const role = this.filtreRole();
    return this.utilisateurs().filter((u) => {
      const correspondTerme = !terme || u.identifiants.toLowerCase().includes(terme);
      const correspondRole = !role || u.roleOperationnel === role;
      return correspondTerme && correspondRole;
    });
  });

  readonly utilisateurSelectionne = computed(
    () => this.utilisateurs().find((u) => u.idUtilisateur === this.selectionId()) ?? null,
  );

  readonly droitsFinanceActifs = computed(() => this.utilisateurSelectionne()?.finance?.droitsFinance ?? false);

  readonly modifieFinance = computed(() => {
    const u = this.utilisateurSelectionne()?.finance;
    if (!u) return false;
    const projet = this.brouillonFinance();
    if (u.permissions.length !== projet.size) return true;
    return u.permissions.some((cle) => !projet.has(cle));
  });

  /** Nombre de droits ajoutés ou retirés par rapport à l'enregistrement. */
  readonly nbModificationsFinance = computed(() => {
    const u = this.utilisateurSelectionne()?.finance;
    if (!u) return 0;
    const actuel = new Set(u.permissions);
    const projet = this.brouillonFinance();
    let n = 0;
    projet.forEach((cle) => { if (!actuel.has(cle)) n++; });
    actuel.forEach((cle) => { if (!projet.has(cle)) n++; });
    return n;
  });

  /** Membres ayant l'accès au module financier activé. */
  readonly nbAvecAccesFinance = computed(() => this.utilisateurs().filter((u) => u.finance?.droitsFinance).length);

  selectionner(u: UtilisateurCombine): void {
    if (u.idUtilisateur === this.selectionId()) return;
    if (this.modifieFinance()) {
      this.selectionBloquee.set(true);
      setTimeout(() => this.selectionBloquee.set(false), 450);
      return;
    }
    this.selectionId.set(u.idUtilisateur);
    this.brouillonFinance.set(new Set(u.finance?.permissions ?? []));
  }

  /** Droits accordés (enregistrés) parmi les clés réglables. */
  nbDroitsFinance(u: UtilisateurCombine): number {
    const f = u.finance;
    if (!f) return 0;
    return this.toutesClesFinance.filter((cle) => f.permissions.includes(cle) || (f.role === Role.ADMINISTRATEUR && FINANCE_PERMISSIONS_GOUVERNANCE.includes(cle))).length;
  }

  nbCochesFinance(cles: FinancePermission[]): number {
    return cles.filter((c) => this.estCocheFinance(c)).length;
  }

  clesGroupe(groupe: { droits: { cle: FinancePermission }[] }): FinancePermission[] {
    return groupe.droits.map((d) => d.cle);
  }

  readonly clesOnglets: FinancePermission[] = PERMISSIONS_ONGLETS.map((o) => o.cle);

  /** Coche toutes les clés modifiables si elles ne le sont pas déjà toutes, sinon les décoche. */
  basculerEnsembleFinance(cles: FinancePermission[]): void {
    if (!this.droitsFinanceActifs()) return;
    const modifiables = cles.filter((c) => !this.estImpliciteFinance(c));
    const tout = modifiables.every((c) => this.brouillonFinance().has(c));
    const projet = new Set(this.brouillonFinance());
    modifiables.forEach((c) => (tout ? projet.delete(c) : projet.add(c)));
    this.brouillonFinance.set(projet);
  }

  /** Changement de rôle depuis l'écran : appliqué immédiatement, donc confirmé d'abord. */
  async demanderChangementRole(u: UtilisateurCombine, role: Role | null): Promise<void> {
    if (!u.finance || u.finance.role === role) return;
    const ok = await this.confirmDialog.confirm({
      title: role ? 'Attribuer le rôle ' + this.labelRoleFinance[role] + ' ?' : 'Retirer le rôle financier ?',
      message: role
        ? 'Le changement est appliqué immédiatement. Les droits détaillés de ' + u.identifiants + ' seront remplacés par ceux du rôle.'
        : 'Le changement est appliqué immédiatement. ' + u.identifiants + ' perdra les droits liés à son rôle financier.',
      variant: role ? ('primary' as const) : ('danger' as const),
      confirmLabel: role ? 'Attribuer' : 'Retirer',
    });
    if (ok) this.changerRoleFinance(u, role);
  }

  /** Coupure de l'accès au module confirmée ; l'activation se fait directement. */
  async demanderBasculeDroitsFinance(u: UtilisateurCombine): Promise<void> {
    if (!u.finance) return;
    if (u.finance.droitsFinance) {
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

  // ── Section Finance (reprise de financial-dashboard/features/roles-admin/) ────────

  // role=null retire le rôle financier (et donc tous les droits qui en dépendent) — même
  // capacité que l'écran "Droits financiers" du dashboard super_admin (voir
  // admin-finance-access.ts::changerRole), qui manquait ici : seuls Comptable/Manager
  // terrain/Administrateur étaient sélectionnables, jamais "Aucun".
  changerRoleFinance(u: UtilisateurCombine, role: Role | null): void {
    this.session.setFinancialRole(u.idUtilisateur, role).subscribe({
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

  basculerDroitsFinance(u: UtilisateurCombine): void {
    this.session.toggleDroitsFinance(u.idUtilisateur).subscribe({
      next: (maj) => {
        this.notification.showSuccess(
          'Droits financiers mis à jour',
          maj.droitsFinance ? 'Accès au module financier activé.' : 'Accès au module financier désactivé.',
        );
        this.charger();
      },
      error: (err: HttpErrorResponse) => this.notification.showError('Droits non mis à jour', this.messageErreur(err)),
    });
  }

  estImpliciteFinance(cle: FinancePermission): boolean {
    const u = this.utilisateurSelectionne()?.finance;
    return !!u && u.role === Role.ADMINISTRATEUR && FINANCE_PERMISSIONS_GOUVERNANCE.includes(cle);
  }

  estCocheFinance(cle: FinancePermission): boolean {
    return this.estImpliciteFinance(cle) || this.brouillonFinance().has(cle);
  }

  basculerPermissionFinance(cle: FinancePermission): void {
    if (this.estImpliciteFinance(cle) || !this.droitsFinanceActifs()) return;
    const projet = new Set(this.brouillonFinance());
    if (projet.has(cle)) projet.delete(cle);
    else projet.add(cle);
    this.brouillonFinance.set(projet);
  }

  appliquerPreregleRoleFinance(): void {
    const u = this.utilisateurSelectionne()?.finance;
    if (!u || !this.droitsFinanceActifs() || !u.role) return;
    this.brouillonFinance.set(new Set(PRESETS_ROLE[u.role]));
  }

  enregistrerFinance(): void {
    const u = this.utilisateurSelectionne();
    if (!u) return;
    this.enregistrementFinanceEnCours.set(true);
    this.session.setPermissions(u.idUtilisateur, [...this.brouillonFinance()]).subscribe({
      next: () => {
        this.enregistrementFinanceEnCours.set(false);
        this.notification.showSuccess('Droits mis à jour', 'Les accès financiers de cet utilisateur ont été enregistrés.');
        this.charger();
      },
      error: (err: HttpErrorResponse) => {
        this.enregistrementFinanceEnCours.set(false);
        this.notification.showError('Droits non enregistrés', this.messageErreur(err));
      },
    });
  }

  annulerFinance(): void {
    const u = this.utilisateurSelectionne()?.finance;
    if (u) this.brouillonFinance.set(new Set(u.permissions));
  }

  // ── Chargement combiné ──────────────────────────────────────────────────────────

  private messageErreur(err: HttpErrorResponse): string {
    return err.error?.message ?? 'Action impossible pour le moment.';
  }

  private charger(): void {
    this.chargement.set(true);
    forkJoin({
      finance: this.session.getUtilisateurs().pipe(catchError(() => of(null))),
      administration: this.administrationUsersService.getUtilisateurs().pipe(catchError(() => of(null))),
    }).subscribe(({ finance, administration }) => {
      this.accesFinanceDisponible.set(finance !== null);
      this.accesAdministrationDisponible.set(administration !== null);
      // Le filtre par rôle n'a de sens que si roleOperationnel est renseigné (domaine
      // Administration) — sans lui, tout vaut '' et un filtre déjà sélectionné
      // laisserait la liste coincée à vide (voir le select masqué dans le template).
      if (administration === null) this.filtreRole.set('');

      const map = new Map<string, UtilisateurCombine>();
      (administration ?? []).forEach((u) => {
        map.set(u.idUtilisateur, {
          idUtilisateur: u.idUtilisateur,
          identifiants: u.identifiants,
          roleOperationnel: u.role,
          finance: null,
        });
      });
      (finance ?? []).forEach((u) => {
        const existant = map.get(u.idUtilisateur);
        if (existant) {
          existant.finance = u;
        } else {
          map.set(u.idUtilisateur, {
            idUtilisateur: u.idUtilisateur,
            identifiants: u.identifiants,
            roleOperationnel: '',
            finance: u,
          });
        }
      });

      const liste = [...map.values()].sort((a, b) => a.identifiants.localeCompare(b.identifiants));
      this.utilisateurs.set(liste);
      this.chargement.set(false);

      if (!this.selectionId() && liste.length > 0) {
        this.selectionId.set(liste[0].idUtilisateur);
      }
      const selectionne = liste.find((u) => u.idUtilisateur === this.selectionId());
      if (selectionne) {
        this.brouillonFinance.set(new Set(selectionne.finance?.permissions ?? []));
      }
    });
  }
}
