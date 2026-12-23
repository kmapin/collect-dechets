import { FinancePermission, Role } from '../../../../financial-dashboard/models';
import { AdministrationPermission } from '../../../../agency-dashboard/features/administration/models/administration-permission';

export const FINANCIAL_ROLE_BACKEND_VERS_FRONTEND: Record<string, Role> = {
  comptable: Role.COMPTABLE,
  manager_terrain: Role.MANAGER_TERRAIN,
  administrateur: Role.ADMINISTRATEUR,
};

export const FINANCIAL_ROLE_FRONTEND_VERS_BACKEND: Record<Role, 'comptable' | 'manager_terrain' | 'administrateur'> = {
  [Role.COMPTABLE]: 'comptable',
  [Role.MANAGER_TERRAIN]: 'manager_terrain',
  [Role.ADMINISTRATEUR]: 'administrateur',
};

/**
 * Ligne de personnel pour les écrans plateforme entière (Droits financiers & Permissions
 * Administration, dashboard super_admin) — toujours un manager, de n'importe quelle agence.
 * Un seul type partagé par les deux écrans, même si chacun n'utilise que les champs de son
 * propre domaine, pour éviter deux interfaces presque identiques.
 */
export interface ManagerRoleAccess {
  idUtilisateur: string;
  identifiants: string;
  agencyId: string;
  agenceNom: string;
  financialRole: Role | null;
  droitsFinance: boolean;
  financePermissions: FinancePermission[];
  administrationPermissions: AdministrationPermission[];
}

/** Agences représentées dans la liste, triées par nom (filtre « Agence »). */
export function agencesDesManagers(liste: ManagerRoleAccess[]): { id: string; nom: string }[] {
  const parId = new Map<string, string>();
  liste.forEach((u) => { if (u.agencyId && !parId.has(u.agencyId)) parId.set(u.agencyId, u.agenceNom); });
  return [...parId].map(([id, nom]) => ({ id, nom })).sort((a, b) => a.nom.localeCompare(b.nom));
}

const sansAccents = (texte: string) => texte.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** Recherche (nom ou agence, sans tenir compte des accents) et filtre par agence. */
export function filtrerManagers(liste: ManagerRoleAccess[], recherche: string, agencyId: string): ManagerRoleAccess[] {
  const terme = sansAccents(recherche.trim());
  return liste.filter((u) =>
    (!agencyId || u.agencyId === agencyId) &&
    (!terme || sansAccents(u.identifiants).includes(terme) || sansAccents(u.agenceNom).includes(terme)),
  );
}
