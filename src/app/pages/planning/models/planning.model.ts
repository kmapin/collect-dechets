//  Enums 
export type PlanningType = 'individuel' | 'groupe' | 'zone' | 'secteur';
export type PlanningStatus = 'brouillon' | 'planifie' | 'en_cours' | 'termine' | 'annule';

export type PlanningFrequency = 'unique' | 'quotidien' | 'hebdomadaire' | 'bimensuel' | 'mensuel' | 'personnalise';

/** T26 — paramètres de récurrence (jours : 0 = dimanche … 6 = samedi). */
export interface PlanningRecurrence {
  recurrenceInterval?: number | null;
  recurrenceDays?: number[];
  recurrenceEndDate?: string | null;
}

/** Fréquences pour lesquelles on peut choisir des jours de semaine. */
export const FREQUENCIES_WITH_WEEKDAYS: PlanningFrequency[] = ['quotidien', 'hebdomadaire', 'bimensuel'];

/** Jours proposés, du lundi au dimanche. */
export const WEEKDAY_OPTIONS: { value: number; short: string; label: string }[] = [
  { value: 1, short: 'Lun', label: 'Lundi' },
  { value: 2, short: 'Mar', label: 'Mardi' },
  { value: 3, short: 'Mer', label: 'Mercredi' },
  { value: 4, short: 'Jeu', label: 'Jeudi' },
  { value: 5, short: 'Ven', label: 'Vendredi' },
  { value: 6, short: 'Sam', label: 'Samedi' },
  { value: 0, short: 'Dim', label: 'Dimanche' },
];

/** Libellé lisible d'une récurrence (« Hebdomadaire : lun., jeu. — jusqu'au 31/01/2027 »). */
export function describeRecurrence(
  frequency: PlanningFrequency | string | undefined,
  rec: PlanningRecurrence = {},
  frequencyLabel: (f: string) => string = f => f,
): string {
  if (!frequency || frequency === 'unique') return frequencyLabel('unique');
  let text = frequency === 'personnalise'
    ? `Tous les ${rec.recurrenceInterval ?? '?'} jour(s)`
    : frequencyLabel(frequency);
  const days = (rec.recurrenceDays ?? []);
  if (days.length && FREQUENCIES_WITH_WEEKDAYS.includes(frequency as PlanningFrequency)) {
    const names = WEEKDAY_OPTIONS.filter(d => days.includes(d.value)).map(d => d.short.toLowerCase() + '.');
    text += ` : ${names.join(', ')}`;
  }
  if (rec.recurrenceEndDate) {
    const [y, m, d] = String(rec.recurrenceEndDate).split('T')[0].split('-');
    if (y && m && d) text += ` — jusqu'au ${d}/${m}/${y}`;
  }
  return text;
}

/** T25 — répartition des collectes d'un planning entre ses équipes. */
export interface PlanningTeamShare {
  teamId: string | null;
  name: string;
  total: number;
  byStatus: Record<string, number>;
}
export type WasteType = 'menagers' | 'recyclables' | 'verts' | 'encombrants' | 'speciaux';


export interface EquipeRef {
  _id: string;
  name: string;
  status?: string;
}


export interface TerritoryRef {
  _id: string;
  name: string;
}


export interface PopulatedClientRef {
  _id: string;
  firstName?: string;
  lastName?: string;
  phone?: string;
  address?: {
    neighborhood?: string;
    sector?: string;
    arrondissement?: string;
    city?: string;
  };
}


export interface PlanningV2Api extends PlanningRecurrence {
  _id: string;
  reference: string;
  type: PlanningType;
  libelle: string;
  planningStatus: PlanningStatus;
  frequency: PlanningFrequency;
  date: string;
  startTime: string;
  endTime?: string;
  clientsCount?: number;
  estimatedDuration?: number;
  teamId?: string | null;
  equipeIds?: (string | EquipeRef)[];
  typeDechets: WasteType[];
  notes?: string;
  agencyId?: string;
  managerId?: string;
  clientId?: string | PopulatedClientRef | null;
  groupeId?: string | { _id: string; name?: string; clients?: (string | PopulatedClientRef)[] } | null;
  villeId?: string | TerritoryRef;
  arrondissementId?: string | TerritoryRef;
  secteurId?: string | TerritoryRef;
  quartierId?: string | TerritoryRef;
  publishedAt?: string | null;
  startedAt?: string | null;
  completedAt?: string | null;
  cancelledAt?: string | null;
  createdAt: string;
  updatedAt: string;
}


export interface PlanningV2CreateBody extends PlanningRecurrence {
  type: PlanningType;
  libelle: string;
  frequency?: PlanningFrequency;
  date: string;
  startTime: string;
  endTime?: string;
  typeDechets: WasteType[];
  teamId?: string | null;
  equipeIds?: string[];
  agencyId: string;
  managerId?: string;
  clientId?: string;
  groupeId?: string;
  villeId?: string;
  arrondissementId?: string;
  secteurId?: string;
  quartierId?: string;
  notes?: string;
}


export interface PlanningStatsApi {
  totalPlannings: number;
  todayPlannings: number;
  inProgress: number;
  completedToday: number;
  executionRate: number;
  // T75 — plannings actifs (planifiés ou en cours) et zones sans planning actif.
  activePlannings?: number;
  /** Un type sans planning actif peut être absent : d'où Partial. */
  activeByType?: Partial<Record<string, number>>;
  activeByWasteType?: Record<string, number>;
  /** null pour la vue plateforme (sans agence). */
  zonesCount?: number | null;
  uncoveredZones?: { quartierId: string; quartierNom: string }[] | null;
}

export interface CollectionEvolutionDay {
  dayKey: string;
  label: string;
  totalPlannings: number;
  completedPlannings: number;
}


