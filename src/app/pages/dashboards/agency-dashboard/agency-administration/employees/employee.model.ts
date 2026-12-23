// Modèle dédié au CRUD Administration (GET/POST/PUT/DELETE /api/agency/employees) —
// délibérément PAS une réutilisation de models/agency.model.ts::Employee(s)/EmployeeRole :
// EmployeeRole y inclut 'admin' (absent de ALLOWED_EMPLOYEE_ROLES backend), et Employees
// mélange des champs financiers (financialRole/droitsFinance) hors sujet ici. Forme
// alignée exactement sur services/employeesAdministration.js (backend).

export type EmployeeRole = 'manager' | 'collector';

export const EMPLOYEE_ROLES: EmployeeRole[] = ['manager', 'collector'];

export interface EmployeeAddress {
  street?: string;
  countryId?: string;
  cityId?: string;
  arrondissement?: string;
  arrondissementId?: string;
  sector?: string;
  sectorId?: string;
  doorNumber?: string;
  doorColor?: string;
  neighborhood?: string;
  neighborhoodId?: string;
  city?: string;
  postalCode?: string;
  latitude?: number;
  longitude?: number;
}

export type EmployeeStatus = 'active' | 'inactive' | 'pending_activation';

export interface Employee {
  _id: string;
  firstName: string;
  lastName: string;
  email?: string;
  phone: string;
  role: EmployeeRole;
  address?: EmployeeAddress;
  zones?: string[];
  status: EmployeeStatus;
  agencyId: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface EmployeeCreatePayload {
  firstName: string;
  lastName: string;
  email?: string;
  phone: string;
  password: string;
  role: EmployeeRole;
  address: EmployeeAddress;
}

export type EmployeeUpdatePayload = Partial<Omit<EmployeeCreatePayload, 'password'>>;

export type EmployeesSort = 'recent' | 'oldest' | 'name';

/** GET /api/agency/employees/stats — effectifs de l'agence (supprimés exclus). */
export interface EmployeesStats {
  total: number;
  byRole: Record<EmployeeRole, number>;
  byStatus: Record<EmployeeStatus, number>;
}

export interface EmployeesListResult {
  data: Employee[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

/** Statuts d'une mission (planning publié ; les brouillons ne sont pas des missions). */
export type MissionStatus = 'planifie' | 'en_cours' | 'termine' | 'annule';

/** Mission (planning) à laquelle un employé a participé — GET /planning/collector/:id/missions. */
export interface EmployeeMission {
  planningId: string;
  reference: string;
  libelle: string | null;
  type: string;
  date: string;
  startTime: string | null;
  endTime: string | null;
  status: MissionStatus;
  teams: Array<{ _id: string; name: string; code: string | null; color: string | null }>;
  /** Équipe(s) du planning dont l'employé fait ou a fait partie. */
  myTeams: string[];
  collectes: { total: number; collected: number; byMe: number };
}

export interface EmployeeMissionsResult {
  missions: EmployeeMission[];
  /** Porte sur la période, sans les filtres statut / équipe / recherche. */
  summary: {
    total: number;
    byStatus: Record<MissionStatus, number>;
    /** Collectes de toutes les missions de la période (absent des anciennes réponses). */
    collectes?: { total: number; collected: number; byMe: number };
    /** Équipes rencontrées sur la période (filtre « Équipe »). */
    teams?: Array<{ _id: string; name: string; color: string | null }>;
  };
  pagination: { page: number; limit: number; total: number; pages: number };
}

export type MissionsSort = 'recent' | 'oldest';

export interface EmployeeMissionsFilters {
  from?: string;
  to?: string;
  status?: MissionStatus | '';
  search?: string;
  teamId?: string;
  sort?: MissionsSort;
  page?: number;
  limit?: number;
}
