
export interface SearchAgency {
  data : Agency[];
  pagination : any
}

export type AgencyZoneTerritoryLevel = "city" | "arrondissement" | "sector" | "neighborhood";

export interface AgencyZoneTerritory {
  city: string;
  cityId: string;
  arrondissement?: string;
  arrondissementId?: string;
  sector?: string;
  sectorId?: string;
  neighborhood?: string;
  neighborhoodId?: string;
  territoryLevel: AgencyZoneTerritoryLevel;
  territoryId: string;
  territoryName: string;
}

export interface AgencyLicense {
  number: string | null;
  issuedBy: string | null;
  /** Date ISO (AAAA-MM-JJ à la saisie). */
  issuedAt: string | null;
  expiresAt: string | null;
}

export interface AgencyContact {
  phone: string | null;
  email: string | null;
  website: string | null;
}

export type LicenseState = 'missing' | 'expired' | 'expiring' | 'valid';

/** T08 — état de la licence : expirée, expirant sous 30 jours, valide ou absente. */
export function licenseState(license: AgencyLicense | null | undefined, now = new Date()): LicenseState {
  if (!license?.number) return 'missing';
  if (!license.expiresAt) return 'valid';
  const exp = new Date(license.expiresAt).getTime();
  if (Number.isNaN(exp)) return 'valid';
  if (exp <= now.getTime()) return 'expired';
  return exp - now.getTime() <= 30 * 86_400_000 ? 'expiring' : 'valid';
}

/** Normalise la licence et les coordonnées reçues de l'API (dates ramenées à AAAA-MM-JJ). */
export function mapAgencyLicense(api: any): AgencyLicense {
  const d = (v: any) => (v ? String(v).slice(0, 10) : null);
  return { number: api?.number ?? null, issuedBy: api?.issuedBy ?? null, issuedAt: d(api?.issuedAt), expiresAt: d(api?.expiresAt) };
}

export function mapAgencyContact(api: any): AgencyContact {
  return { phone: api?.phone ?? null, email: api?.email ?? null, website: api?.website ?? null };
}

export interface Agency {
  _id: string;
  userId: string;
  firstName: string;
  lastName: string;
  // agencyName: string;
  pagination?: any;
  name: string;
  slogan?: string;
  status?:string;
  agencyId?: string;
  arrondissement: string;
  secteur: string;
  quartier: string;
  collections: number;
  incidents: number;
  agencyDescription: string;
  phone: string;
  address: Address;
  role?: {};
  owner?: string;
  zoneActivite?: string[];
  licenseNumber: string;
  /** T08 — licence d'exploitation et coordonnées propres à l'agence. */
  license?: AgencyLicense;
  contact?: AgencyContact;
  members: AgencyMember[];
  serviceZones: ServiceZone[];
  services: WasteService[];
  employees: Employee[];
  schedule: CollectionSchedule[];
  collectors: any[];
  clients: AgencyClient[];
  rating: number | null;
  ratingsCount?: number;
  totalClients?: number;
  acceptTerms: boolean;
  receiveOffers: boolean;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  __v: number;
}
export interface Municipality {
  _id: string;
  userId: string;
  firstName: string;
  lastName: string;
  agencyName: string;
  arrondissement: string;
  secteur: string;
  quartier: string;
  collections: number;
  incidents: number;
  agencyDescription: string;
  phone: string;
  address: Address;
  licenseNumber: string;
  members: AgencyMember[];
  serviceZones: ServiceZone[];
  services: WasteService[];
  employees: Employee[];
  schedule: CollectionSchedule[];
  collectors: any[];
  clients: AgencyClient[];
  rating: number;
  totalClients: number;
  acceptTerms: boolean;
  receiveOffers: boolean;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  __v: number;
}
export interface AgencyMember {
  user: string;
  role: string;
  _id: string;
}

export interface AgencyClient {
  _id: string;
  userId: {
    _id: string;
    email: string;
    role: string;
    isActive: boolean;
    createdAt: string;
  };
  firstName: string;
  lastName: string;
  phone: string;
  agencyId: string[];
  address: Address;
  subscriptionStatus: 'pending' | 'active' | 'inactive';
  acceptTerms: boolean;
  receiveOffers: boolean;
  subscriptionHistory: SubscriptionHistory[];
  paymentHistory: any[];
  nonPassageReports: any[];
  createdAt: string;
  subscribedAgencyId: string;
}

export interface SubscriptionHistory {
  date: string;
  status: string;
  offer: string;
  _id: string;
}

export interface ServiceZone {
  id: string;
  name: string;
  description: string;
  boundaries: Coordinate[];
  neighborhoods: string[];
  cities: string[];
  // assignedCollectors: string[];
  isActive: boolean;
}

export interface ServiceZones {
  // id: string;
  name: string;
  description: string;
  boundaries: Coordinate[];
  neighborhoods: string[];
  cities: string[];
  assignedCollectors: string[];
  isActive: boolean;
}