export interface ZoneCoverageApi {
  quartierId: string;
  quartierNom: string;
  lat: number;
  lng: number;
  planningsCount: number;
  equipesAssigned: number;
  completionRate: number;
  status: string;
}


export interface ConflictResult {
  equipeId?: string;
  equipeName?: string;
  /** T29 — schedule : créneaux qui se chevauchent (bloquant) ; schedule_day : même jour, autre créneau. */
  conflictType: 'schedule' | 'schedule_day' | 'schedule_week' | 'zone' | 'client' | 'group' | string;
  conflictingPlanningRef: string;
  message: string;
  blocking: boolean;
}

export interface SuggestionResult {
  equipeId: string;
  equipeName: string;
  workload: number;
  status: string;
}

export interface ConflictCheckResponse {
  conflicts: ConflictResult[];
  suggestions: SuggestionResult[];
  hasBlockingConflict?: boolean;
}


export interface TeamApiMember {
  _id?: string;
  name: string;
  phone: string;
  role: 'manager' | 'collector';
  availability?: 'disponible' | 'occupe' | 'absent';
  active?: boolean;
  vehicleId?: string | null;
}

export interface TeamApi {
  // Champs communs V1 & V2
  _id: string;
  name: string;
  agencyId?: string;
  status: 'active' | 'inactive' | 'on_mission' | 'maintenance';
  description?: string | null;
  createdAt: string;
  updatedAt: string;
  // Champs V2
  code?: string;
  color?: string;
  supervisor?: string;
  phone?: string;
  vehicleId?: string | { _id: string; plate: string; model: string; status: string } | null;
  zones?: string[];
  members?: TeamApiMember[];
  workload?: number;
  completedMissions?: number;
  totalMissions?: number;
  successRate?: number;
  currentZone?: string | null;
  // Champs V1 (legacy, optionnels en V2)
  leaderId?: string;
  collectors?: string[];
  maxClientsPerDay?: number;
}

//  Territory
export interface TerritoryItem {
  _id: string;
  name: string;
  countryId?: string;
  cityId?: string;
  arrondissementId?: string;
  sectorId?: string;
  latitude?: number;
  longitude?: number;
  
  code?: string;
}


export interface ApiListResponse<T> {
  success: boolean;
  data: T[];
  meta?: {
    total: number;
    page: number;
    pageSize: number;
    totalPages: number;
  };
}


export interface Planning extends PlanningRecurrence {
  id: string;
  reference: string;
  type: PlanningType;
  libelle: string;
  status: PlanningStatus;
  // Territory names (for display)
  zone?: string;
  ville?: string;
  arrondissement?: string;
  secteur?: string;
  quartier?: string;
  // Territory IDs (for API)
  villeId?: string;
  arrondissementId?: string;
  secteurId?: string;
  quartierId?: string;
  // Client / group
  clientId?: string;
  clientName?: string;
  groupeId?: string;
  groupName?: string;
  locationLabel: string;
  // Scheduling
  date: string;
  startTime: string;
  endTime?: string;
  frequency: PlanningFrequency;
  teamId?: string | null; 
  teams: string[];
  equipeIds: string[];
  // Waste
  wasteTypes: string[];
  typeDechets: WasteType[];
  // Metrics
  clientsCount?: number;
  estimatedDuration?: number;
  notes?: string;
  // Meta
  agencyId?: string;
  managerId?: string;
  publishedAt?: string | null;
  startedAt?: string | null;
  completedAt?: string | null;
  cancelledAt?: string | null;
  createdAt: string;
  updatedAt: string;
}


export interface PlanningStats {
  totalPlannings: number;
  todayPlannings: number;
  inProgress: number;
  completedToday: number;
  availableTeams: number;
  executionRate: number;
}


export interface PlanningTeam {
  id: string;
  name: string;
  membersCount: number;
  status: 'disponible' | 'en_service' | 'indisponible';
  currentZone?: string;
  collectionsToday: number;
  completionRate: number;
}


export interface PlanningAlert {
  id: string;
  type: 'warning' | 'danger' | 'info' | 'success';
  title: string;
  message: string;
  time: string;
  planningRef?: string;
}


export interface ZoneCoverage {
  name: string;
  lat: number;
  lng: number;
  planningsCount: number;
  teamsAssigned: number;
  completionRate: number;
  status: 'active' | 'attention' | 'inactive';
}


export interface PlanningFilter {
  type?: PlanningType | 'tous';
  status?: PlanningStatus | 'tous';
  dateFrom?: string;
  dateTo?: string;
  equipeId?: string;
  search?: string;
  agencyId?: string;
  page?: number;
  pageSize?: number;
}


export interface NavItem {
  label: string;
  icon: string;
  route: string;
  badge?: number;
}


export const WASTE_TYPE_LABELS: Record<WasteType, string> = {
  menagers: 'Déchets ménagers',
  recyclables: 'Recyclables',
  verts: 'Déchets verts',
  encombrants: 'Encombrants',
  speciaux: 'Déchets spéciaux',
};

// ── T41 — import CSV de clients dans un groupe ──────────────────
export interface ClientImportMatch {
  line: number;
  value: string;
  client: {
    _id: string;
    firstName: string;
    lastName: string;
    phone?: string;
    address?: { neighborhood?: string; city?: string; arrondissement?: string };
  };
}

export interface ClientImportPreview {
  totalLines: number;
  matched: ClientImportMatch[];
  unmatched: { line: number; value: string; reason: string }[];
  duplicates: { line: number; value: string; clientId: string }[];
}

/** Taille maximale acceptée par le serveur pour un CSV (90 Ko). */
export const CLIENT_IMPORT_MAX_BYTES = 90 * 1024;