export interface WasteService {
  id: string;
  name: string;
  description: string;
  wasteTypes: WasteType[];
  frequency: CollectionFrequency;
  price: number;
  currency: string;
  isActive: boolean;
}

export interface tarif {
  id?: string;
  agencyId: string;
  type: string;
  description: string;
  price: number;
  nbPassages?: number;
  Active: boolean;
}


export interface Employee {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  role: EmployeeRole;
  zones: string[];
  isActive: boolean;
  hiredAt: Date;
  avatar?: string;
  status?: string;
}

export interface Employees {
   _id: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  role: EmployeeRole;
  zones: string[];
  isActive: boolean;
  hiredAt: Date;
  avatar?: string;
  status?: string;
  // Droits financiers (dashboard financier) — séparés du rôle opérationnel ci-dessus.
  financialRole?: 'comptable' | 'manager_terrain' | 'administrateur' | null;
  droitsFinance?: boolean;
}
export interface Tarif {
  _id?: string;
  agencyId: string;
  planType: TarifType;
  price: number;
  description?: string;
  numberOfPasses?: number;
  createdAt?: Date;
  updatedAt?: Date;
  feePayer?: 'CLIENT' | 'AGENCE';
  status?: 'active' | 'inactive';
  /** T66 — types de déchets couverts par l'offre. */
  wasteTypes?: TarifWasteType[];
  /** T66 — rythme de passage annoncé. */
  collectionFrequency?: TarifFrequency | null;
}

export type TarifType = 'standard' | 'premium' | 'enterprise';
export type TarifWasteType = 'menagers' | 'recyclables' | 'verts' | 'encombrants' | 'speciaux';
export type TarifFrequency = 'daily' | 'weekly' | 'monthly';

/** T66 — libellés des types de déchets et des fréquences d'une offre. */
export const TARIF_WASTE_TYPE_OPTIONS: { value: TarifWasteType; label: string }[] = [
  { value: 'menagers', label: 'Ménagers' },
  { value: 'recyclables', label: 'Recyclables' },
  { value: 'verts', label: 'Verts' },
  { value: 'encombrants', label: 'Encombrants' },
  { value: 'speciaux', label: 'Spéciaux' },
];
export const TARIF_FREQUENCY_OPTIONS: { value: TarifFrequency; label: string }[] = [
  { value: 'daily', label: 'Quotidienne' },
  { value: 'weekly', label: 'Hebdomadaire' },
  { value: 'monthly', label: 'Mensuelle' },
];
export function tarifWasteTypesLabel(types?: string[] | null): string {
  const list = types?.length ? types : ['menagers'];
  return list.map(t => TARIF_WASTE_TYPE_OPTIONS.find(o => o.value === t)?.label ?? t).join(', ');
}
export function tarifFrequencyLabel(freq?: string | null): string {
  return TARIF_FREQUENCY_OPTIONS.find(o => o.value === freq)?.label ?? '';
}
export enum  EmployeeRole {
  ADMIN = 'admin',
  MANAGER = 'manager',
  COLLECTOR = 'collector'
}


export interface CollectionSchedule {
  _id?: string;
  zone: string; 
  date: string;
  startTime: string;
  endTime: string;
  collectorId?: string;
  collectors?: string;
  agencyId: string;
  managerId: string; // Ajout du champ obligatoire managerId
  pricingId?:string,
  isRecurring?: boolean;
  recurrenceType?: string;
  numberOfWeeks?: number;
}


export interface WasteType {
  id: string;
  name: string;
  description: string;
  icon: string;
  color: string;
  instructions: string[];
  acceptedItems: string[];
  rejectedItems: string[];
}

export enum CollectionFrequency {
  DAILY = 'daily',
  WEEKLY = 'weekly',
  BIWEEKLY = 'biweekly',
  MONTHLY = 'monthly'
}

export interface Coordinate {
  latitude: number;
  longitude: number;
}

export interface Address {
  street: string;
  doorNumber?: string;
  doorColor?: string;
  arrondissement: string;
  sector: string;
  neighborhood: string;
  city: string;
  postalCode: string;
  latitude?: number;
  longitude?: number;
}
export interface Statistics {
  totalClientsActifs: number;
  totalEmployees: number;
  totalZone: number;
  totalCollectors: number;
  totalSignalements: number;
  activeCollectors: number;
  todayCollections: number;
  completedCollections: number;
  monthlyRevenue: number;
  averageRating: number;
  pendingReports: number;
  totalpendingSignalements: number; // ← AJOUTE cette ligne
  message?: string;
  success?: boolean;
}

export interface PlanningResponse {
  plannings: CollectionSchedule[];
}
export interface PaginatedResponse<T> {
  total: number;
  page: number;
  pages: number;
  limit: number;
  data: T[];
}
