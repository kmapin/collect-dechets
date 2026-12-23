import { Agency } from "./../../../models/agency.model";
import * as L from "leaflet";
import { saveFilters, loadFilters, hasNonDefaultFilters } from "../../../shared/filter-persistence.util";
import { ScrollLockDirective } from "../../../shared/scroll-lock.directive";
import { AgencyDrawnZones } from "../../../shared/agency-drawn-zones/agency-drawn-zones";
import { catchError, forkJoin, map, of, switchMap, Subscription } from "rxjs";
import {
  AfterViewChecked,
  ChangeDetectorRef,
  Component,
  ElementRef,
  OnDestroy,
  OnInit,
  ViewChild,
  ViewEncapsulation,
} from "@angular/core";
import { Webstockets, SocketNotification } from "../../../core/services/webstockets";
import { ConversationService, RealtimeMessage } from "../../../services/conversation.service";
import { isContratCurrentlyActive } from "../../../services/eligibility.service";
import { DemandeCollecteService, DemandeCollecte } from "../../../services/demande-collecte.service";
import { ServiceLocationService } from "../../../services/service-location.service";
import { ServiceLocation } from "../../../models/service-location.model";
import { CommonModule } from "@angular/common";
import { ActivatedRoute, Router, RouterModule } from "@angular/router";
import {
  FormBuilder,
  FormGroup,
  FormsModule,
  ReactiveFormsModule,
  Validators,
  AbstractControl,
} from "@angular/forms";
import {
  trigger,
  state,
  style,
  transition,
  animate,
  query,
  stagger,
} from "@angular/animations";
import { AuthService } from "../../../services/auth.service";
import {
  AgencyService,
  ZoneStatistics,
  ZoneRecommendation as ServiceZoneRecommendation,
  ZoneAnalyticsResponse,
} from "../../../services/agency.service";
import { CollectionService } from "../../../services/collection.service";
import { NotificationService } from "../../../services/notification.service";
import { ConfirmDialogService } from "../../../services/confirm-dialog.service";
import {
  User,
  UserRole,
  RegisterUserData,
} from "../../../models/user.model";
import {
  Employees,
  ServiceZone,
  ServiceZones,
  CollectionSchedule,
  WasteService,
  tarif,
  Tarif,
  AgencyZoneTerritory,
  TARIF_WASTE_TYPE_OPTIONS,
  TARIF_FREQUENCY_OPTIONS,
  tarifWasteTypesLabel,
  tarifFrequencyLabel,
} from "../../../models/agency.model";
import { Collection, CollectionStatus } from "../../../models/collection.model";
import { ClientService, ClientApi } from "../../../services/client.service";
import { Message } from "../../../models/message.model";
import { SharedService } from "../../../services/shared-service";
import { MatExpansionModule } from "@angular/material/expansion";
import {
  Arrondissement,
  City,
  Country,
  Quartier,
  Sector,
} from "../../../models/countries-org.model";
import { MatIcon } from "@angular/material/icon";
import { LoadingSpinnerComponent } from "../../../components/loading-spinner/loading-spinner.component";
import { Admin } from "../../../services/admin";
import { TerritoryHttpService } from "../../../services/territory-http.service";
import { VehicleService } from "../../../services/vehicle.service";
//test
import { ButtonModule } from "primeng/button";
import { RatingModule } from "primeng/rating";
import { TableModule } from "primeng/table";
import { TagModule } from "primeng/tag";
import { ToastModule } from "primeng/toast";
import { RippleModule } from "primeng/ripple";
import { Signalement } from "../../shared_pages/signalement/signalement";
import { ExcelImportComponent } from "../../../components/excel-import/excel-import.component";
import { AgencyImportService } from "../../../services/agency-import.service";
import { TerritorySelectComponent, TerritoryOption, toTerritoryOptions, toTerritoryOptionsById } from "../../../shared/territory-select/territory-select";
import { MultiSelectComponent } from "../../../shared/multi-select/multi-select";
import { AgencyActivityReportComponent } from "./activity-report/activity-report";

interface Client {
  id: string;
  name: string;
  email: string;
  phone: string;
  address: string;
  subscriptionStatus: "active" | "suspended" | "cancelled";
  lastPayment: Date;
  totalPaid: number;
  joinDate: Date;
}
interface Incident {
  _id: string;
  agency?: {
    _id: string;
    name?: string;
  };
  agencyId?: {
    _id: string;
    name?: string;
  };
  clientId?: {
    _id: string;
    firstName?: string;
    lastName?: string;
    email?: string
  };
  collectorId?: {
    _id: string;
    firstName?: string;
    lastName?: string;
    email?: string
  }
  photos?: string[];
  agencyName: string;
  type:
  | "missed_collection"
  | "compliance_issue"
  | "complaint"
  | "technical_issue";
  comment: string;
  description: string;
  severity: "Low" | "Medium" | "High" | "Critical";
  date: Date;
  status: "open" | "pending" | "resolved" | 'Collected' | 'Reported' | 'Scheduled';
  assignedTo?: string;
  resolutionTeamId?: { _id: string; name?: string } | null;
  resolutionStatus?: "pending" | "in_progress" | "resolved";
  collecteId?: string | null;
  planningId?: { _id: string; reference?: string; libelle?: string; date?: Date } | null;
  origine?: "collecte" | "independant";
}
interface Report {
  _id: string;
  clientId: string;
  clientName: string;
  client?: {
    _id: string;
    firstName: string;
    lastName: string;
    phone: string;
  };
  severity: "critical" | "high" | "medium" | "low";
  type: "missed_collection" | "incomplete_collection" | "damage" | "complaint";
  description: string;
  comment: string;
  date: Date;
  createdAt: Date;
  status: "open" | "in_progress" | "resolved";
  assignedTo?: string;
  reportType?: string;
  photos?: string[];
}

interface ZoneAnalytics {
  id: string;
  name: string;
  totalClients: number;
  households: number;
  businesses: number;
  institutions: number;
  capacityUsage: number;
  estimatedTime: number;
  requiredTeam: number;
  requiredVehicles: number;
  growth: number;
}

interface LocalZoneRecommendation {
  id: string;
  title: string;
  description: string;
  priority: "high" | "medium" | "low";
  icon: string;
  zoneId: string;
}

interface Statistics {
  totalClients: number;
  totalClientsActifs?: number;
  totalEmployees: number;
  totalZone: number;
  totalCollectors: number;
  totalCollecteurs?: number;
  totalGestionnaires?: number;
  totalReporting: number;
  resolvedSignalements?: number;
  activeCollectors: number;
  todayCollections: number;
  pendingSignalements: number;
  completedCollections: number;
  filteredCollectionsCount?: number;
  monthlyRevenue: number;
  averageRating: number;
  pendingReports: number;
}

interface DashboardTab {
  id: TabId;
  label: string;
  icon: string;
  badge: number | null;
}

type TabId =
  | "collections"
  | "zones"
  | "schedules"
  | "reports"
  | "demandes"
  | "messages"
  | "vehicles"
  | "avis"
  | "clients"
  | "analytics";
interface Vehicle {
  _id?: string;
  plate: string;
  model: string;
  type: 'camion' | 'pickup' | 'moto' | 'tricycle';
  capacityTons: number;
  status: 'disponible' | 'en_service' | 'maintenance' | 'hors_service';
  fuelLevel?: number;
  mileage?: number;
  lastMaintenance?: string;
  agencyId?: string;
  /** T30 — déchets que l'agence juge ce véhicule apte à transporter (vide : non renseigné). */
  wasteTypes?: string[];
}
export enum CollectionStatus1 {
  SCHEDULED = 'Scheduled',
  IN_PROGRESS = 'In_progress',
  COMPLETED = 'Completed',
  MISSED = 'Missed',
  CANCELLED = 'Cancelled',
  REPORTED = 'Reported'
}
@Component({
  selector: "app-agency-dashboard",
  imports: [
    AgencyDrawnZones,
    CommonModule,
    RouterModule,
    FormsModule,
    ReactiveFormsModule,
    MatExpansionModule,
    MatIcon,
    LoadingSpinnerComponent,

    MultiSelectComponent,
    TableModule,
    ButtonModule,
    RatingModule,
    TagModule,
    ToastModule,
    RippleModule,


    Signalement,
    ExcelImportComponent,
    TerritorySelectComponent,
    ScrollLockDirective,
    AgencyActivityReportComponent,
  ],
  templateUrl: "./agency-dashboard.html",
  styleUrl: "./agency-dashboard.scss",
  animations: [
    trigger("slideInOut", [
      transition(":enter", [
        style({ transform: "translateY(-100%)", opacity: 0 }),
        animate(
          "300ms ease-in",
          style({ transform: "translateY(0%)", opacity: 1 }),
        ),
      ]),
      transition(":leave", [
        animate(
          "300ms ease-out",
          style({ transform: "translateY(-100%)", opacity: 0 }),
        ),
      ]),
    ]),
    trigger("fadeInOut", [
      transition(":enter", [
        style({ opacity: 0 }),
        animate("200ms ease-in", style({ opacity: 1 })),
      ]),
      transition(":leave", [animate("200ms ease-out", style({ opacity: 0 }))]),
    ]),
    trigger("slideFromLeft", [
      transition(":enter", [
        style({ transform: "translateX(-100%)", opacity: 0 }),
        animate(
          "250ms ease-out",
          style({ transform: "translateX(0%)", opacity: 1 }),
        ),
      ]),
    ]),
  ],
  encapsulation: ViewEncapsulation.None
})
export class AgencyDashboard implements OnInit, AfterViewChecked, OnDestroy {
  readonly toTerritoryOptions = toTerritoryOptions;
  readonly toTerritoryOptionsById = toTerritoryOptionsById;


  @ViewChild("scrollMe") private myScrollContainer!: ElementRef;

  tariffForm!: FormGroup;
  zoneForm!: FormGroup;
  messageForm!: FormGroup;

  currentUser: RegisterUserData | null = null;
  agencyReports: Incident[] = [];

  // Avis clients (note + commentaire) — onglet "Avis clients", GET /collectes/ratings.
  agencyRatings: any[] = [];
  isLoadingRatings = false;
  ratingsTotal = 0;
  ratingsPage = 1;
  readonly ratingsPageSize = 10;
  agency: Agency | null = null;
  // Statut RÉEL du document Agence (actif/inactif/supprimé) — distinct de `agency`
  // ci-dessus, qui est en fait assigné depuis `currentUser` (voir loadAgencyData) et
  // ne reflète donc pas fiablement ce champ. Une agence est créée `inactive` par
  // défaut (models/agency.js) tant qu'un admin ne l'a pas validée.
  agencyStatus: string | null = null;
  activeTab: TabId = "collections";

  // Méthode pour changer d'onglet
  setActiveTab(tabId: TabId): void {
    this.activeTab = tabId;
  }

  collectors: Employees[] = [];
  zonesAgency: ServiceZone[] = [];
  incidentsFilter = "all";
  severityFilter = "all";
  origineFilter = "all";
  filteredIncidents: any[] = [];
  statistics: Statistics = {
    totalClients: 0,
    totalEmployees: 0,
    totalZone: 0,
    totalCollectors: 0,
    totalClientsActifs: 0,
    totalReporting: 0,
    activeCollectors: 0,
    todayCollections: 0,
    resolvedSignalements: 0,
    completedCollections: 0,
    monthlyRevenue: 0,
    averageRating: 0,
    pendingReports: 0,
    pendingSignalements: 0,
  };

  collectesKpiPeriod: 'today' | 'week' | 'month' = 'today';
  collectesKpiZone = '';
  collectesKpiWasteType = '';
  readonly collectesKpiWasteTypes = ['menagers', 'recyclables', 'verts', 'encombrants', 'speciaux'];

  filterCollectesKpi(): void {
    this.loadAgencyStatistics(this.currentUser);
  }

  userData = {
    _id: "",
    role: UserRole.CLIENT as UserRole | null,
    firstName: "",
    lastName: "",
    email: "",
    phone: "",
    password: "",
    confirmPassword: "",
    address: {
      arrondissement: "",
      sector: "",
      street: "",
      doorNumber: "",
      doorColor: "",
      neighborhood: [] as string[],
      city: "",
      postalCode: "",
    },
    agencyName: "",
    agencyDescription: "",
    termsAccepted: false,
    acceptTerms: true,
    receiveOffers: false,
    commune: {
      name: "",
      region: "",
      province: "",
    },
  };

  collections: Collection[] = [];
  filteredCollections: Collection[] = [];
  tarif: tarif[] = [];
  isEditing: boolean = false;
  clientViewMode: 'card' | 'table' = 'table';

  // Propriétés vue / pagination collectes
  collecteViewMode: 'card' | 'table' = 'table';
  collectesCurrentPage: number = 1;
  collectesItemsPerPage: number = 5;
  collectesTotalItems: number = 0;
  collectesTotalPages: number = 0;
  pagedCollectes: any[] = [];


  // Propriétés pour la recherche et le filtrage des clients — persistées en
  // sessionStorage (voir employeesSearch ci-dessus pour l'explication).
  private readonly CLIENT_FILTERS_KEY = 'agencyDashboard.clientFilters';
  private static readonly CLIENT_FILTERS_DEFAULTS = {
    search: "",
    cityFilter: "all",
    neighborhoodFilter: "all",
    statusFilter: "all",
    page: 1,
  };
  private _persistedClientFilters = loadFilters(this.CLIENT_FILTERS_KEY, AgencyDashboard.CLIENT_FILTERS_DEFAULTS);
  clientsSearch: string = this._persistedClientFilters.search;
  clientsCityFilter: string = this._persistedClientFilters.cityFilter; // Nouveau filtre par ville
  clientsNeighborhoodFilter: string = this._persistedClientFilters.neighborhoodFilter;
  clientsStatusFilter: string = this._persistedClientFilters.statusFilter;
  // Panneau rouvert automatiquement si des filtres persistés sont encore actifs.
  showClientsSearch: boolean = hasNonDefaultFilters(this._persistedClientFilters, AgencyDashboard.CLIENT_FILTERS_DEFAULTS);
  filteredActiveClients: any;

  // Variables pour la pagination des clients
  clientsCurrentPage: number = this._persistedClientFilters.page;
  clientsItemsPerPage: number = 10;
  clientsTotalItems: number = 0;
  clientsTotalPages: number = 0;

  // Variables pour le chargement des clients
  isLoadingFilteredClients: boolean = false;

  // Propriété pour l'affichage moderne des zones
  selectedZoneForDisplay: any = null;
  allTarif: Tarif[] = [];
  serviceZones: ServiceZone[] = [];
  serviceZoness: ServiceZones[] = []; //from API
  // schedules: CollectionSchedule[] = [];
  clients: Client[] = [];
  filteredClients: Client[] = [];
  reports: Report[] = [];
  filteredReports: Report[] = [];
  isDeleting: boolean = false;
  // Filters
  collectionsFilter = "all";
  selectedZone = "";
  reportsFilter = "all";
  reportsTypeFilter = "all";
  analyticsPeriod = "monthly";
  analyticsFilter = "all";

  // Modals
  showImportClientsModal = false;
  Object = Object; // Pour utiliser Object.keys dans le template
  showZoneModal = false;
  showZoneModalcouverture = false;
  zoneFormError: string | null = null;
  zoneFormDetailedErrors: any = {};

  editingZone = false;


  // Propriétés temporaires pour compatibilité (à supprimer après migration du template)
  newTariff: any = {
    type: "",
    price: "",
    description: "",
    nbPassages: "",
  };
  newZone: any = {
    name: "",
    description: "",
    cities: [],
    neighborhoods: [],
    isActive: true,
  };

  // formErrors sera remplacé par une fonction d'erreur
  citiesInput = "";
  minDate: string;

  neighborhoodsInput = "";
  activeClients: ClientApi[] = [];
  activeClientNbrs!: number;
  pendingClients: ClientApi[] = [];
  allAgencyClients: ClientApi[] = [];
  isLoading: boolean = false;

  // Variables de state de chargement pour chaque section
  isLoadingStatistics: boolean = false;
  isLoadingCollections: boolean = false;
  isLoadingEmployees: boolean = false;
  isLoadingZones: boolean = false;
  isLoadingClients: boolean = false;
  isLoadingReports: boolean = false;
  isLoadingMessages: boolean = false;
  isLoadingTariffs: boolean = false;
  isLoadingSchedules: boolean = false;

  // Cache pour les valeurs calculées afin d'éviter ExpressionChangedAfterItHasBeenCheckedError
  private _cachedWorkloadPercentage: number | null = null;
  private _cachedTotalZoneClients: number | null = null;
  private _cacheTimestamp: number = 0;
  private readonly CACHE_DURATION = 1000; // 1 seconde

  // Propriétés pour l'analyse des zones
  selectedZoneForAnalytics: string = "";
  zoneAnalyticsData: ZoneAnalytics[] = [];
  zoneRecommendations: LocalZoneRecommendation[] = [];


  tabs: DashboardTab[] = [
    {
      id: "collections",
      label: "Collectes",
      icon: "local_shipping",
      badge: 0,
    },
    { id: "zones", label: "Zones", icon: "map", badge: null },
    { id: "schedules", label: "Plannings", icon: "schedule", badge: null },
    { id: "clients", label: "Clients", icon: "person", badge: null },
    { id: "reports", label: "Signalements", icon: "report_problem", badge: 0 },
    { id: "avis", label: "Avis clients", icon: "star", badge: null },
    { id: "demandes", label: "Demandes express", icon: "local_shipping", badge: 0 },
    { id: "vehicles", label: "Mobilité", icon: "directions_car", badge: null },
    { id: "messages", label: "Messages", icon: "message", badge: 0 },
    // T76 — rapport d'activité sur une période (GET /agency-reports/activity).
    { id: "analytics", label: "Rapports", icon: "analytics", badge: null },
  ];

  weekDays = [
    "Lundi",
    "Mardi",
    "Mercredi",
    "Jeudi",
    "Vendredi",
    "Samedi",
    "Dimanche",
  ];
  currentWeek = new Date();
  unreadMessageCount: any;
  receivedMessages: any[] = [];

  showMessageModal: boolean = false;
  messageData: Message = {
    sender: "",
    receiver: "",
    content: "",
  };
  data: any;
  connectedUserMessages: any[] = [];
  receivedId: string = "";
  client: any;
  displayAgencyName: string = "";

  // ─── Mobilité / Véhicules ────────────────────────────────────
  vehicles: Vehicle[] = [];
  filteredVehicles: Vehicle[] = [];
  readonly vehicleStatuses = [
    { value: 'disponible' as const, label: 'Disponible', short: 'Dispo', icon: 'check_circle', color: '#16a34a' },
    { value: 'en_service' as const, label: 'En service', short: 'En svc', icon: 'local_shipping', color: '#3b82f6' },
    { value: 'maintenance' as const, label: 'Maintenance', short: 'Maint.', icon: 'build', color: '#f59e0b' },
    { value: 'hors_service' as const, label: 'Hors service', short: 'H. svc', icon: 'cancel', color: '#ef4444' },
  ];

  vehicleViewMode: 'card' | 'table' = 'table';
  zoneViewMode: 'card' | 'table' = 'table';
  scheduleViewMode: 'card' | 'table' = 'table';
  avisViewMode: 'card' | 'table' = 'table';
  showVehicleModal = false;
  isEditingVehicle = false;
  isSavingVehicle = false;
  isLoadingVehicles = false;
  selectedVehicle: Vehicle | null = null;
  vehiclesSearch = '';
  vehiclesTypeFilter = 'all';
  vehiclesStatusFilter = 'all';
  vehicleForm: {
    plate: string; model: string; type: string;
    capacityTons: number; status: string;
    fuelLevel: number; mileage: number; lastMaintenance: string;
    wasteTypes: string[];
  } = this.emptyVehicleForm();

  private emptyVehicleForm() {
    return { plate: '', model: '', type: '', capacityTons: 0, status: 'disponible', fuelLevel: 100, mileage: 0, lastMaintenance: '', wasteTypes: [] as string[] };
  }

  /** Instantané pris à l'ouverture de l'édition d'un engin — griser "Enregistrer"
   * tant qu'aucun champ n'a changé (voir hasVehicleFormChanged). */
  private originalVehicleForm: typeof this.vehicleForm | null = null;

  hasVehicleFormChanged(): boolean {
    if (!this.originalVehicleForm) return true;
    return JSON.stringify(this.vehicleForm) !== JSON.stringify(this.originalVehicleForm);
  }

  loadVehicles(): void {
    const agencyId = this.currentUser?.agencyId;
    if (!agencyId) return;
    this.isLoadingVehicles = true;
    this.vehicleService.getByAgency(agencyId).subscribe({
      next: (data) => {
        this.vehicles = data ?? [];
        this.filterVehicles();
        const vehiclesTab = this.tabs.find(t => t.id === 'vehicles');
        if (vehiclesTab) vehiclesTab.badge = this.vehicles.length;
        this.isLoadingVehicles = false;
        this.cdr.detectChanges();
      },
      error: () => {
        this.isLoadingVehicles = false;
        this.cdr.detectChanges();
      }
    });
  }

  openAddVehicleModal(): void {
    this.isEditingVehicle = false;
    this.selectedVehicle = null;
    this.vehicleForm = this.emptyVehicleForm();
    this.originalVehicleForm = null;
    this.showVehicleModal = true;
  }

  openEditVehicleModal(vehicle: Vehicle): void {
    this.isEditingVehicle = true;
    this.selectedVehicle = vehicle;
    this.vehicleForm = {
      plate: vehicle.plate,
      model: vehicle.model,
      type: vehicle.type,
      capacityTons: vehicle.capacityTons ?? 0,
      status: vehicle.status,
      fuelLevel: vehicle.fuelLevel ?? 100,
      mileage: vehicle.mileage ?? 0,
      lastMaintenance: vehicle.lastMaintenance ?? '',
      wasteTypes: [...(vehicle.wasteTypes ?? [])],
    };
    this.originalVehicleForm = JSON.parse(JSON.stringify(this.vehicleForm));
    this.showVehicleModal = true;
  }

  closeVehicleModal(): void {
    this.showVehicleModal = false;
    this.selectedVehicle = null;
  }

  saveVehicle(): void {
    if (this.isSavingVehicle) return;
    if (!this.vehicleForm.plate || !this.vehicleForm.model || !this.vehicleForm.type) {
      this.notificationService.showError('Erreur', 'Veuillez remplir les champs obligatoires.');
      return;
    }
    const agencyId = this.currentUser?.agencyId;
    if (!agencyId) { this.notificationService.showError('Erreur', 'Agence introuvable.'); return; }

    const body = {
      agencyId,
      plate: this.vehicleForm.plate,
      model: this.vehicleForm.model,
      type: this.vehicleForm.type as Vehicle['type'],
      capacityTons: this.vehicleForm.capacityTons,
      status: this.vehicleForm.status as Vehicle['status'],
      fuelLevel: this.vehicleForm.fuelLevel,
      mileage: this.vehicleForm.mileage,
      ...(this.vehicleForm.lastMaintenance ? { lastMaintenance: this.vehicleForm.lastMaintenance } : {}),
      wasteTypes: this.vehicleForm.wasteTypes,
    };

    this.isSavingVehicle = true;
    if (this.isEditingVehicle && this.selectedVehicle?._id) {
      this.vehicleService.update(this.selectedVehicle._id, body).subscribe({
        next: (updated) => {
          const idx = this.vehicles.findIndex(v => v._id === this.selectedVehicle!._id);
          if (idx !== -1) this.vehicles[idx] = { ...this.vehicles[idx], ...updated };
          this.filterVehicles();
          this.closeVehicleModal();
          this.isSavingVehicle = false;
          this.notificationService.showSuccess('Succès', 'Engin modifié avec succès.');
          this.cdr.detectChanges();
        },
        error: (err) => {
          this.isSavingVehicle = false;
          this.notificationService.showError('Erreur', err?.error?.message || 'Impossible de modifier l\'engin.');
        }
      });
    } else {
      this.vehicleService.create(body).subscribe({
        next: (created) => {
          this.vehicles.push(created);
          const vehiclesTab = this.tabs.find(t => t.id === 'vehicles');
          if (vehiclesTab) vehiclesTab.badge = this.vehicles.length;
          this.filterVehicles();
          this.closeVehicleModal();
          this.isSavingVehicle = false;
          this.notificationService.showSuccess('Succès', 'Engin ajouté avec succès.');
          this.cdr.detectChanges();
        },
        error: (err) => {
          this.isSavingVehicle = false;
          this.notificationService.showError('Erreur', err?.error?.message || 'Impossible d\'ajouter l\'engin.');
        }
      });
    }
  }

  readonly vehicleDeletionEnCours = new Set<string>();
  async deleteVehicle(vehicle: Vehicle): Promise<void> {
    if (!vehicle._id || this.vehicleDeletionEnCours.has(vehicle._id)) return;
    const ok = await this.confirmDialog.confirm({
      title: 'Supprimer cet engin ?',
      message: `Supprimer l'engin ${vehicle.plate} ?`,
      variant: 'danger',
      confirmLabel: 'Supprimer',
    });
    if (!ok) return;
    this.vehicleDeletionEnCours.add(vehicle._id);
    this.vehicleService.remove(vehicle._id).subscribe({
      next: () => {
        this.vehicleDeletionEnCours.delete(vehicle._id!);
        this.vehicles = this.vehicles.filter(v => v._id !== vehicle._id);
        this.filterVehicles();
        const vehiclesTab = this.tabs.find(t => t.id === 'vehicles');
        if (vehiclesTab) vehiclesTab.badge = this.vehicles.length;
        this.notificationService.showSuccess('Succès', 'Engin supprimé.');
        this.cdr.detectChanges();
      },
      error: () => {
        this.vehicleDeletionEnCours.delete(vehicle._id!);
        this.notificationService.showError('Erreur', 'Impossible de supprimer l\'engin.');
      }
    });
  }

  setVehicleStatus(vehicle: Vehicle, status: Vehicle['status']): void {
    if (!vehicle._id || vehicle.status === status) return;
    this.vehicleService.update(vehicle._id, { status }).subscribe({
      next: (updated) => {
        vehicle.status = updated?.status ?? status;
        this.filterVehicles();
        this.cdr.detectChanges();
      },
      error: () => this.notificationService.showError('Erreur', 'Impossible de changer le statut.')
    });
  }

  /** Changement de statut depuis le menu déroulant du tableau : en cas d'échec
   *  on remet la valeur affichée sur le statut réel du véhicule. */
  onVehicleStatusSelect(vehicle: Vehicle, event: Event): void {
    const select = event.target as HTMLSelectElement;
    const previous = vehicle.status;
    const next = select.value as Vehicle['status'];
    if (!vehicle._id || previous === next) return;
    this.vehicleService.update(vehicle._id, { status: next }).subscribe({
      next: (updated) => {
        vehicle.status = updated?.status ?? next;
        this.filterVehicles();
        this.cdr.detectChanges();
      },
      error: () => {
        select.value = previous;
        this.notificationService.showError('Erreur', 'Impossible de changer le statut.');
      }
    });
  }

  /** Clic sur une carte KPI : filtre par statut (re-clic = retire le filtre). */
  toggleVehicleStatusFilter(status: string): void {
    this.vehiclesStatusFilter = this.vehiclesStatusFilter === status ? 'all' : status;
    this.filterVehicles();
  }

  toggleVehicleStatus(vehicle: Vehicle): void {
    const cycleOrder: Vehicle['status'][] = ['disponible', 'en_service', 'maintenance', 'hors_service'];
    this.setVehicleStatus(vehicle, cycleOrder[(cycleOrder.indexOf(vehicle.status) + 1) % cycleOrder.length]);
  }

  filterVehicles(): void {
    let result = [...this.vehicles];
    if (this.vehiclesSearch) {
      const q = this.vehiclesSearch.toLowerCase();
      result = result.filter(v =>
        v.plate.toLowerCase().includes(q) ||
        v.model.toLowerCase().includes(q)
      );
    }
    if (this.vehiclesTypeFilter !== 'all') result = result.filter(v => v.type === this.vehiclesTypeFilter);
    if (this.vehiclesStatusFilter !== 'all') result = result.filter(v => v.status === this.vehiclesStatusFilter);
    this.filteredVehicles = result;
  }

  getVehicleTypeText(type: string): string {
    const map: Record<string, string> = { tricycle: 'Tricycle', camion: 'Camion', moto: 'Moto', pickup: 'Pickup' };
    return map[type] || type;
  }

  getVehicleStatusText(status: string): string {
    const map: Record<string, string> = { disponible: 'Disponible', en_service: 'En service', maintenance: 'Maintenance', hors_service: 'Hors service' };
    return map[status] || status;
  }

  getVehicleStatusClass(status: string): string {
    const map: Record<string, string> = { disponible: 'vstatus-disponible', en_service: 'vstatus-en-service', maintenance: 'vstatus-maintenance', hors_service: 'vstatus-hors-service' };
    return map[status] || '';
  }

  getVehicleTypeIcon(type: string): string {
    const map: Record<string, string> = { tricycle: 'electric_rickshaw', camion: 'local_shipping', moto: 'two_wheeler', pickup: 'airport_shuttle' };
    return map[type] || 'directions_car';
  }

  countVehiclesByStatus(status: string): number {
    return this.vehicles.filter(v => v.status === status).length;
  }

  // Error handling
  formErrors: { [key: string]: string } = {};

  constructor(
    private authService: AuthService,
    private agencyService: AgencyService,
    private collectionService: CollectionService,
    private notificationService: NotificationService,
    private agencyImportService: AgencyImportService,
    private confirmDialog: ConfirmDialogService,
    private clientService: ClientService,
    private cdr: ChangeDetectorRef,
    private fb: FormBuilder,
    private sharedService: SharedService,
    private adminService: Admin,
    private route: ActivatedRoute,
    private router: Router,
    private territoryService: TerritoryHttpService,
    private vehicleService: VehicleService,
    private websocketService: Webstockets,
    private conversationService: ConversationService,
    private demandeCollecteService: DemandeCollecteService,
    private serviceLocationService: ServiceLocationService,
  ) {
    const today = new Date();
    this.minDate = today.toISOString().split("T")[0];

    this.initializeForms();
  }
  navigateToAgencyDetails() {
    this.router.navigate(["/agencies", this.currentUser?.agencyId]);
  }
  // Initialisation de tous les formulaires réactifs
  private initializeForms(): void {
    // Formulaire de tarif
    this.tariffForm = this.fb.group({
      type: ["", Validators.required],
      price: ["", [Validators.required, Validators.min(0)]],
      description: ["", [Validators.required, Validators.minLength(10)]],
      nbPassages: ["", [Validators.required, Validators.min(1)]],
      // T66 — types de déchets couverts (au moins un) et rythme de passage annoncé.
      wasteTypes: [["menagers"], [(c: AbstractControl) => (Array.isArray(c.value) && c.value.length ? null : { required: true })]],
      collectionFrequency: [""],
      // Chantier Frais plateforme (Prompt F4/F8) — qui supporte le frais
      // plateforme pour ce plan, par défaut 'AGENCE' (comportement historique
      // inchangé tant que non explicitement basculé).
      feePayer: ["AGENCE", Validators.required],
      // Uniquement utilisé à la création (masqué en mode édition, voir template) :
      // un seul tarif actif par type — si un autre du même type est déjà actif,
      // il sera automatiquement désactivé par le backend (addTariff()).
      activateNow: [true],
    });

    // Formulaire de zone
    this.zoneForm = this.fb.group({
      name: ["", [Validators.required, Validators.minLength(3)]],
      description: ["", [Validators.required, Validators.minLength(10)]],
      cities: [[], Validators.required],
      neighborhoods: [[], Validators.required],
      isActive: [true],
    });

    // Formulaire de message
    this.messageForm = this.fb.group({
      content: [
        this.messageData.content || "",
        [Validators.required, Validators.minLength(5)],
      ],
    });

    // Écouter les changements pour afficher les erreurs en temps réel
    this.setupFormErrorHandling();
  }

  // Configuration de la gestion des erreurs pour tous les formulaires
  private setupFormErrorHandling(): void {
    const forms = [
      { form: this.tariffForm, name: "tariff" },
      { form: this.zoneForm, name: "zone" },
      { form: this.messageForm, name: "message" },
    ];

    forms.forEach(({ form, name }) => {
      form.valueChanges.subscribe(() => {
        this.updateFormErrors(form, name);
      });
    });
  }

  // Mise à jour des erreurs pour un formulaire donné
  private updateFormErrors(form: FormGroup, formName: string): void {
    // Ne pas traiter les erreurs si le formulaire est dans son état initial
    if (this.isFormInInitialState(form)) {
      return;
    }

    Object.keys(form.controls).forEach((key) => {
      const control = form.get(key);
      const errorKey = `${formName}_${key}`;

      // Traiter aussi les FormGroups imbriqués (comme address)
      if (control instanceof FormGroup) {
        Object.keys(control.controls).forEach((nestedKey) => {
          const nestedControl = control.get(nestedKey);
          const nestedErrorKey = `${formName}_${nestedKey}`;

          if (
            nestedControl &&
            nestedControl.errors &&
            (nestedControl.dirty || nestedControl.touched)
          ) {
            this.formErrors[nestedErrorKey] = this.getErrorMessage(
              nestedKey,
              nestedControl.errors,
            );
          } else {
            delete this.formErrors[nestedErrorKey];
          }
        });
      } else if (
        control &&
        control.errors &&
        (control.dirty || control.touched)
      ) {
        this.formErrors[errorKey] = this.getErrorMessage(key, control.errors);
      } else {
        delete this.formErrors[errorKey];
      }
    });
  }

  // Génération des messages d'erreur personnalisés
  private getErrorMessage(fieldName: string, errors: any): string {
    const fieldDisplayNames: { [key: string]: string } = {
      firstName: "Prénom",
      lastName: "Nom",
      email: "Email",
      phone: "Téléphone",
      role: "Rôle",
      zones: "Zones",
      type: "Type",
      price: "Prix",
      description: "Description",
      nbPassages: "Nombre de passages",
      name: "Nom",
      cities: "Villes",
      neighborhoods: "Quartiers",
      content: "Contenu",
      zone: "Zone",
      date: "Date",
      startTime: "Heure de début",
      endTime: "Heure de fin",
      collectorId: "Collecteur",
    };

    const displayName = fieldDisplayNames[fieldName] || fieldName;

    if (errors["required"]) {
      return `${displayName} est requis`;
    }
    if (errors["email"]) {
      return "Format d'email invalide";
    }
    if (errors["minlength"]) {
      return `${displayName} doit contenir au moins ${errors["minlength"].requiredLength} caractères`;
    }
    if (errors["min"]) {
      return `${displayName} doit être supérieur ou égal à ${errors["min"].min}`;
    }
    if (errors["pattern"]) {
      return `${displayName} contient des caractères invalides`;
    }
    if (errors["invalidTimeOrder"]) {
      return "L'heure de fin doit être postérieure à l'heure de début";
    }

    return `${displayName} est invalide`;
  }

  // Méthode pour obtenir l'erreur d'un champ spécifique
  getFieldError(formName: string, fieldName: string): string {
    // Ne montrer l'erreur que si le champ a été touché ou modifié
    const form = this.getFormByName(formName);
    const control = form?.get(fieldName);

    if (!control || !(control.touched || control.dirty)) {
      return "";
    }

    // Vérifier que le formulaire n'est pas dans son état initial
    if (this.isFormInInitialState(form)) {
      return "";
    }

    return this.formErrors[`${formName}_${fieldName}`] || "";
  }

  // Méthode pour vérifier si un champ a une erreur
  hasFieldError(formName: string, fieldName: string): boolean {
    // Ne montrer l'erreur que si le champ a été touché ou modifié
    const form = this.getFormByName(formName);
    const control = form?.get(fieldName);

    if (!control || !(control.touched || control.dirty)) {
      return false;
    }

    // Vérifier aussi que le formulaire n'est pas dans un état initial
    if (this.isFormInInitialState(form)) {
      return false;
    }

    const hasError = !!this.formErrors[`${formName}_${fieldName}`];

    // Debug : Log pour voir quand les erreurs sont détectées
    if (hasError && formName === "employee") {
      console.log(`Erreur détectée pour ${fieldName}:`, {
        touched: control.touched,
        dirty: control.dirty,
        errors: control.errors,
        formError: this.formErrors[`${formName}_${fieldName}`],
        isInitialState: this.isFormInInitialState(form),
      });
    }

    return hasError;
  }

  // Méthode spéciale pour vérifier les erreurs de validation croisée (comme passwordMismatch)
  hasValidationError(
    formName: string,
    fieldName: string,
    errorType: string,
  ): boolean {
    const form = this.getFormByName(formName);
    const control = form?.get(fieldName);

    if (!control || !(control.touched || control.dirty)) {
      return false;
    }

    // Vérifier que le formulaire n'est pas dans son état initial
    if (this.isFormInInitialState(form)) {
      return false;
    }

    return control.hasError(errorType);
  }

  // Méthode pour vérifier si le formulaire est dans son état initial
  private isFormInInitialState(form: FormGroup | null): boolean {
    if (!form) return true;

    // Si aucun contrôle n'a été touché, le formulaire est dans son état initial
    const allControls = this.getAllFormControls(form);
    const hasAnyInteraction = allControls.some(
      (control) => control.touched || control.dirty,
    );

    return !hasAnyInteraction;
  }

  // Méthode récursive pour obtenir tous les contrôles d'un formulaire
  private getAllFormControls(form: FormGroup): any[] {
    const controls: any[] = [];

    Object.keys(form.controls).forEach((key) => {
      const control = form.get(key);
      if (control instanceof FormGroup) {
        controls.push(...this.getAllFormControls(control));
      } else {
        controls.push(control);
      }
    });

    return controls;
  }

  // Méthode utilitaire pour obtenir le FormGroup par nom
  private getFormByName(formName: string): FormGroup | null {
    switch (formName) {
      case "tariff":
        return this.tariffForm;
      case "zone":
        return this.zoneForm;
      case "message":
        return this.messageForm;
      default:
        return null;
    }
  }

  // Méthodes pour gérer les modals





  /** Bouton "Ajouter un tarif" du footer de la drawer "Liste des tarifs" — ferme cette
   * liste avant d'ouvrir la drawer de création (openZoneModal()) pour éviter d'empiler
   * deux overlays de drawer l'un sur l'autre. */
  openAddTariffFromList(): void {
    this.showTariffsModal = false;
    this.openZoneModal();
  }

  openZoneModal(): void {
    this.zoneForm.reset();
    this.editingZone = false;

    // Réinitialiser aussi le mode édition des tarifs quand on ouvre le modal pour créer
    this.isEditingTariff = false;
    this.tariffToUpdate = null;
    this.resetTariffForm();
    // FormGroup.reset() sans argument remet chaque contrôle à null, pas à sa
    // valeur initiale — réappliquer explicitement les défauts attendus à la
    // création (case "Activer immédiatement" cochée par défaut).
    this.tariffForm.patchValue({ feePayer: "AGENCE", activateNow: true });

    this.showZoneModal = true;
  }

  closeZoneModal(): void {
    this.showZoneModal = false;
    this.zoneForm.reset();
    this.editingZone = false;

    // Réinitialiser aussi le mode édition des tarifs
    this.isEditingTariff = false;
    this.tariffToUpdate = null;
    this.resetTariffForm();

    // Effacer les erreurs des formulaires
    Object.keys(this.formErrors).forEach((key) => {
      if (key.startsWith("zone_") || key.startsWith("tariff_")) {
        delete this.formErrors[key];
      }
    });
  }

  // Méthode pour recharger les zones manuellement
  reloadZones(): void {
    this.zones = []; // Vider les zones pour forcer le rechargement
    this.loadZones(this.currentUser);
  }


  private newSignalementSub?: Subscription;
  private incomingMessageSub?: Subscription;

  ngOnInit(): void {
    this.currentUser = this.authService.getCurrentUser();
    console.log(" [DEBUG] ngOnInit - currentUser:", this.currentUser);

    // Prompt 06 point 4 : l'arrivée d'un signalement (lié à une collecte OU
    // indépendant) doit rafraîchir la liste en direct, sans recharger la page.
    // Le backend notifie déjà le manager via le même canal `newNotification`
    // que pour le planning (voir signalement.service.js::dispatchSignalementEvent
    // côté backend) — pas besoin d'un événement socket séparé, seulement de
    // réagir à `type === 'Signalement'` ici et de recharger `agencyReports`.
    this.newSignalementSub = this.websocketService.onNewNotification().subscribe((notification: SocketNotification) => {
      if (notification?.type === 'Signalement') {
        this.loadAgencyReports(this.currentUser);
        // Les statistiques (badge "en attente", compteurs du dashboard) doivent
        // se rafraîchir en même temps que la liste — sinon elles restent figées
        // sur leur dernière valeur chargée alors que la liste, elle, est à jour.
        this.loadAgencyStatistics(this.currentUser);
      }
      // Phase 5 : les notifications Abonnement passent désormais par
      // `notifyUsers` (Phase 3, backend) — donc par ce même canal socket, en
      // plus du chargement initial. Le tableau "Clients" affiche l'historique
      // d'abonnement par client (`filterClients()` ci-dessous) — un abonnement
      // créé OU expiré automatiquement (scheduler minuit) doit s'y refléter
      // sans re-chargement manuel de page. `filterClients()` s'auto-garde déjà
      // (`if (!this.agency?.agencyId) return;`), sûr à appeler ici sans condition.
      if (notification?.type === 'Subscribed') {
        this.filterClients();
      }
      // Onglet "Contrats" déplacé vers le dashboard financier (chantier "Contrats ->
      // dashboard financier") — ce rafraîchissement en direct vit désormais dans
      // features/contracts/contracts.component.ts, plus rien à faire ici.
      // Nouvelle demande de collecte express (services/demandeCollecte.js::
      // createDemandeCollecte, notifyUsers réutilisé — même canal que
      // Signalement/Subscribed/Contrat ci-dessus, pas de canal socket dédié).
      if (notification?.type === 'Planning' && this.activeTab === 'demandes') {
        this.loadDemandesCollecte();
      }
      // Auto-refresh du KPI "Nombre de collectes" (Priorité Basse) — le même
      // événement 'Planning' est aussi émis par services/qrValidation.js (scan
      // d'une collecte) et demandeCollecte.js (création/acceptation/refus) :
      // aucun nouveau canal socket, aucun polling — on recharge juste les
      // statistiques déjà affichées, avec les filtres période/zone/type en cours.
      if (notification?.type === 'Planning') {
        this.loadAgencyStatistics(this.currentUser);
        // TEMPS-REEL-WEBSOCKET.md §4 (Agence) — qrValidation.js notifie désormais
        // aussi le personnel de l'agence quand un collecteur valide une collecte :
        // recharge la liste du jour, remplace le `setInterval` 30s abandonné plus
        // bas (ngOnInit) qui faisait la même chose en aveugle.
        if (this.currentUser?.agencyId) {
          this.loadCollectDay();
        }
      }
      // TEMPS-REEL-WEBSOCKET.md §4 (Agence) — un autre manager de la même
      // agence qui modifie une zone de couverture ou un tarif doit se refléter
      // ici sans rechargement manuel (controllers/agency.js::upadateZone et
      // controllers/pricingAgency.js, notifyUsers réutilisé).
      if (notification?.type === 'Zone') {
        this.loadZones(this.currentUser);
      }
      if (notification?.type === 'Tarif') {
        this.loadTariffs();
      }
    });

    // Messagerie temps réel : le backend émet `messageSent` vers l'expéditeur
    // ET le destinataire (message.controller.js::sendMessage) — jusqu'ici ce
    // canal n'était jamais écouté ici, donc un message client entrant
    // n'apparaissait qu'après un rechargement manuel de page. On met à jour
    // la conversation ouverte directement (pas de re-fetch HTTP complet), et
    // on rafraîchit la liste des conversations/le badge non-lus dans tous les cas.
    this.incomingMessageSub = this.conversationService.onIncomingMessage$().subscribe((message: RealtimeMessage) => {
      this.appendIncomingMessage(message);
      this.userMessages();
      this.countUnreadMessages();
    });

    console.log("this.currentUser", this.currentUser);
    this.loadAgencyStatistics(this.currentUser);
    this.loadAgencyData();
    console.log(" APPEL EXPLICITE de loadCollectors depuis ngOnInit");
    if (this.currentUser?.agencyId) {
      this.loadCollectors(this.currentUser.agencyId);
      this.loadCollectDay();
    }
    // this.loadZonesForAgency(this.currentUser);
    this.loadAgencyReports(this.currentUser);
    this.loadAgencyRatings();
    this.loadDemandesCollecte();
    this.loadVehicles();
    this.loadTariffs();
    this.loadPlannings();
    // this.loadCollectorPlannings();
    // this.cdr.detectChanges();
    this.loadZones(this.currentUser);
    // this.loadCollectDay();
    this.getAllCountries();

    this.loadCollectHistory();
    // this.filterIncidents();
    this.countUnreadMessages();
    this.userMessages();

    this.route.fragment.subscribe((fragment) => {
      if (fragment) {
        const element = document.getElementById(fragment);
        if (element) {
          element.scrollIntoView({ behavior: "smooth" });
        }
      }
    });

    // Écouter les queryParams
    this.route.queryParams.subscribe((params) => {
      if (params["tab"]) {
        const tabExists = this.tabs.some(t => t.id === params["tab"]);
        if (tabExists) this.setActiveTab(params["tab"] as TabId);
      }
      if (params["source"] === "notification") {
        this.handleNotificationParams(params);
      }
    });
  }
  private handleNotificationParams(params: any) {
    if (params["id"]) {
    }
  }

  ngOnDestroy(): void {
    this.newSignalementSub?.unsubscribe();
    this.incomingMessageSub?.unsubscribe();
    this.trackingMap?.remove();
  }
  /**Gestion des messages recus par le client connecté */
  countUnreadMessages() {
    this.conversationService
      .getUnreadCount$(this.currentUser?.agencyId || "")
      .subscribe({
        next: (count: number) => {
          this.unreadMessageCount = count;
        },
        error: (error: any) => {
          console.error("API > getUserUnreadMessagesCount:", error);
        },
      });
  }

  userMessages() {
    this.isLoadingMessages = true;
    this.conversationService
      .getConversationsList$(this.currentUser?.agencyId || "")
      .subscribe({
        next: (response: any) => {
          if (response) {
            this.connectedUserMessages = response || [];
          }
          this.isLoadingMessages = false;
        },
        error: (error: any) => {
          console.error("API > getMessagesForUser:", error);
          this.isLoadingMessages = false;
        },
      });
  }

  userAndAgencyConversation(client: any) {
    this.data = client;
    this.displayAgencyName = client.firstName + " " + client.lastName;
    const clientId = client?._id || "";
    this.conversationService
      .openConversation$(this.currentUser?.agencyId || "", clientId)
      .subscribe((messages: any) => {
        if (messages) {
          this.receivedMessages = messages;
          this.countUnreadMessages();
          this.scrollToBottom();

          if (!clientId) {
            this.receivedId = this.currentUser?.agencyId || "";
          } else {
            this.receivedId = clientId;
          }
          this.receivedMessages.forEach((message: any) => {
            if (message.receiver === this.currentUser?.agencyId) {
              this.readAndRespondMessage(message);
            }
            message.read = message.read.toString();
          });
        } else {
          this.receivedMessages = [];
          this.notificationService.showInfo(
            "Info",
            "Aucun message, veuillez contacter l'agence !",
          );
        }
      });
  }
  readAndRespondMessage(message: Message): void {
    this.conversationService.markAsRead$(message._id || "").subscribe({
      next: () => {
        this.receivedId = message.sender;
      },
      error: (error: any) => {
        console.error("Erreur lors de la lecture du message:", error);
      },
    });
  }

  /** Ajoute un message (envoyé ou reçu en temps réel) à la conversation actuellement affichée, sans re-fetch HTTP complet. */
  private appendIncomingMessage(message: any): void {
    const selfId = this.currentUser?.agencyId;
    const partnerId = this.data?._id;
    const concernsOpenConversation =
      !!partnerId &&
      ((message.sender === selfId && message.receiver === partnerId) ||
        (message.receiver === selfId && message.sender === partnerId));
    if (!concernsOpenConversation) return;
    // Évite un doublon si le message est déjà présent (ex: écho socket du
    // message qu'on vient nous-même d'envoyer et déjà ajouté localement).
    if ((this.receivedMessages || []).some((m: any) => m._id === message._id)) return;
    const normalized = { ...message, read: (message.read ?? false).toString() };
    this.receivedMessages = [...(this.receivedMessages || []), normalized];
    this.scrollToBottom();
    if (message.receiver === selfId) {
      this.readAndRespondMessage(message);
    }
  }

  isSendingChatMessage = false;
  submitMessage() {
    if (this.isSendingChatMessage) return;
    if (!this.messageData.content) {
      this.notificationService.showError(
        "Message invalide",
        "Veuillez saisir un message valide",
      );
      return;
    }

    if (!this.currentUser) {
      this.notificationService.showError(
        "Connexion requise",
        "Vous devez être connecté pour envoyer un message",
      );
      return;
    }
    if (!this.receivedId) {
      this.notificationService.showError("Erreur", "Agence non trouvée");
      return;
    }

    const messageData = {
      sender: this.currentUser?.agencyId || "",
      receiver: this.receivedId || "",
      content: this.messageData.content.trim(),
    };

    this.isSendingChatMessage = true;
    this.conversationService.sendMessage$(messageData).subscribe({
      next: (sent: any) => {
        this.isSendingChatMessage = false;
        // Ajout local du message envoyé (retourné par le POST) — remplace
        // l'ancien re-fetch complet de la conversation ; la vue du client,
        // elle, se met à jour via onIncomingMessage$ (temps réel).
        this.appendIncomingMessage(sent);
        this.notificationService.showSuccess(
          "Message envoyé",
          "Votre message a bien été envoyé",
        );
        this.messageData.content = "";
      },
      error: (error: any) => {
        this.isSendingChatMessage = false;
        console.error("API > sendMessage:", error);
        this.notificationService.showError(
          "Message non envoyé",
          "Une erreur s'est produite lors de l'envoi du message",
        );
      },
    });
  }

  /**Gestion des messages recus par le client connecté fin */

  /**
   * Remplace l'ancien flux "Assigner" par employé (Prompt 06) : `openAssignModal` +
   * `showAssignModal` + `selectedEmployee` ouvraient un modal local dont le bouton de
   * confirmation appelait `assignReport()` (plus bas) — celui-ci appelait
   * `assignReportToEmployee$()`, qui tapait `PUT /reports/:id/assign`, une route
   * confirmée inexistante dans tout le backend (grep exhaustif de routes/*.js). De plus
   * `selectedReportId` n'était jamais renseigné par `openAssignModal` (qui ne posait que
   * `selectedReport`), donc l'appel échouait systématiquement dès le contrôle "au moins
   * un employé sélectionné" — cette action n'a jamais fonctionné, même avant ce
   * correctif. Le vrai contrat backend est de toute façon team-based
   * (`Collecte.assignedTeamId`), pas employee-based : le picker d'équipe vit maintenant
   * dans le composant partagé <app-signalement> (signalement.ts), qui émet directement
   * `{ incidentId, teamId }` une fois l'équipe choisie.
   */
  readonly reportAssignmentEnCours = new Set<string>();
  onAssignReportToTeam(payload: { incidentId: string; teamId: string }): void {
    if (this.reportAssignmentEnCours.has(payload.incidentId)) return;
    this.reportAssignmentEnCours.add(payload.incidentId);
    // Prompt 06 : `agencyReports` vient désormais de `/api/signalements` — chaque
    // `incidentId` est un vrai `Signalement._id`, jamais un `Collecte._id`. Un
    // signalement indépendant n'a pas de collecte à cibler ; l'ancienne route
    // `/collectes/:collecteId/assign-team` (assignReportToTeam$) ne peut donc
    // structurellement plus être utilisée ici.
    this.agencyService.assignSignalementToTeam$(payload.incidentId, payload.teamId).subscribe({
      next: () => {
        this.reportAssignmentEnCours.delete(payload.incidentId);
        this.notificationService.showSuccess("Succès", "Signalement affecté à l'équipe avec succès.");
        this.loadAgencyReports(this.currentUser);
        this.loadAgencyStatistics(this.currentUser);
      },
      error: (err) => {
        this.reportAssignmentEnCours.delete(payload.incidentId);
        console.error("Erreur assignation :", err);
        const message = err?.error?.message || "Échec de l'affectation.";
        this.notificationService.showError("Erreur", message);
      },
    });
  }

  loadAgencyData(): void {
    console.log("DÉBUT loadAgencyData - Chargement des données agence");
    // Charger les données de l'agence
    // Simule une agence si null pour debug
    if (this.currentUser) {
      // this.agency = { _id: 'agency1', agencyName: 'Agence Demo' } as any;
      this.agency = this.currentUser as any;
      console.log("[loadAgencyData] agency simulée:", this.agency);
      if (this.currentUser.agencyId) {
        this.agencyService.getAgencyByIdFromApi(this.currentUser.agencyId).subscribe({
          next: (res) => { this.agencyStatus = res?.data?.status ?? null; },
          error: () => {},
        });
      }
    }
    // this.loadServiceZones();
    // this.loadSchedules();
    console.log("[loadAgencyData] agency avant loadClients:", this.agency);
    this.loadClients();
    this.loadReports();
    //this.activeClientNbrs = this.activeClientNbr(); // Mettez à jour le nombre d'actifs
    //this.updateTabs(); // Mettez à jour les tabs après avoir récupéré les clients
    console.log(" FIN loadAgencyData");
  }
  loadCollectors(agencyId: string): void {
    console.log(" DÉBUT loadCollectors - Chargement des collecteurs");
    console.log(" AgencyId reçu:", agencyId);

    if (agencyId) {
      this.isLoadingEmployees = true;
      console.log(
        " Appel du service getCollectorsAgency$ avec agencyId:",
        agencyId,
      );

      this.agencyService.getCollectorsAgency$(agencyId).subscribe({
        next: (collectors) => {
          console.log("SUCCÈS - Réponse collecteurs reçue:", collectors);

          // Extraire les collecteurs depuis la nouvelle structure de l'API
          if ((collectors as any)?.data) {
            const data = (collectors as any).data;
            // Prendre seulement les collectors de la réponse
            this.collectors = (data || []).map((c: any) => ({
              ...c,
              name: c.firstName + ' ' + c.lastName
            }));
            console.log(" Collecteurs extraits:", this.collectors);
            console.log("   - Nombre de collecteurs:", this.collectors.length);
          } else if (Array.isArray(collectors)) {
            this.collectors = collectors.map((c: any) => ({
              ...c,
              name: c.firstName + ' ' + c.lastName
            }));
            console.log(" Collecteurs reçus directement:", this.collectors);
          } else {
            console.warn(
              "Format de réponse collecteurs inattendu:",
              collectors,
            );
            this.collectors = [];
          }

          console.log(
            "Collecteurs chargés via l'API service:",
            this.collectors,
          );

          // Log chaque collecteur individuellement
          this.collectors.forEach((collector, index) => {
            console.log(` Collecteur ${index + 1}:`, {
              nom: `${collector.firstName} ${collector.lastName}`,
              role: collector.role,
              email: collector.email,
              données: collector,
            });
          });

          this.isLoadingEmployees = false;
          console.log(" FIN loadCollectors - Succès");
        },
        error: (error) => {
          console.error("Erreur lors du chargement des collecteurs:", error);
          this.isLoadingEmployees = false;
          console.log("FIN loadCollectors - Échec");
        },
      });
    } else {
      console.log(" agencyId reçu:", agencyId);
    }
  }

  assignIncident(reportId: string): void {
    this.notificationService.showInfo(
      "Attribution",
      "Ouverture du formulaire d'attribution",
    );
    return;
  }


  /**
   * Change le nombre d'éléments par page pour les clients
   */
  changeClientItemsPerPage(newSize: number): void {
    this.clientsItemsPerPage = newSize;
    this.clientsCurrentPage = 1; // Reset à la première page
    this.filterClients();
  }

  /**
   * Calcule le numéro du dernier élément client affiché sur la page actuelle
   */
  getClientEndItemNumber(): number {
    return Math.min(
      this.clientsCurrentPage * this.clientsItemsPerPage,
      this.clientsTotalItems,
    );
  }

  onClientsImported(): void {
    this.showImportClientsModal = false;
    this.filterClients();
  }

  private telechargerModele(type: 'clients' | 'employees'): void {
    const nomFichier = type === 'clients' ? 'clients_modele.xlsx' : 'employes_modele.xlsx';
    this.agencyImportService.downloadTemplate$(type).subscribe({
      next: (blob) => {
        const url = URL.createObjectURL(blob);
        const lien = document.createElement('a');
        lien.href = url;
        lien.download = nomFichier;
        lien.click();
        URL.revokeObjectURL(url);
      },
      error: () => {
        this.notificationService.showError('Erreur', 'Impossible de télécharger le modèle Excel.');
      },
    });
  }

  telechargerModeleClients(): void {
    this.telechargerModele('clients');
  }


  // === MÉTHODES DE FILTRAGE ET RECHERCHE DES CLIENTS ===

  /**
   * Filtre les clients via l'API backend
   */
  filterClients(): void {
    if (!this.agency?.agencyId) return;

    saveFilters(this.CLIENT_FILTERS_KEY, {
      search: this.clientsSearch,
      cityFilter: this.clientsCityFilter,
      neighborhoodFilter: this.clientsNeighborhoodFilter,
      statusFilter: this.clientsStatusFilter,
      page: this.clientsCurrentPage,
    });

    this.isLoadingFilteredClients = true;

    const filters = {
      term: this.clientsSearch,
      city: this.clientsCityFilter,
      neighborhood: this.clientsNeighborhoodFilter,
      page: this.clientsCurrentPage,
      limit: this.clientsItemsPerPage,
    };

    this.clientService
      .getFilteredClients(this.agency.agencyId, filters)
      .subscribe({
        next: (response: any) => {
          if (!response?.data || !Array.isArray(response.data)) {
            this.filteredActiveClients = [];
            this.isLoadingFilteredClients = false;
            return;
          }

          const clients = response.data;

          if (clients.length === 0) {
            this.filteredActiveClients = [];
            this.clientsTotalItems = response.totalItems ?? 0;
            this.clientsTotalPages = response.totalPages ?? 0;
            this.isLoadingFilteredClients = false;
            return;
          }

          // 🔥 Requêtes abonnements (Contrat) par client — fusion Subscription -> Contrat
          const subscriptionsRequests = clients.map((client: any) =>
            this.agencyService.getContratsClient(client._id).pipe(
              map((subs: any[]) => ({
                ...client,
                historyAbonnement:
                  subs
                    .filter(
                      (abonnement) =>
                        abonnement.agencyId._id === client.agencyId,
                    )
                    .sort((a, b) => {
                      const dateA = new Date(a.startDate).getTime();
                      const dateB = new Date(b.startDate).getTime();
                      return dateB - dateA;
                    }) || [],
              })),
              catchError(() =>
                of({
                  ...client,
                  historyAbonnement: [],
                }),
              ),
            ),
          );

          forkJoin(subscriptionsRequests).subscribe({
            next: (clientsWithSubscriptions: any) => {
              this.filteredActiveClients = clientsWithSubscriptions;
              this.clientsTotalItems =
                response.totalItems || clientsWithSubscriptions.length;
              this.clientsTotalPages = response.totalPages || 1;
              this.isLoadingFilteredClients = false;

              console.log("agency clients ", this.filteredActiveClients);
            },
            error: () => {
              this.isLoadingFilteredClients = false;
            },
          });
        },
        error: () => {
          this.filterClientsLocally();
          this.isLoadingFilteredClients = false;
        },
      });
  }

  /**
   * Gère la pagination côté client quand l'API ne la supporte pas
   */
  private handleClientSidePagination(allClients: any[], filters: any): void {
    let filteredClients = [...allClients];

    // Filtrage par terme de recherche
    if (filters.term && filters.term.trim()) {
      const searchTerm = filters.term.toLowerCase().trim();
      filteredClients = filteredClients.filter(
        (client) =>
          client.firstName?.toLowerCase().includes(searchTerm) ||
          client.lastName?.toLowerCase().includes(searchTerm) ||
          client.email?.toLowerCase().includes(searchTerm) ||
          client.phone?.toLowerCase().includes(searchTerm) ||
          client.address?.street?.toLowerCase().includes(searchTerm) ||
          client.address?.neighborhood?.toLowerCase().includes(searchTerm) ||
          `${client.firstName} ${client.lastName}`
            .toLowerCase()
            .includes(searchTerm),
      );
    }

    // Filtrage par ville
    if (filters.city && filters.city !== "all") {
      filteredClients = filteredClients.filter(
        (client) => client.address?.city === filters.city,
      );
    }

    // Filtrage par quartier
    if (filters.neighborhood && filters.neighborhood !== "all") {
      filteredClients = filteredClients.filter(
        (client) => client.address?.neighborhood === filters.neighborhood,
      );
    }

    // Calcul de la pagination
    this.clientsTotalItems = filteredClients.length;
    this.clientsTotalPages = Math.ceil(
      this.clientsTotalItems / this.clientsItemsPerPage,
    );

    // S'assurer que la page courante est valide
    if (
      this.clientsCurrentPage > this.clientsTotalPages &&
      this.clientsTotalPages > 0
    ) {
      this.clientsCurrentPage = this.clientsTotalPages;
    }

    // Découper les résultats pour la page courante
    const startIndex = (this.clientsCurrentPage - 1) * this.clientsItemsPerPage;
    const endIndex = startIndex + this.clientsItemsPerPage;
    this.filteredActiveClients = filteredClients.slice(startIndex, endIndex);

    console.log(
      `Pagination côté client: page ${this.clientsCurrentPage}/${this.clientsTotalPages}, ${this.filteredActiveClients.length} sur ${this.clientsTotalItems} clients`,
    );
  }

  /**
   * Vérifie s'il y a des filtres actifs
   */
  private hasClientFilters(): boolean {
    return (
      (!!this.clientsSearch && this.clientsSearch.trim() !== "") ||
      (!!this.clientsCityFilter && this.clientsCityFilter !== "all") ||
      (!!this.clientsNeighborhoodFilter &&
        this.clientsNeighborhoodFilter !== "all")
    );
  }

  /**
   * Filtrage local des clients (fallback)
   */
  private filterClientsLocally(): void {
    let filtered = [...this.activeClients];

    // Filtrage par texte de recherche
    if (this.clientsSearch && this.clientsSearch.trim()) {
      const searchTerm = this.clientsSearch.toLowerCase().trim();
      filtered = filtered.filter(
        (client) =>
          client.firstName?.toLowerCase().includes(searchTerm) ||
          client.lastName?.toLowerCase().includes(searchTerm) ||
          client.email?.toLowerCase().includes(searchTerm) ||
          client.phone?.toLowerCase().includes(searchTerm) ||
          client.address?.street?.toLowerCase().includes(searchTerm) ||
          client.address?.neighborhood?.toLowerCase().includes(searchTerm) ||
          client.address?.city?.toLowerCase().includes(searchTerm) ||
          `${client.firstName} ${client.lastName}`
            .toLowerCase()
            .includes(searchTerm),
      );
    }

    // Filtrage par ville
    if (this.clientsCityFilter && this.clientsCityFilter !== "all") {
      filtered = filtered.filter(
        (client) => client.address?.city === this.clientsCityFilter,
      );
    }

    // Filtrage par quartier
    if (
      this.clientsNeighborhoodFilter &&
      this.clientsNeighborhoodFilter !== "all"
    ) {
      filtered = filtered.filter(
        (client) =>
          client.address?.neighborhood === this.clientsNeighborhoodFilter,
      );
    }

    this.filteredActiveClients = filtered;
    console.log(
      "Filtrage local - Clients filtrés:",
      this.filteredActiveClients.length,
      "sur",
      this.activeClients.length,
    );
  }

  /**
   * Efface la recherche des clients
   */
  clearClientSearch(): void {
    this.clientsSearch = "";
    this.clientsCurrentPage = 1;
    this.filterClients();
  }

  /**
   * Remet à zéro tous les filtres des clients
   */
  resetClientFilters(): void {
    this.clientsSearch = "";
    this.clientsCityFilter = "all"; // Reset du nouveau filtre ville
    this.clientsNeighborhoodFilter = "all";
    this.clientsStatusFilter = "all";
    this.clientsCurrentPage = 1;
    this.filterClients();
  }

  /**
   * Gestion de la pagination des clients
   */
  goToClientPage(page: number): void {
    if (page >= 1 && page <= this.clientsTotalPages) {
      this.clientsCurrentPage = page;
      this.filterClients();
    }
  }

  nextClientPage(): void {
    if (this.clientsCurrentPage < this.clientsTotalPages) {
      this.clientsCurrentPage++;
      this.filterClients();
    }
  }

  previousClientPage(): void {
    if (this.clientsCurrentPage > 1) {
      this.clientsCurrentPage--;
      this.filterClients();
    }
  }

  /**
   * Méthodes pour obtenir les pages de pagination
   */
  getClientPaginationPages(): number[] {
    const pages: number[] = [];
    const maxPagesToShow = 5;
    const half = Math.floor(maxPagesToShow / 2);

    let start = Math.max(1, this.clientsCurrentPage - half);
    let end = Math.min(this.clientsTotalPages, start + maxPagesToShow - 1);

    if (end - start + 1 < maxPagesToShow) {
      start = Math.max(1, end - maxPagesToShow + 1);
    }

    for (let i = start; i <= end; i++) {
      pages.push(i);
    }

    return pages;
  }

  /**
   * Obtenir la liste des quartiers uniques des clients
   */
  getUniqueClientNeighborhoods(): string[] {
    // Essayer d'abord depuis les clients actifs
    let clientNeighborhoods: string[] = [];
    if (this.activeClients && this.activeClients.length > 0) {
      const clientsArray = Array.isArray(this.activeClients)
        ? this.activeClients
        : [];
      clientNeighborhoods = clientsArray
        .map((client) => client.address?.neighborhood)
        .filter(
          (neighborhood, index, self) =>
            neighborhood &&
            neighborhood.trim() !== "" &&
            self.indexOf(neighborhood) === index,
        )
        .sort();
    }

    // Chantier "unifier la géographie" — l'ancien fallback listait TOUS les quartiers
    // d'Ouagadougou (OUAGA_DATA) dès qu'aucun client actif n'existait encore, quelle
    // que soit la ville réelle de l'agence — jamais une liste pertinente pour une
    // agence hors Ouagadougou. Liste vide (aucun résultat) est plus honnête ici que
    // des données inventées.
    return clientNeighborhoods;
  }

  /**
   * Obtenir la liste des villes uniques des clients
   */
  getUniqueClientCities(): string[] {
    // Essayer d'abord depuis les clients actifs
    let clientCities: string[] = [];
    if (this.activeClients && this.activeClients.length > 0) {
      const clientsArray = Array.isArray(this.activeClients)
        ? this.activeClients
        : [];
      clientCities = clientsArray
        .map((client) => client.address?.city)
        .filter(
          (city, index, self) =>
            city && city.trim() !== "" && self.indexOf(city) === index,
        )
        .sort();
    }

    // Si aucune ville trouvée dans les clients, utiliser "Ouagadougou" par défaut
    if (clientCities.length === 0) {
      clientCities = ["Ouagadougou"];
    }

    return clientCities;
  }

  /**
   * Méthodes sécurisées pour les ngFor - supprimer les doublons
   */

  /**
   * S'assurer que tabs est toujours un tableau
   */
  getTabs(): any[] {
    return Array.isArray(this.tabs) ? this.tabs : [];
  }

  /**
   * S'assurer que dayCollectes est toujours un tableau
   */
  getDayCollectes(): any[] {
    return Array.isArray(this.dayCollectes) ? this.dayCollectes : [];
  }

  /**
   * S'assurer que agencyReports est toujours un tableau
   */
  getAgencyReports(): any[] {
    return Array.isArray(this.agencyReports) ? this.agencyReports : [];
  }

  /**
   * S'assurer que connectedUserMessages est toujours un tableau
   */
  getConnectedUserMessages(): any[] {
    return Array.isArray(this.connectedUserMessages)
      ? this.connectedUserMessages
      : [];
  }

  /**
   * S'assurer que receivedMessages est toujours un tableau
   */
  getReceivedMessages(): any[] {
    return Array.isArray(this.receivedMessages) ? this.receivedMessages : [];
  }

  /**
   * Bascule l'affichage de la section de recherche des clients
   */
  toggleClientsSearch(): void {
    this.showClientsSearch = !this.showClientsSearch;

    if (!this.showClientsSearch) {
      this.resetClientFilters();
    }
  }

  //chargement des signalements — Prompt 06 : lit désormais le modèle Signalement
  // unifié (les deux origines, filtrable par origine/statut côté serveur) au
  // lieu de l'ancienne route Collecte-only (`getAgencyReports$`, conservée mais
  // plus appelée ici).
  loadAgencyReports(currentUser: any): void {
    if (currentUser && currentUser.agencyId) {
      this.isLoadingReports = true;
      this.agencyService
        .getAgencySignalements$({
          origine: this.origineFilter !== "all" ? this.origineFilter : undefined,
          status: this.incidentsFilter !== "all" ? this.incidentsFilter : undefined,
        })
        .subscribe({
        next: (reports: any) => {
          // La sévérité n'est pas un filtre serveur sur cet endpoint — appliqué
          // ici, côté client, sur le résultat déjà filtré par origine/statut.
          this.agencyReports = this.severityFilter === "all"
            ? reports
            : reports.filter((r: Incident) => (r.severity || "").toLowerCase() === this.severityFilter);
          console.log("Signalements chargés >>>>>> :", this.agencyReports);
          // Mise à jour du badge des Signalements
          const SignalementsTab = this.tabs.find((tab) => tab.id === "reports");
          if (SignalementsTab) {
            SignalementsTab.badge = this.statistics.pendingSignalements;
            this.cdr.detectChanges();
          }
          const repportTab = this.tabs.find((tab) => tab.id === "reports");
          if (repportTab) {
            repportTab.badge = this.statistics.pendingSignalements;
            this.cdr.detectChanges();
          }
          this.isLoadingReports = false;
        },
        error: (error) => {
          console.error("Erreur lors du chargement des signalements :", error);
          this.notificationService.showError(
            "Erreur",
            "Impossible de charger les signalements. Veuillez réessayer.",
          );
          this.isLoadingReports = false;
        },
      });
    } else {
      console.warn("Aucun ID d'utilisateur courant disponible.");
    }
  }

  // Chargement des avis clients — agence dérivée du profil authentifié côté
  // serveur (jamais passée en paramètre ici), même principe que loadAgencyReports.
  loadAgencyRatings(page: number = 1): void {
    this.isLoadingRatings = true;
    this.agencyService.getAgencyRatings$({ page, pageSize: this.ratingsPageSize }).subscribe({
      next: (result) => {
        this.agencyRatings = result.items;
        this.ratingsTotal = result.total;
        this.ratingsPage = result.page;
        this.isLoadingRatings = false;
      },
      error: (error) => {
        console.error("Erreur lors du chargement des avis clients :", error);
        this.isLoadingRatings = false;
      },
    });
  }

  get ratingsTotalPages(): number {
    return Math.max(1, Math.ceil(this.ratingsTotal / this.ratingsPageSize));
  }

  changerPageRatings(page: number): void {
    if (page < 1 || page > this.ratingsTotalPages) return;
    this.loadAgencyRatings(page);
  }

  // ─── Demandes de collecte express (passage spontané, DemandeCollecte) ──
  // Modèle/service dédié, distinct des Signalements ci-dessus.
  demandesCollecte: DemandeCollecte[] = [];
  isLoadingDemandes = false;
  demandesFilter: 'pending' | 'accepted' | 'rejected' | 'all' = 'pending';
  processingDemandeId: string | null = null;

  loadDemandesCollecte(): void {
    const agencyId = this.currentUser?.agencyId;
    if (!agencyId) return;
    this.isLoadingDemandes = true;
    this.demandeCollecteService
      .listForAgency(agencyId, this.demandesFilter !== 'all' ? this.demandesFilter : undefined)
      .subscribe({
        next: (response) => {
          this.demandesCollecte = response?.data || [];
          const demandesTab = this.tabs.find((tab) => tab.id === 'demandes');
          if (demandesTab) {
            demandesTab.badge = this.demandesCollecte.filter((d) => d.status === 'pending').length;
            this.cdr.detectChanges();
          }
          this.isLoadingDemandes = false;
        },
        error: (error) => {
          console.error("Erreur lors du chargement des demandes de collecte express :", error);
          this.notificationService.showError(
            "Erreur",
            "Impossible de charger les demandes de collecte express. Veuillez réessayer.",
          );
          this.isLoadingDemandes = false;
        },
      });
  }

  filterDemandesCollecte(): void {
    this.loadDemandesCollecte();
  }

  setDemandesFilter(filter: 'pending' | 'accepted' | 'rejected' | 'all'): void {
    if (this.demandesFilter === filter) return;
    this.demandesFilter = filter;
    this.filterDemandesCollecte();
  }

  acceptDemandeCollecte(demande: DemandeCollecte): void {
    if (this.processingDemandeId) return;
    this.processingDemandeId = demande._id;
    this.demandeCollecteService.accept(demande._id).subscribe({
      next: () => {
        this.notificationService.showSuccess("Demande acceptée", "La collecte a été planifiée pour le client");
        this.processingDemandeId = null;
        this.loadDemandesCollecte();
      },
      error: (error) => {
        console.error("Erreur lors de l'acceptation de la demande :", error);
        this.notificationService.showError(
          "Erreur",
          error?.error?.error?.message || "Impossible d'accepter cette demande",
        );
        this.processingDemandeId = null;
      },
    });
  }

  async rejectDemandeCollecte(demande: DemandeCollecte): Promise<void> {
    if (this.processingDemandeId) return;
    // Motif optionnel côté backend (voir services/demandeCollecte.js::rejectDemande,
    // `rejectionReason || ''`) — le champ reste confirmable vide.
    const rejectionReason = await this.confirmDialog.confirmWithInput({
      title: 'Refuser cette demande ?',
      message: 'Vous pouvez indiquer un motif de refus, il sera communiqué au client.',
      variant: 'danger',
      confirmLabel: 'Refuser',
      inputField: { placeholder: 'Motif du refus (optionnel)' },
    });
    if (rejectionReason === null) return;
    this.processingDemandeId = demande._id;
    this.demandeCollecteService.reject(demande._id, rejectionReason).subscribe({
      next: () => {
        this.notificationService.showSuccess("Demande refusée", "Le client a été notifié");
        this.processingDemandeId = null;
        this.loadDemandesCollecte();
      },
      error: (error) => {
        console.error("Erreur lors du refus de la demande :", error);
        this.notificationService.showError(
          "Erreur",
          error?.error?.error?.message || "Impossible de refuser cette demande",
        );
        this.processingDemandeId = null;
      },
    });
  }

  // ─── Demande express acceptée : assigner une équipe, puis créer le planning
  // de suivi — deux actions séparées (voir services/demandeCollecte.js pour le
  // détail : la Collecte existe déjà depuis l'acceptation, jamais de doublon).
  showDemandeTeamPicker = false;
  demandeTeamPickerTarget: DemandeCollecte | null = null;
  demandeTeams: any[] = [];
  selectedDemandeTeamId = '';
  isLoadingDemandeTeams = false;

  openDemandeTeamPicker(demande: DemandeCollecte): void {
    this.demandeTeamPickerTarget = demande;
    this.selectedDemandeTeamId = demande.collecteId?.executedByTeamId?._id ?? '';
    this.showDemandeTeamPicker = true;
    this.demandeTeams = [];
    const agencyId = this.currentUser?.agencyId;
    if (!agencyId) return;
    this.isLoadingDemandeTeams = true;
    this.agencyService.getTeamsV2$(agencyId).subscribe({
      next: (teams) => {
        this.demandeTeams = teams || [];
        this.isLoadingDemandeTeams = false;
      },
      error: () => {
        this.demandeTeams = [];
        this.isLoadingDemandeTeams = false;
      },
    });
  }

  closeDemandeTeamPicker(): void {
    this.showDemandeTeamPicker = false;
    this.demandeTeamPickerTarget = null;
    this.selectedDemandeTeamId = '';
  }

  isDemandeTeamAvailable(team: any): boolean {
    return !team?.status || team.status === 'active';
  }

  getDemandeTeamStatusLabel(team: any): string {
    const labels: Record<string, string> = {
      inactive: 'Inactive',
      on_mission: 'En mission',
      maintenance: 'En maintenance',
    };
    return labels[team?.status] || 'Indisponible';
  }

  confirmAssignDemandeTeam(): void {
    if (!this.demandeTeamPickerTarget || !this.selectedDemandeTeamId) return;
    const demandeId = this.demandeTeamPickerTarget._id;
    this.processingDemandeId = demandeId;
    this.demandeCollecteService.assignTeam(demandeId, this.selectedDemandeTeamId).subscribe({
      next: () => {
        this.notificationService.showSuccess("Équipe assignée", "L'équipe a été notifiée");
        this.processingDemandeId = null;
        this.closeDemandeTeamPicker();
        this.loadDemandesCollecte();
      },
      error: (error) => {
        console.error("Erreur lors de l'assignation de l'équipe :", error);
        this.notificationService.showError(
          "Erreur",
          error?.error?.error?.message || "Impossible d'assigner cette équipe",
        );
        this.processingDemandeId = null;
      },
    });
  }

  createFollowUpPlanning(demande: DemandeCollecte): void {
    if (this.processingDemandeId) return;
    this.processingDemandeId = demande._id;
    this.demandeCollecteService.createPlanning(demande._id).subscribe({
      next: () => {
        this.notificationService.showSuccess("Planning créé", "Le planning de suivi a été créé et le client notifié");
        this.processingDemandeId = null;
        this.loadDemandesCollecte();
      },
      error: (error) => {
        console.error("Erreur lors de la création du planning de suivi :", error);
        this.notificationService.showError(
          "Erreur",
          error?.error?.error?.message || "Impossible de créer le planning de suivi",
        );
        this.processingDemandeId = null;
      },
    });
  }

  //recuperations des statistiques de l'agence
  loadAgencyStatistics(currentUser: any): void {
    if (currentUser && currentUser.agencyId) {
      this.isLoadingStatistics = true;
      const agencyId = currentUser.agencyId;
      this.agencyService.getAgencyStats$(agencyId, {
        period: this.collectesKpiPeriod,
        zone: this.collectesKpiZone || undefined,
        wasteType: this.collectesKpiWasteType || undefined,
      }).subscribe({
        next: (statistics) => {
          if (!statistics.success) return;
          this.statistics = statistics.data;
          console.log("Statistiques de l'agence chargées :", this.statistics);
          this.isLoadingStatistics = false;
          this.cdr.detectChanges();
          console.log(" FIN loadAgencyStatistics - Succès");
        },
        error: (error) => {
          console.error(
            "Erreur lors du chargement des statistiques de l'agence :",
            error,
          );
          this.notificationService.showError(
            "Erreur",
            "Impossible de charger les statistiques de l'agence. Veuillez réessayer.",
          );
          this.isLoadingStatistics = false;
          console.log("🏁 FIN loadAgencyStatistics - Échec");
        },
      });
    } else {
      console.warn(" ID d'agence non disponible dans l'utilisateur courant.");
    }
  }

  // Helper pour récupérer le statut d'abonnement — `c.subscriptionHistory`
  // n'existe PAS sur le DTO réel renvoyé par GET /agency_employees/:agencyId/clients
  // (services/agencyEmployee.js::getClientsByAgency ne sélectionne jamais ce
  // champ, qui n'existe même pas sur le modèle User backend) : ce champ était
  // toujours `undefined`, donc `activeClients` était TOUJOURS vide ("0 clients"
  // partout où ce chiffre est affiché), quel que soit le nombre réel de clients
  // actifs. Le seul champ réel indiquant si un client est à jour est
  // `c.eligibility.eligible` (renvoyé par ce même endpoint, calculé par
  // services/eligibility.service.js::checkClientEligibility — contrat actif OU
  // abonnement actif non expiré), déjà la source de vérité utilisée ailleurs
  // dans l'app pour cette notion. Pas d'équivalent "pending" dans ce modèle
  // (binaire éligible/non éligible) : reste `undefined` comme avant pour ce cas.
  getClientSubscriptionStatus(c: any): string | undefined {
    return c.eligibility?.eligible === true ? "active" : undefined;
  }

  clientNbrs!: number;

  loadClients(): void {
    console.log("[loadClients] called, agency:", this.agency);
    if (!this.agency || !this.agency?.agencyId) return;

    this.isLoadingClients = true;
    this.clientService.getClientsByAgency(this.agency.agencyId).subscribe({
      next: (clients: any) => {
        console.log(
          "[loadClients] clients number:",
          this.activeClientNbrs,
          clients?.data?.length || 0,
        );
        console.log("ALL Agency_clients", clients);

        const clientsData = Array.isArray(clients?.data) ? clients.data : [];
        this.allAgencyClients = clientsData;

        this.activeClients = clientsData.filter(
          (c: any) => this.getClientSubscriptionStatus(c) === "active",
        );
        this.filteredActiveClients = [...this.activeClients];
        this.pendingClients = clientsData.filter(
          (c: any) => this.getClientSubscriptionStatus(c) === "pending",
        );
        console.log(
          "[loadClients] active:",
          this.activeClients,
          "pending:",
          this.pendingClients,
        );

        if (clients && clientsData.length > 0) {
          this.clientNbrs = clientsData.length;

          if (this.activeClients) {
            this.activeClientNbrs = this.activeClients.length;

            const clientsTab = this.tabs.find((tab) => tab.label === "Clients");
            if (clientsTab) {
              clientsTab.badge = this.clientNbrs;
              console.log("badge >>", clientsTab.badge);
              console.log("activeClientNbrs >>", this.activeClientNbrs);
            } else {
              console.warn("L'onglet 'Clients' n'a pas été trouvé.");
            }
          }
        } else {
          // Aucun client trouvé
          this.clientNbrs = 0;
          this.activeClientNbrs = 0;
          this.activeClients = [];
          this.filteredActiveClients = [];
          this.pendingClients = [];
        }
        this.isLoadingClients = false;

        // Initialiser le filtrage avec les nouveaux clients chargés
        this.filterClients();
      },
      error: (err) => {
        console.error("[loadClients] error:", err);
        this.activeClients = [];
        this.filteredActiveClients = [];
        this.pendingClients = [];
        this.allAgencyClients = [];
        this.isLoadingClients = false;
      },
    });
  }

  loadReports(): void {
    this.reports = [
      {
        _id: "1",
        clientId: "client1",
        clientName: "Marie Dupont",
        type: "missed_collection",
        description: "La collecte n'a pas eu lieu à l'heure prévue",
        comment: "La collecte n'a pas eu lieu à l'heure prévue",
        date: new Date(),
        status: "open",
        severity: "medium",
        createdAt: new Date(),
        assignedTo: undefined,
      },
    ];
    this.filteredReports = [...this.reports];
  }

  // Utility methods
  /**
   * "En tournée" — auparavant `this.employees.filter(e => e.role === 'collector' &&
   * e.isActive)`, TOUJOURS égal à 0 : `this.employees` n'est jamais alimenté nulle part
   * dans ce composant (seule sa déclaration `= []` existe, aucune affectation réelle —
   * vérifié par recherche exhaustive). Cette section était donc, comme d'autres dans
   * cette appli, non câblée à une vraie source de données.
   *
   * Recalculé désormais depuis les VRAIS plannings déjà chargés (`this.schedules`,
   * `loadPlannings()`) : un employé est "en tournée" s'il est membre d'une équipe
   * assignée à un planning dont le statut réel est `'en_cours'` (voir
   * models/planning.js enum, même valeur que le badge "En cours" affiché dans l'onglet
   * Plannings). Un même employé sur plusieurs plannings en cours n'est compté qu'une fois.
   */
  getActiveCollectorsToday(): number {
    const idsEnTournee = new Set<string>();
    this.schedules
      .filter((s) => s.status === "en_cours")
      .forEach((s) => {
        this._resolveTeamMemberIds(s.teamIds, this.schedulesTeams).forEach((id) =>
          idsEnTournee.add(id),
        );
      });
    return idsEnTournee.size;
  }

  /**
   * `equipeIds` du planning (devenu `teamIds` après mapping, voir loadPlannings()) n'est
   * peuplé qu'avec `name code status` par le backend (services/planning.js::getPlanningsV2)
   * — jamais `members`. Toujours re-résoudre l'équipe COMPLÈTE via `schedulesTeams`
   * (chargées séparément, `members` bien présent — champ embarqué du schéma TeamV2, pas
   * une référence, donc renvoyé par défaut), jamais faire confiance à l'objet équipe
   * partiellement peuplé du planning lui-même.
   */
  private _resolveTeamMemberIds(teamIds: any[], teams: any[]): string[] {
    if (!Array.isArray(teamIds) || !teamIds.length) return [];
    const ids: string[] = [];
    teamIds.forEach((e: any) => {
      const teamId = typeof e === "string" ? e : e?._id;
      const team = teams.find((t: any) => t._id === teamId);
      const members = Array.isArray(team?.members) ? team.members : [];
      members.forEach((m: any) => {
        const userId = typeof m?.userId === "object" ? m.userId?._id : m?.userId;
        if (userId) ids.push(String(userId));
      });
    });
    return ids;
  }

  getCollectionRate(): number {
    return Math.round(
      (this.statistics.completedCollections /
        this.statistics.todayCollections) *
      100,
    );
  }

  getStars(rating: number): number[] {
    if (!rating || rating < 0) {
      return [];
    }
    return new Array(Math.floor(rating)).fill(0);
  }

  getStatusText(status: CollectionStatus | string): string {
    // Clés en minuscules : le backend et les templates mélangent la casse
    // ('Collected' vs 'collected'), on normalise avant la recherche.
    const statusTexts: Record<string, string> = {
      scheduled: "Programmée",
      in_progress: "En cours",
      completed: "Terminée",
      missed: "Manquée",
      cancelled: "Annulée",
      reported: "Signalée",
      collected: "Collectée",
    };
    return statusTexts[(status || "").toLowerCase()] || status;
  }

  // Une Collecte V1 a un collectorId individuel ; une Collecte issue d'un Planning V2
  // n'en a jamais (assignation par équipe) — l'équipe exécutante se trouve alors sur
  // le Planning d'origine (collecte.code, malgré le nom — voir BACKEND_ARCHITECTURE.md
  // §3.4), peuplée par services/collecte.service.js::AgencyCollectes jusqu'à equipeIds.name.
  getCollecteAssigneeText(collecte: any): string {
    if (collecte?.collectorId?.firstName) {
      return `${collecte.collectorId.firstName} ${collecte.collectorId.lastName ?? ''}`.trim();
    }
    const equipes = collecte?.code?.equipeIds;
    if (Array.isArray(equipes) && equipes.length) {
      return equipes.map((e: any) => e?.name).filter(Boolean).join(', ') || '—';
    }
    return '—';
  }

  getClientName(clientId: string): string {
    const client = this.clients.find((c) => c.id === clientId);
    return client ? client.name : "Client inconnu";
  }

  getWasteTypeName(wasteType: any): string {
    return wasteType?.name || "Type inconnu";
  }
  getCollectorName(id: string): string {
    const collector = this.collectors.find((c) => c._id === id);
    return collector
      ? `${collector.firstName} ${collector.lastName}`
      : "Inconnu";
  }


  getZoneName(schedule: any): string {
    if (!schedule) return 'Zone inconnue';
    return schedule.zone || schedule.quartier || schedule.secteur || schedule.ville
      || schedule.libelle || 'Zone inconnue';
  }

  getSubscriptionStatusText(status: string): string {
    const statusTexts = {
      active: "Actif",
      suspended: "Suspendu",
      cancelled: "Résilié",
    };
    return statusTexts[status as keyof typeof statusTexts] || status;
  }

  getReportTypeText(type: string): string {
    const typeTexts = {
      missed_collection: "Collecte manquée",
      incomplete_collection: "Collecte incomplète",
      damage: "Dommage",
      complaint: "Réclamation",
    };
    return typeTexts[type as keyof typeof typeTexts] || type;
  }

  getReportStatusText(status: string): string {
    const statusTexts = {
      open: "Ouvert",
      in_progress: "enregistré",
      resolved: "Résolu",
    };
    return statusTexts[status as keyof typeof statusTexts] || status;
  }

  getCurrentWeekText(): string {
    const startOfWeek = new Date(this.currentWeek);
    startOfWeek.setDate(
      this.currentWeek.getDate() - this.currentWeek.getDay() + 1,
    );
    const endOfWeek = new Date(startOfWeek);
    endOfWeek.setDate(startOfWeek.getDate() + 6);

    return `${startOfWeek.toLocaleDateString("fr-FR", {
      day: "numeric",
      month: "short",
    })} - ${endOfWeek.toLocaleDateString("fr-FR", {
      day: "numeric",
      month: "short",
    })}`;
  }

  // getSchedulesForDay(dayIndex: number): any[] {
  //   return this.schedules.filter(s => s.dayOfWeek === dayIndex + 1);
  // }
  // getSchedulesForDay(dayIndex: number): any[] {
  //   const startOfWeek = new Date(this.currentWeek);
  //   startOfWeek.setDate(
  //     this.currentWeek.getDate() - this.currentWeek.getDay() + 1
  //   ); // Lundi
  //   const targetDate = new Date(startOfWeek);
  //   targetDate.setDate(startOfWeek.getDate() + dayIndex);

  //   return this.plannings.filter((schedule) => {
  //     const scheduleDate = new Date(schedule.date);
  //     return (
  //       scheduleDate.toDateString() === targetDate.toDateString() &&
  //       schedule.dayOfWeek === dayIndex + 1
  //     );
  //   });
  // }

  getSchedulesForDay(dayIndex: number): any[] {
    if (!Array.isArray(this.schedules)) {
      console.log(
        "getSchedulesForDay: schedules n'est pas un tableau",
        this.schedules,
      );
      return [];
    }

    const startOfWeek = new Date(this.currentWeek);
    const day = this.currentWeek.getDay();
    const diff = this.currentWeek.getDate() - day + (day === 0 ? -6 : 1);
    startOfWeek.setDate(diff);
    startOfWeek.setHours(0, 0, 0, 0);

    const targetDate = new Date(startOfWeek);
    targetDate.setDate(startOfWeek.getDate() + dayIndex);

    // console.log(
    //   `Recherche plannings pour le jour ${dayIndex} (${targetDate.toLocaleDateString()})`,
    // );
    // console.log("Nombre total de plannings:", this.schedules.length);

    const filteredSchedules = this.schedules.filter((schedule) => {
      if (!schedule.date) return false;
      // Extraire YYYY-MM-DD depuis une date ISO ou une date simple
      const rawDate: string = schedule.date;
      const datePart = rawDate.includes('T') ? rawDate.split('T')[0] : rawDate;
      const scheduleDate = new Date(datePart + 'T00:00:00');
      scheduleDate.setHours(0, 0, 0, 0);
      return scheduleDate.getTime() === targetDate.getTime();
    });

    // console.log(
    //   `Plannings trouvés pour le jour ${dayIndex}:`,
    //   filteredSchedules,
    // );
    return filteredSchedules;
  }

  /**
   * Vérifie si un planning est nouveau (créé dans les dernières 24h)
   */
  isNewSchedule(schedule: any): boolean {
    if (!schedule.createdAt) return false;
    const now = new Date();
    const createdAt = new Date(schedule.createdAt);
    const diffInHours =
      (now.getTime() - createdAt.getTime()) / (1000 * 60 * 60);
    return diffInHours <= 24;
  }

  /**
   * Vérifie si un planning est en cours de chargement
   */
  isScheduleLoading(schedule: any): boolean {
    // Vous pouvez implémenter votre logique de chargement ici
    // Par exemple, si vous avez un tableau d'IDs en cours de traitement
    return this.loadingScheduleIds?.includes(schedule._id) || false;
  }

  // Propriété pour tracker les plannings en cours de chargement
  loadingScheduleIds: string[] = [];

  /**
   * Crée un nouveau planning pour un jour spécifique
   */
  createNewScheduleForDay(dayIndex: number): void {
    const targetDate = this.getDateForDay(dayIndex);
    const dateStr = this.formatDateForInput(targetDate);
    this.router.navigate(['/planning/create'], { queryParams: { date: dateStr } });
  }

  /**
   * Calcule la date pour un index de jour donné
   */
  getDateForDay(dayIndex: number): Date {
    const startOfWeek = new Date(this.currentWeek);
    const day = startOfWeek.getDay();
    const diff = startOfWeek.getDate() - day + (day === 0 ? -6 : 1);
    startOfWeek.setDate(diff);
    startOfWeek.setHours(0, 0, 0, 0);

    const targetDate = new Date(startOfWeek);
    targetDate.setDate(startOfWeek.getDate() + dayIndex);
    return targetDate;
  }

  /**
   * Vérifie si le jour à l'index donné correspond à aujourd'hui
   */
  isToday(dayIndex: number): boolean {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const dayDate = this.getDateForDay(dayIndex);
    dayDate.setHours(0, 0, 0, 0);
    return today.getTime() === dayDate.getTime();
  }

  /**
   * Obtient le nom du jour en français
   */
  getDayName(dayIndex: number): string {
    const dayNames = [
      "Lundi",
      "Mardi",
      "Mercredi",
      "Jeudi",
      "Vendredi",
      "Samedi",
      "Dimanche",
    ];
    return dayNames[dayIndex] || "";
  }

  /**
   * Formate la date pour affichage (ex: "14 Nov")
   */
  getFormattedDate(dayIndex: number): string {
    const targetDate = this.getDateForDay(dayIndex);
    const options: Intl.DateTimeFormatOptions = {
      day: "numeric",
      month: "short",
    };
    return targetDate.toLocaleDateString("fr-FR", options);
  }

  /**
   * Formate la date pour l'input HTML (YYYY-MM-DD)
   */
  formatDateForInput(date: Date): string {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
  }

  // Filter methods
  filterCollections(): void {
    this.filteredCollections = this.collections.filter((collection) => {
      const statusMatch =
        this.collectionsFilter === "all" ||
        collection.status === this.collectionsFilter;
      const zoneMatch =
        !this.selectedZone ||
        collection.address.neighborhood === this.selectedZone;
      return statusMatch && zoneMatch;
    });
    // Re-paginer les collectes journalières selon le filtre actif
    this.collectesCurrentPage = 1;
    this.applyCollectesPagination();
  }

  filterReports(): void {
    this.filteredReports = this.reports.filter((report) => {
      const statusMatch =
        this.reportsFilter === "all" || report.status === this.reportsFilter;
      const typeMatch =
        this.reportsTypeFilter === "all" ||
        report.type === this.reportsTypeFilter;
      return statusMatch && typeMatch;
    });
  }

  // ── "Localiser" (Suivi des Collectes en Temps Réel) ───────────────────────
  // Mini-carte Leaflet en lecture seule (même convention que profile.ts/
  // service-locations.ts) montrant le lieu de la collecte — serviceLocationId.address
  // en priorité (Phase 7, précis), repli sur clientId.address pour une Collecte créée
  // avant cette phase. Ni l'un ni l'autre : on informe plutôt que d'ouvrir une carte vide.
  showTrackingModal = false;
  trackingCollecte: any = null;
  private trackingMap?: L.Map;
  private readonly DEFAULT_MAP_CENTER: [number, number] = [12.3714, -1.5197];
  @ViewChild('trackingMapEl') set trackingMapEl(el: ElementRef<HTMLDivElement> | undefined) {
    if (el && !this.trackingMap) this._initTrackingMap(el.nativeElement);
  }

  private _resolveTrackingPosition(collecte: any): { lat: number; lng: number; label: string } | null {
    const lieu = collecte?.serviceLocationId?.address;
    if (typeof lieu?.latitude === 'number' && typeof lieu?.longitude === 'number') {
      return { lat: lieu.latitude, lng: lieu.longitude, label: collecte.serviceLocationId?.name || 'Lieu de service' };
    }
    const adresseClient = collecte?.clientId?.address;
    if (typeof adresseClient?.latitude === 'number' && typeof adresseClient?.longitude === 'number') {
      return { lat: adresseClient.latitude, lng: adresseClient.longitude, label: 'Domicile du client' };
    }
    return null;
  }

  trackCollection(collecte: any): void {
    if (!this._resolveTrackingPosition(collecte)) {
      this.notificationService.showInfo('Position indisponible', "Aucune position GPS n'est enregistrée pour ce client ou ce lieu de service.");
      return;
    }
    this.trackingCollecte = collecte;
    this.showTrackingModal = true;
  }

  closeTrackingModal(): void {
    this.showTrackingModal = false;
    this.trackingCollecte = null;
    this.trackingMap?.remove();
    this.trackingMap = undefined;
  }

  private _initTrackingMap(container: HTMLDivElement): void {
    const position = this._resolveTrackingPosition(this.trackingCollecte);
    const lat = position?.lat ?? this.DEFAULT_MAP_CENTER[0];
    const lng = position?.lng ?? this.DEFAULT_MAP_CENTER[1];

    this.trackingMap = L.map(container, { center: [lat, lng], zoom: 15, zoomControl: true });
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '© OpenStreetMap', maxZoom: 19,
    }).addTo(this.trackingMap);

    const pinIcon = L.icon({
      iconUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-icon.png',
      iconRetinaUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-icon-2x.png',
      shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-shadow.png',
      iconSize: [25, 41],
      iconAnchor: [12, 41],
      popupAnchor: [1, -34],
      shadowSize: [41, 41],
    });
    const client = this.trackingCollecte?.clientId;
    const nomClient = client?.firstName ? `${client.firstName} ${client.lastName}` : 'Client';
    L.marker([lat, lng], { icon: pinIcon }).addTo(this.trackingMap)
      .bindPopup(`<strong>${nomClient}</strong><br>${position?.label ?? ''}`)
      .openPopup();

    setTimeout(() => this.trackingMap?.invalidateSize(), 200);
  }

  // Action methods

  contactClient(clientId: string): void {
    // No need to call notificationService.showInfo here, as it's already handled in the template
  }

  // deleteEmployee(employeeId: string): void {
  //   if (confirm('Êtes-vous sûr de vouloir supprimer cet employé ?')) {
  //     this.employees = this.employees.filter(e => e.id !== employeeId);

  //   }
  // }

  // Zone Side
  editZone(zoneId: string): void {
    const zone = this.serviceZones.find((z) => z.id === zoneId);
    if (zone) {
      // Charger les données dans le reactive form
      this.zoneForm.patchValue({
        id: zone.id,
        name: zone.name,
        description: zone.description,
        cities: zone.cities,
        neighborhoods: zone.neighborhoods,
        isActive: zone.isActive,
      });
      this.citiesInput = zone.cities.join(", ");
      this.neighborhoodsInput = zone.neighborhoods.join(", ");
      this.editingZone = true;
      this.showZoneModal = true;
    }
  }

  async deleteZone(zoneId: string): Promise<void> {
    const ok = await this.confirmDialog.confirm({
      title: 'Supprimer cette zone ?',
      message: 'Êtes-vous sûr de vouloir supprimer cette zone ?',
      variant: 'danger',
      confirmLabel: 'Supprimer',
    });
    if (!ok) return;
    this.serviceZones = this.serviceZones.filter((z) => z.id !== zoneId);
    // No need to call notificationService.showSuccess here, as it's already handled in the template
  }

  async deleteSchedule(scheduleId: string): Promise<void> {
    const ok = await this.confirmDialog.confirm({
      title: 'Supprimer ce planning ?',
      message: 'Êtes-vous sûr de vouloir supprimer ce planning ?',
      variant: 'danger',
      confirmLabel: 'Supprimer',
    });
    if (!ok) return;
    // this.schedules = this.schedules.filter(s => s.id !== scheduleId);
    // No need to call notificationService.showSuccess here, as it's already handled in the template
  }
  selectedClient: any = null;
  showClientDetailsModal: boolean = false;
  // Phase 10 (réactivation du drawer, enrichi des lieux de service du client — multi-lieux).
  selectedClientLocations: ServiceLocation[] = [];
  isLoadingSelectedClientLocations = false;
  /** Nombre de souscriptions ACTUELLES du client auprès de cette agence — un par lieu
   * (Modèle C), pas le nombre brut d'enregistrements historiques (renouvellements inclus). */
  selectedClientSubscriptionsCount = 0;

  viewClientCollecteHistory(clientId: string): void {
    this.router.navigate(['/dashboard/agency/clients', clientId, 'historique']);
  }

  viewClientDetails(clientId: string): void {
    this.notificationService.showInfo(
      "Détails",
      "Récupération des détails du client...",
    );

    this.selectedClientLocations = [];
    this.selectedClientSubscriptionsCount = 0;
    this.adminService.getUserById(clientId).subscribe({
      next: (client: any) => {
        this.selectedClient = client?.user;
        console.log("voici les details du client:", client);
        this.showClientDetailsModal = true;

        this.isLoadingSelectedClientLocations = true;
        this.serviceLocationService.listByClient$(clientId).subscribe({
          next: ({ data }) => {
            this.selectedClientLocations = data;
            this.isLoadingSelectedClientLocations = false;
          },
          error: () => {
            this.selectedClientLocations = [];
            this.isLoadingSelectedClientLocations = false;
          },
        });

        // Fusion Subscription -> Contrat
        const agencyId = this.agency?.agencyId;
        this.agencyService.getContratsClient(clientId).subscribe({
          next: (subs: any[]) => {
            const scoped = (subs || []).filter(
              (s) => !agencyId || s.agencyId?._id === agencyId || s.agencyId === agencyId,
            );
            // Un contrat par lieu (le plus récent) — même convention que
            // subscription.ts::subscriptionsToDisplay, pas le total brut de l'historique.
            const byLieu = new Map<string, any>();
            for (const s of scoped) {
              const lieu = s.serviceLocationId;
              const key = lieu ? (typeof lieu === 'object' ? lieu._id : lieu) : 'compte-entier';
              const current = byLieu.get(key);
              if (!current || new Date(s.endDate || 0).getTime() > new Date(current.endDate || 0).getTime()) {
                byLieu.set(key, s);
              }
            }
            this.selectedClientSubscriptionsCount = byLieu.size;
          },
          error: () => {
            this.selectedClientSubscriptionsCount = 0;
          },
        });
      },
      error: (err: any) => {

        this.notificationService.showInfo(
          "Info",
          "Impossible de récupérer les détails du client.",
        );
      },
    });
  }
  suspendClient(clientId: string): void {
    const client = this.clients.find((c) => c.id === clientId);
    if (client) {
      client.subscriptionStatus = "suspended";
      // No need to call notificationService.showSuccess here, as it's already handled in the template
      this.notificationService.showSuccess(
        "Client suspendu",
        "Le client a bien été suspendu.",
      );
    }
  }

  deleteClient(): void {
    // Ajoute la logique de suppression ici (API ou local)
    // ...
    this.notificationService.showSuccess("Désole", "Suppression non autorisée");
  }

  resolveReport(reportId: string): void {
    const report = this.reports.find((r) => r._id === reportId);
    if (report) {
      report.status = "resolved";
      this.filterReports();
      // No need to call notificationService.showSuccess here, as it's already handled in the template
    }
  }

  contactReportClient(clientId: string): void {
    this.contactClient(clientId);
  }

  previousWeek(): void {
    this.currentWeek.setDate(this.currentWeek.getDate() - 7);
  }

  nextWeek(): void {
    this.currentWeek.setDate(this.currentWeek.getDate() + 7);
  }

  updateAnalytics(): void {
    // No need to call notificationService.showInfo here, as it's already handled in the template
  }

  /**
   * Convertit les messages techniques du backend en messages conviviaux pour l'utilisateur
   */
  private getFriendlyMessage(raw: string, isSuccess: boolean = false): string {
    if (!raw) {
      return isSuccess
        ? "Votre compte a été créé avec succès. Vous pouvez maintenant vous connecter."
        : "Une erreur est survenue. Veuillez réessayer.";
    }
    const map: { [key: string]: string } = {
      "Email already exists": "Cette adresse email est déjà utilisée.",
      "Invalid email or password": "Email ou mot de passe invalide.",
      "User created successfully":
        "Votre compte a été créé avec succès. Vous pouvez maintenant vous connecter.",
      "Missing required fields":
        "Veuillez remplir tous les champs obligatoires.",
      "Password too short": "Le mot de passe est trop court.",
      "Invalid phone number": "Le numéro de téléphone est invalide.",
      // Ajoute d'autres correspondances ici si besoin
    };
    if (map[raw]) return map[raw];
    for (const key in map) {
      if (raw.toLowerCase().includes(key.toLowerCase())) return map[key];
    }
    return isSuccess
      ? "Votre compte a été créé avec succès. Vous pouvez maintenant vous connecter."
      : raw;
  }

  //creation ou modification d un tarif
  addTariff(): void {
    if (this.isLoading) return;
    if (this.tariffForm.valid) {
      // Vérifier si on est en mode modification ou création
      if (
        this.isEditingTariff &&
        this.tariffToUpdate &&
        this.tariffToUpdate._id
      ) {
        // Mode modification - utiliser updateTariff
        this.isLoading = true;
        this.updateTariff(this.tariffToUpdate._id);
        return;
      }

      // Mode création - continuer avec la logique normale
      const formValue = this.tariffForm.value;
      const agencyId = this.currentUser?.agencyId;
      const tarif: Tarif = {
        agencyId: agencyId || "",
        planType: formValue.type,
        price: formValue.price,
        description: formValue.description,
        numberOfPasses: formValue.nbPassages,
        wasteTypes: formValue.wasteTypes,
        collectionFrequency: formValue.collectionFrequency || null,
        createdAt: new Date(),
        updatedAt: new Date(),
        feePayer: formValue.feePayer || "AGENCE",
        // Un seul tarif actif par type : si un autre tarif du même planType est
        // déjà actif pour cette agence, le backend le désactive automatiquement
        // (services/pricingAgency.js::createPricing).
        status: formValue.activateNow ? "active" : "inactive",
      };
      console.log("[DEBUG] Tarif:", tarif);
      this.isLoading = true;
      this.agencyService.addTariff(tarif).subscribe({
        next: (response: any) => {
          this.isLoading = false;
          console.log("[DEBUG] Réponse ajout tarif:", response);

          const isSuccess =
            response?.success ||
            response?.status === "success" ||
            (typeof response?.message === "string" &&
              (response.message.toLowerCase().includes("succès") ||
                response.message.toLowerCase().includes("réussi"))) ||
            !!response;

          if (isSuccess) {
            if (response) {
              this.notificationService.showSuccess(
                "Le tarif a été ajouté avec succès !",
                "vous pouvez désormais le consulter dans la liste des tarifs, disponible dans la section Zones",
              );

              // Fermer le modal et nettoyer l'état
              this.closeZoneModal();
              this.loadTariffs();
            } else {
              const errorMsg = this.getFriendlyMessage(
                response?.message || response?.error || "",
                false,
              );
              this.notificationService.showError(
                "Erreur lors de l’ajout du tarif",
                errorMsg,
              );
            }
          }
        },
        error: (error) => {
          this.isLoading = false;
          const errorMsg = this.getFriendlyMessage(
            error?.error?.message || error?.error || "",
            false,
          );
          this.notificationService.showError(
            "Erreur lors de l’ajout du tarif",
            errorMsg,
          );
        },
      });
    }
  }
  // recuperations des tarifs liee a une agences
  tariffs: Tarif[] = [];
  loadTariffs(): void {
    this.isLoadingTariffs = true;
    const agencyId = this.currentUser?.agencyId;

    console.log("[DEBUG] LoadTariffs - currentUser:", this.currentUser);
    console.log("[DEBUG] LoadTariffs - agencyId utilisé:", agencyId);

    if (!agencyId) {
      console.error("[DEBUG] Aucun agencyId trouvé pour charger les tarifs");
      this.isLoadingTariffs = false;
      return;
    }

    this.agencyService.getAgencyAllTarifs$(agencyId).subscribe({
      next: (response: any) => {
        this.tariffs = response.data;
        console.log("Tarifs récupérés dans dashboard :", this.tariffs);

        // Debug: afficher la structure de chaque tarif pour vérifier les IDs
        if (this.tariffs && this.tariffs.length > 0) {
          console.log("Structure du premier tarif:", this.tariffs[0]);
          console.log("Clés disponibles:", Object.keys(this.tariffs[0]));
          console.log("agencyId du premier tarif:", this.tariffs[0].agencyId);
          console.log("_id du premier tarif:", this.tariffs[0]._id);
        }

        // Mettre à jour le badge des tarifs
        // const tariffsTab = this.tabs.find((tab) => tab.id === "schedules"); // Tariffs tab doesn't exist, using schedules instead
        // if (tariffsTab) {
        //   tariffsTab.badge = this.tariffs.length;
        // }

        this.isLoadingTariffs = false;
      },
      error: (error) => {
        console.error("[DEBUG] Erreur lors du chargement des tarifs :", error);
        this.isLoadingTariffs = false;
      },
    });
  }

  /** Organise tariffs par type (STANDARD/PREMIUM/ENTREPRISE, dans cet ordre)
   * pour que l'agence voie clairement, par type, quel tarif est actuellement
   * publié — même logique que zonesByCity (agency-details.ts). */
  private static readonly TARIFF_TYPE_ORDER = ['standard', 'premium', 'enterprise'];

  get tariffsByType(): { planType: string; tariffs: Tarif[] }[] {
    const groups = new Map<string, Tarif[]>();
    for (const tariff of this.tariffs) {
      const type = tariff.planType || 'standard';
      if (!groups.has(type)) groups.set(type, []);
      groups.get(type)!.push(tariff);
    }
    return Array.from(groups.entries())
      .sort(([a], [b]) => {
        const ia = AgencyDashboard.TARIFF_TYPE_ORDER.indexOf(a);
        const ib = AgencyDashboard.TARIFF_TYPE_ORDER.indexOf(b);
        return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
      })
      .map(([planType, tariffs]) => ({ planType, tariffs }));
  }

  // ── Activation / désactivation d'un tarif ───────────────────────────────────
  // Un seul tarif ACTIF par (agence, type) — garanti côté backend (index unique
  // partiel). Désactiver n'a pas besoin de confirmation (réversible en un clic,
  // sans effet de bord) ; activer en demande une quand un autre tarif du même
  // type est déjà actif, car cela le désactivera automatiquement.
  isTogglingTariffStatus = false;

  async requestActivateTariff(tariff: Tarif): Promise<void> {
    if (!tariff?._id) return;
    const activeSibling = this.tariffs.find(
      (t) => t.planType === tariff.planType && t.status === 'active' && t._id !== tariff._id,
    );
    if (!activeSibling) {
      // Aucun autre tarif actif de ce type — pas de bascule à annoncer, on active directement.
      this.activateTariff(tariff);
      return;
    }

    const activePrice = new Intl.NumberFormat('fr-FR').format(activeSibling.price ?? 0);
    const ok = await this.confirmDialog.confirm({
      title: 'Activer ce tarif ?',
      message: `Le tarif ${activeSibling.planType} actuellement actif de ${activePrice} FCFA sera automatiquement désactivé.`,
      detail: 'Un seul tarif peut être actif à la fois pour un même type.',
      variant: 'success',
      confirmLabel: 'Activer',
    });
    if (!ok) return;
    this.activateTariff(tariff);
  }

  private activateTariff(tariff: Tarif): void {
    if (!tariff._id || this.isTogglingTariffStatus) return;
    const agencyId = this.currentUser?.agencyId;
    if (!agencyId) return;

    this.isTogglingTariffStatus = true;
    this.agencyService.activateTariff$(tariff._id, agencyId).subscribe({
      next: () => {
        this.isTogglingTariffStatus = false;
        this.notificationService.showSuccess('Tarif activé', 'Ce tarif est maintenant actif.');
        this.loadTariffs();
      },
      error: (error) => {
        this.isTogglingTariffStatus = false;
        this.notificationService.showError(
          'Erreur',
          error?.error?.message || "Impossible d'activer ce tarif pour le moment.",
        );
      },
    });
  }

  deactivateTariffNow(tariff: Tarif): void {
    if (!tariff._id || this.isTogglingTariffStatus) return;
    const agencyId = this.currentUser?.agencyId;
    if (!agencyId) return;

    this.isTogglingTariffStatus = true;
    this.agencyService.deactivateTariff$(tariff._id, agencyId).subscribe({
      next: () => {
        this.isTogglingTariffStatus = false;
        this.notificationService.showSuccess('Tarif désactivé', "Ce tarif n'est plus visible publiquement.");
        this.loadTariffs();
      },
      error: (error) => {
        this.isTogglingTariffStatus = false;
        this.notificationService.showError(
          'Erreur',
          error?.error?.message || "Impossible de désactiver ce tarif pour le moment.",
        );
      },
    });
  }

  //recupere les planning d une agence
  schedules: any[] = [];
  schedulesTeams: any[] = []; // équipes V2 pour résolution des noms

  // ── Vue tableau des plannings : KPI, recherche, filtre statut et pagination
  //    faits par le backend (GET /planning/stats → byStatus, GET /planning?page&search&planningStatus).
  readonly scheduleStatuses = [
    { value: 'planifie', label: 'Planifiés', icon: 'event', color: '#2563eb' },
    { value: 'en_cours', label: 'En cours', icon: 'autorenew', color: '#d97706' },
    { value: 'termine', label: 'Terminés', icon: 'task_alt', color: '#16a34a' },
    { value: 'annule', label: 'Annulés', icon: 'event_busy', color: '#dc2626' },
  ];
  schedulesSearch = '';
  schedulesStatusFilter = 'all';
  schedulesPage = 1;
  schedulesPerPage = 10;
  pagedSchedules: any[] = [];
  schedulesTotal = 0;
  schedulesTotalPages = 1;
  isLoadingSchedulesTable = false;
  scheduleStats: { totalPlannings: number; byStatus: Record<string, number> } | null = null;
  private _schedulesTableSub?: Subscription;
  private _schedulesSearchTimer?: ReturnType<typeof setTimeout>;

  getScheduleStatusText(status: string): string {
    const map: Record<string, string> = {
      brouillon: 'Brouillon', planifie: 'Planifié', en_cours: 'En cours', termine: 'Terminé', annule: 'Annulé',
    };
    return map[status] || status;
  }

  countSchedulesByStatus(status: string): number {
    return this.scheduleStats?.byStatus?.[status] ?? 0;
  }

  /** KPI par statut (agence entière, indépendants des filtres du tableau). */
  loadScheduleStats(): void {
    const agencyId = this.currentUser?.agencyId;
    if (!agencyId) return;
    this.agencyService.getPlanningStats$(agencyId).subscribe({
      next: (stats) => {
        this.scheduleStats = stats
          ? { totalPlannings: stats.totalPlannings ?? 0, byStatus: stats.byStatus ?? {} }
          : null;
        this.cdr.detectChanges();
      },
      error: () => { this.scheduleStats = null; },
    });
  }

  /** Page courante du tableau, filtrée et paginée par le backend. Une requête plus
   *  récente annule la précédente (pas de réponse obsolète affichée). */
  loadSchedulesTable(): void {
    const agencyId = this.currentUser?.agencyId;
    if (!agencyId) return;
    this._schedulesTableSub?.unsubscribe();
    this.isLoadingSchedulesTable = true;
    this._schedulesTableSub = this.agencyService.getPlanningsPage$(agencyId, {
      page: this.schedulesPage,
      pageSize: this.schedulesPerPage,
      planningStatus: this.schedulesStatusFilter,
      search: this.schedulesSearch,
    }).subscribe({
      next: ({ data, total, totalPages }) => {
        this.pagedSchedules = data.map((p: any) => this._mapPlanning(p, this.schedulesTeams));
        this.schedulesTotal = total;
        this.schedulesTotalPages = Math.max(1, totalPages);
        // Page devenue vide (ex. suppression de la dernière ligne) → page précédente.
        if (!data.length && this.schedulesPage > 1) {
          this.schedulesPage = this.schedulesTotalPages;
          this.loadSchedulesTable();
          return;
        }
        this.isLoadingSchedulesTable = false;
        this.cdr.detectChanges();
      },
      error: () => {
        this.isLoadingSchedulesTable = false;
        this.notificationService.showError('Erreur', 'Impossible de charger les plannings.');
      },
    });
  }

  getSchedulesPageNumbers(): number[] {
    const total = this.schedulesTotalPages;
    const max = 5;
    let start = Math.max(1, this.schedulesPage - Math.floor(max / 2));
    const end = Math.min(total, start + max - 1);
    if (end - start + 1 < max) start = Math.max(1, end - max + 1);
    const pages: number[] = [];
    for (let i = start; i <= end; i++) pages.push(i);
    return pages;
  }

  getSchedulesEndItem(): number {
    return Math.min(this.schedulesPage * this.schedulesPerPage, this.schedulesTotal);
  }

  goToSchedulesPage(page: number): void {
    if (page < 1 || page > this.schedulesTotalPages || page === this.schedulesPage) return;
    this.schedulesPage = page;
    this.loadSchedulesTable();
  }

  /** Filtre statut / taille de page : retour en page 1 et rechargement immédiat. */
  onSchedulesFilterChange(): void {
    this.schedulesPage = 1;
    this.loadSchedulesTable();
  }

  /** Saisie de recherche : rechargement après 300 ms sans frappe. */
  onSchedulesSearchInput(): void {
    clearTimeout(this._schedulesSearchTimer);
    this._schedulesSearchTimer = setTimeout(() => this.onSchedulesFilterChange(), 300);
  }

  toggleScheduleStatusFilter(status: string): void {
    this.schedulesStatusFilter = this.schedulesStatusFilter === status ? 'all' : status;
    this.onSchedulesFilterChange();
  }

  /** Zone affichée sous le libellé seulement si elle apporte une info distincte. */
  getScheduleSubtitle(schedule: any): string {
    const zone = (schedule?.zone || '').trim();
    return zone && zone !== (schedule?.libelle || '').trim() ? zone : '';
  }

  loadPlannings(): void {
    this.isLoadingSchedules = true;
    const agencyId = this.currentUser?.agencyId;

    if (!agencyId) {
      this.isLoadingSchedules = false;
      return;
    }

    // Chargement en parallèle : plannings V2 + équipes V2
    forkJoin([
      this.agencyService.getAllPlanningsV2$(agencyId),
      this.schedulesTeams.length
        ? of(this.schedulesTeams)
        : this.agencyService.getTeamsV2$(agencyId),
    ]).subscribe({
      next: ([plannings, teams]) => {
        if (teams.length) this.schedulesTeams = teams;

        this.schedules = plannings.map((p: any) => this._mapPlanning(p, teams));

        const schedulesTab = this.tabs.find(t => t.id === "schedules");
        if (schedulesTab) schedulesTab.badge = this.schedules.length;
        this.isLoadingSchedules = false;
        this.cdr.detectChanges();

        // Vue tableau + KPI : rechargés à chaque rafraîchissement des plannings
        // (ouverture d'onglet, création, modification, suppression…).
        this.loadSchedulesTable();
        this.loadScheduleStats();
      },
      error: () => { this.isLoadingSchedules = false; },
    });
  }

  /** Planning V2 brut (API) → forme affichée par le calendrier et le tableau. */
  private _mapPlanning(p: any, teams: any[]): any {
    return {
      _id: p._id,
      libelle: p.libelle || "",
      reference: p.reference || "",
      date: p.date || "",
      startTime: p.startTime || "08:00",
      endTime: p.endTime || "",
      status: p.planningStatus || p.status || "brouillon",
      type: p.type || "",
      zone: p.zone || p.quartier || p.secteur || p.ville
        || p.quartierId?.name || p.secteurId?.name || "",
      teamId: p.teamId || null,
      teamIds: Array.isArray(p.equipeIds) ? p.equipeIds : [],
      teamName: this._resolveTeamName(p, teams),
      collectors: [],
      createdAt: p.createdAt,
    };
  }

  private _resolveTeamName(p: any, teams: any[]): string {
    // Plannings de type zone/secteur/groupe : équipes dans equipeIds (peuplé par le backend)
    if (Array.isArray(p.equipeIds) && p.equipeIds.length) {
      return p.equipeIds
        .map((e: any) => (typeof e === "string" ? teams.find((t: any) => t._id === e)?.name : e?.name))
        .filter(Boolean)
        .join(", ");
    }
    // Champ legacy : teamId (ObjectId string ou objet peuplé)
    if (p.teamId) {
      if (typeof p.teamId === "object") return p.teamId?.name ?? "";
      const team = teams.find((t: any) => t._id === p.teamId);
      return team?.name ?? "";
    }
    return "";
  }


  // supprimer un planning
  async deletePlanning(schedulesId: string): Promise<void> {
    if (this.isDeleting) return;
    if (!schedulesId) {
      console.warn("Aucun ID de planning fourni.");
      this.notificationService.showWarning(
        "Attention",
        "ID de planning manquant",
      );
      return;
    }

    const ok = await this.confirmDialog.confirm({
      title: 'Supprimer ce planning ?',
      message: 'Êtes-vous sûr de vouloir supprimer ce planning ?',
      variant: 'danger',
      confirmLabel: 'Supprimer',
    });
    if (!ok) return;

    this.isDeleting = true;
    console.log("Suppression du planning:", schedulesId);

    this.agencyService.deletePlanning$(schedulesId).subscribe({
      next: () => {
        this.notificationService.showSuccess(
          "Succès",
          "Le planning a été supprimé avec succès.",
        );
        this.loadPlannings(); // Recharger la liste
        this.isDeleting = false;
      },
      error: (error) => {
        console.error(
          "Erreur complète lors de la suppression du planning:",
          error,
        );
        let errorMessage = "Impossible de supprimer le planning";

        // Gestion détaillée des erreurs du backend — `error.error.error.message`
        // en premier : forme renvoyée par deletePlanningV2 (ex. BUSINESS_RULE_
        // VIOLATION quand le planning n'est plus au statut 'brouillon'), migré
        // depuis l'ancien endpoint V1 qui renvoyait un `message` à plat.
        if (error.error?.error?.message) {
          errorMessage = error.error.error.message;
        } else if (error.error?.message) {
          errorMessage = error.error.message;
        } else if (typeof error.error?.error === 'string') {
          errorMessage = error.error.error;
        } else if (error.message) {
          errorMessage = error.message;
        }

        this.notificationService.showError(
          "Erreur de suppression",
          errorMessage,
        );
        this.isDeleting = false;
      },
    });
  }

  tariffToUpdate: Tarif | null = null;
  isEditingTariff: boolean = false; // Nouvelle propriété pour le mode édition
  //update un tarif via l api
  updateTariff(tariffId: string): void {
    // Vérifier que nous avons bien un tarif à modifier
    if (!this.tariffToUpdate || !this.tariffToUpdate._id) {
      this.notificationService.showError(
        "Erreur",
        "Aucun tarif sélectionné pour la modification",
      );
      return;
    }

    this.isLoading = true;

    // Récupérer les données du formulaire
    const formValue = this.tariffForm.value;

    // Utiliser directement l'ID du tarif stocké
    const actualTariffId = this.tariffToUpdate._id;

    const originalAgencyId = this.tariffToUpdate.agencyId;
    const fallbackAgencyId = this.currentUser?.agencyId || "";
    const finalAgencyId = originalAgencyId || fallbackAgencyId;

    const payload = {
      id: actualTariffId,
      agencyId: finalAgencyId,
      planType: formValue.type,
      price: formValue.price,
      description: formValue.description || "",
      numberOfPasses: formValue.nbPassages || 0,
      feePayer: formValue.feePayer || "AGENCE",
      wasteTypes: formValue.wasteTypes,
      collectionFrequency: formValue.collectionFrequency || null,
    };

    this.agencyService.updateTariff$(actualTariffId, payload).subscribe({
      next: (response: any) => {
        this.isLoading = false;

        if (response && response.success) {
          this.notificationService.showSuccess(
            "Modification réussie",
            response.message || "Le tarif a été modifié avec succès !",
          );

          // Recharger la liste des tarifs
          this.loadTariffs();

          // Fermer le modal de formulaire et réinitialiser l'état
          this.closeZoneModal();
        } else {
          const errorMsg =
            response?.message || "Erreur lors de la modification du tarif";
          this.notificationService.showError(
            "Erreur de modification",
            errorMsg,
          );
        }
      },
      error: (error) => {
        this.isLoading = false;

        let errorMessage = "Erreur lors de la modification du tarif";
        if (error.error && error.error.message) {
          errorMessage = error.error.message;
        } else if (error.message) {
          errorMessage = error.message;
        }

        this.notificationService.showError(
          "Erreur de modification",
          errorMessage,
        );
      },
    });
  }

  // supprimer un tarif
  deleteTariff(tariff: any): void {
    if (this.isDeleting) return;
    this.isDeleting = true;
    const tariffId = tariff._id;

    // IMPORTANT: Utiliser l'agencyId du tarif lui-même si disponible
    const originalAgencyId = tariff.agencyId;
    const fallbackAgencyId = this.currentUser?.agencyId || "";
    const finalAgencyId = originalAgencyId || fallbackAgencyId;

    console.log("[DEBUG] DeleteTariff - tariffId:", tariffId);
    console.log("[DEBUG] DeleteTariff - originalAgencyId:", originalAgencyId);
    console.log("[DEBUG] DeleteTariff - fallbackAgencyId:", fallbackAgencyId);
    console.log("[DEBUG] DeleteTariff - finalAgencyId:", finalAgencyId);
    console.log("[DEBUG] DeleteTariff - tariff object:", tariff);

    if (tariffId && finalAgencyId) {
      this.agencyService.deleteTarif$(tariffId, finalAgencyId).subscribe(
        () => {
          this.notificationService.showSuccess(
            "Succès",
            "Le tarif a été supprimé avec succès.",
          );
          this.isDeleting = false;
          this.loadTariffs();
        },
        (error) => {
          this.notificationService.showError(
            "Erreur",
            "Impossible de supprimer le tarif. Veuillez réessayer.",
          );
          console.error("Erreur lors de la suppression du tarif :", error);
          this.isDeleting = false;
        },
      );
    } else {
      console.warn("ID du tarif ou ID de l'agence manquant.");
      this.isDeleting = false;
    }
  }

  // Méthodes utilitaires pour les tarifs
  formatTariffDate(date: string | Date | undefined): string {
    if (!date) return "Non défini";

    try {
      const dateObject = typeof date === "string" ? new Date(date) : date;
      return dateObject.toLocaleDateString("fr-FR", {
        year: "numeric",
        month: "short",
        day: "numeric",
      });
    } catch (error) {
      return "Date invalide";
    }
  }

  editTariff(tariff: any): void {
    console.log("Édition du tarif:", tariff);

    if (!tariff || !tariff._id) {
      this.notificationService.showError(
        "Erreur",
        "Tarif invalide pour la modification",
      );
      return;
    }

    // Passer en mode édition
    this.isEditingTariff = true;
    this.tariffToUpdate = tariff;

    // Pré-remplir le formulaire avec les données du tarif existant
    console.log("Données à pré-remplir:", {
      type: tariff.planType,
      price: tariff.price,
      description: tariff.description,
      nbPassages: tariff.numberOfPasses,
    });

    this.tariffForm.patchValue({
      type: tariff.planType || "",
      price: tariff.price || "",
      description: tariff.description || "",
      nbPassages: tariff.numberOfPasses || "",
      feePayer: tariff.feePayer || "AGENCE",
      wasteTypes: tariff.wasteTypes?.length ? [...tariff.wasteTypes] : ["menagers"],
      collectionFrequency: tariff.collectionFrequency || "",
    });

    // Marquer le formulaire comme non touché et propre pour éviter les erreurs de validation
    this.tariffForm.markAsUntouched();
    this.tariffForm.markAsPristine();

    // Effacer les erreurs précédentes
    Object.keys(this.formErrors).forEach((key) => {
      if (key.startsWith("tariff_")) {
        delete this.formErrors[key];
      }
    });

    // Fermer le drawer des tarifs et ouvrir le modal de formulaire
    this.showTariffsModal = false;
    this.showZoneModal = true;

    // Debug: vérifier que le formulaire est bien pré-rempli
    setTimeout(() => {
      console.log(
        "Valeurs du formulaire tarif après pré-remplissage:",
        this.tariffForm.value,
      );
    }, 100);

    this.notificationService.showInfo(
      "Modification",
      "Formulaire ouvert pour modification du tarif",
    );
  }

  saveZone(): void {
    if (this.zoneForm.valid) {
      const formValue = this.zoneForm.value;
      const zoneData = {
        name: formValue.name,
        description: formValue.description,
        cities: formValue.cities,
        neighborhoods: formValue.neighborhoods,
        isActive: formValue.isActive,
      };

      if (this.editingZone) {
        const index = this.serviceZones.findIndex((z) => z.id === formValue.id);
        if (index !== -1) {
          this.serviceZones[index] = { ...formValue };
        }
        this.notificationService.showSuccess(
          "Zone modifiée",
          "La zone a été modifiée avec succès",
        );
      } else {
        const zone: ServiceZones = {
          name: zoneData.name,
          description: zoneData.description,
          boundaries: [],
          neighborhoods: zoneData.neighborhoods,
          cities: zoneData.cities,
          assignedCollectors: [],
          isActive: zoneData.isActive,
        };
        this.serviceZoness.push(zone);
        this.notificationService.showSuccess(
          "Zone ajoutée",
          "La zone a été créée avec succès",
        );
      }

      this.showZoneModal = false;
      this.editingZone = false;
      this.zoneForm.reset(); // Reset du formulaire
      this.citiesInput = "";
      this.neighborhoodsInput = "";
    } else {
      // Formulaire invalide
      this.zoneForm.markAllAsTouched();
      this.updateFormErrors(this.zoneForm, "zone");
      this.notificationService.showError(
        "Formulaire invalide",
        "Veuillez corriger les erreurs dans le formulaire",
      );
    }
  }

  validateClient(clientId: string): void {
    console.log("[validateClient] called for", clientId);
    this.clientService.validateClientSubscription(clientId).subscribe({
      next: () => {
        console.log("[validateClient] success for", clientId);
        this.notificationService.showSuccess(
          "Validation",
          "Abonnement validé avec succès !",
        );
        this.loadClients();
      },
      error: (err) => {
        this.notificationService.showError(
          "Validation",
          "Validation a échoué  ! " + err?.error?.error,
        );
        console.error("[validateClient] error for", clientId, err);
      },
    });
  }

  investigateIncident(): void {
    // const incident = this.incidents.find(i => i.id === incidentId);
    // if (incident) {
    //   incident.status = 'investigating';
    //   incident.assignedTo = 'Inspecteur Municipal';
    //   this.filterIncidents();
    //   this.notificationService.showSuccess('Enquête', 'Incident pris en charge pour enquête');
    // }
  }
  /**
   * Corrigé (Prompt 06) : ce filtre ne faisait jusqu'ici RIEN (logique
   * entièrement commentée, `filteredIncidents` jamais réassigné) — les deux
   * `<select>` du template semblaient fonctionnels mais ne changeaient jamais
   * la liste affichée. `origine`/`status` sont désormais filtrés côté serveur
   * (l'endpoint `/api/signalements` le permet) ; `severity` reste un filtre
   * client (non supporté par cet endpoint) — voir `loadAgencyReports()`.
   */
  filterIncidents(): void {
    this.loadAgencyReports(this.currentUser);
  }
  contactAgencyForIncident(): void {
    this.contactAgency();
  }

  contactAgency(): void {
    this.notificationService.showInfo(
      "Contact",
      "Ouverture des informations de contact",
    );
  }

  getSeverityText(severity: string): string {
    const texts = {
      critical: "Critique",
      high: "Élevé",
      medium: "Moyen",
      low: "Faible",
    };
    return texts[severity as keyof typeof texts] || severity;
  }

  getIncidentTypeText(type: string): string {
    const types = {
      missed_collection: "Collecte manquée",
      compliance_issue: "Non-conformité",
      complaint: "Réclamation",
      technical_issue: "Problème technique",
      problem: "Collecte manquée",
    };
    return types[type as keyof typeof types] || type;
  }

  getSeverityIcon(severity: string): string {
    const icons = {
      critical: "dangerous",
      high: "priority_high",
      medium: "warning",
      low: "info",
    };
    return icons[severity as keyof typeof icons] || "help";
  }

  getIncidentStatusText(status: string): string {
    const statuses = {
      open: "Ouvert",
      pending: "En cours",
      resolved: "Résolu",
    };
    return statuses[status as keyof typeof statuses] || status;
  }
  /**
   * Même correctif que `onAssignReportToTeam` ci-dessus : `id` est désormais un
   * `Signalement._id` (les deux origines confondues), plus jamais un
   * `Collecte._id` — appelle `resolveSignalement$` (`PATCH /api/signalements/:id/resolve`)
   * au lieu de l'ancien `resolveReport$` (`PATCH /collectes/:id/resolve`), qui
   * échouerait pour tout signalement indépendant (aucune Collecte à résoudre).
   */
  readonly resolvingIncidentEnCours = new Set<string>();
  resolveIncident(id: string) {
    if (this.resolvingIncidentEnCours.has(id)) return;
    this.resolvingIncidentEnCours.add(id);
    this.agencyService.resolveSignalement$(id).subscribe({
      next: () => {
        this.resolvingIncidentEnCours.delete(id);
        this.notificationService.showSuccess("Résolu", "Le signalement a été marqué comme résolu.");
        this.loadAgencyReports(this.currentUser);
        this.loadAgencyStatistics(this.currentUser);
      },
      error: (error: any) => {
        this.resolvingIncidentEnCours.delete(id);
        console.error("Erreur lors de la résolution du signalement:", error);
        const msg = error?.error?.message || "Impossible de résoudre ce signalement pour le moment.";
        this.notificationService.showError("Erreur", msg);
      },
    });
  }
  selectedSchedule: any = null;

  openScheduleDetails(schedule: any): void {
    console.log("L'equipe assigné >>>>>>>", schedule);
    this.selectedSchedule = schedule;
  }

  closeModal(): void {
    this.selectedSchedule = null;
  }

  getScheduleDateString(schedule: any): string {
    if (!schedule?.date) return "—";
    const raw: string = schedule.date;
    const datePart = raw.includes("T") ? raw.split("T")[0] : raw;
    const parts = datePart.split("-");
    if (parts.length !== 3) return raw;
    const d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
    return d.toLocaleDateString("fr-FR", { weekday: "long", year: "numeric", month: "long", day: "numeric" });
  }

  duplicateSchedule(schedule: any): void {
    if (!schedule?._id) return;
    this.closeModal();
    this.router.navigate(["/planning/create"], { queryParams: { duplicate: schedule._id } });
  }

  navigateEditSchedule(schedule: any): void {
    if (!schedule?._id) return;
    this.closeModal();
    this.router.navigate(["/planning/create"], { queryParams: { edit: schedule._id } });
  }

  viewScheduleDetail(schedule: any): void {
    if (!schedule?._id) return;
    this.closeModal();
    this.router.navigate(["/planning/detail", schedule._id]);
  }

  editSchedule(schedule: any): void {
    if (!schedule?._id) return;
    this.router.navigate(['/planning/create'], { queryParams: { edit: schedule._id } });
  }


  // ── T66 — types de déchets et fréquence d'une offre ──────────
  readonly tariffWasteTypeOptions = TARIF_WASTE_TYPE_OPTIONS;
  readonly tariffFrequencyOptions = TARIF_FREQUENCY_OPTIONS;
  readonly tarifWasteTypesLabel = tarifWasteTypesLabel;
  readonly tarifFrequencyLabel = tarifFrequencyLabel;

  /** Remet le formulaire de tarif à ses valeurs de création (reset() seul met tout à null). */
  resetTariffForm(): void {
    this.tariffForm.reset({ feePayer: "AGENCE", activateNow: true, wasteTypes: ["menagers"], collectionFrequency: "" });
  }

  isTariffWasteTypeSelected(value: string): boolean {
    return ((this.tariffForm.get("wasteTypes")?.value ?? []) as string[]).includes(value);
  }

  toggleTariffWasteType(value: string): void {
    const ctrl = this.tariffForm.get("wasteTypes");
    const cur = (ctrl?.value ?? []) as string[];
    ctrl?.setValue(cur.includes(value) ? cur.filter((v) => v !== value) : [...cur, value]);
    ctrl?.markAsTouched();
  }
  showTariffsModal = false;

  // ── T30 — déchets acceptés par un véhicule (choix de l'agence) ──
  isVehicleWasteTypeSelected(value: string): boolean {
    return this.vehicleForm.wasteTypes.includes(value);
  }

  toggleVehicleWasteType(value: string): void {
    const cur = this.vehicleForm.wasteTypes;
    this.vehicleForm.wasteTypes = cur.includes(value) ? cur.filter((v) => v !== value) : [...cur, value];
  }

  /** « Tous types » tant que l'agence n'a rien choisi : aucun contrôle au planning. */
  vehicleWasteTypesLabel(types?: string[] | null): string {
    return types?.length ? tarifWasteTypesLabel(types) : 'Tous types (non précisé)';
  }

  openTariffsModal() {
    // Réinitialiser le formulaire sauf si on est en mode édition
    if (!this.isEditingTariff && !this.tariffToUpdate) {
      this.resetTariffForm();
    }
    this.showTariffsModal = true;
  }

  closeTariffsModal() {
    this.showTariffsModal = false;
    this.resetTariffForm();
    this.tariffToUpdate = null; // Réinitialiser le mode édition
    this.isEditingTariff = false; // Sortir du mode édition

    // Effacer les erreurs du formulaire
    Object.keys(this.formErrors).forEach((key) => {
      if (key.startsWith("tariff_")) {
        delete this.formErrors[key];
      }
    });
  }
  zones: any[] = [];
  agencyZonesActivite: any[] = []; // Variable pour stocker les zones d'activité de l'agence

  //recuperation des zones
  loadZones(currentUser: any): void {
    // Éviter le rechargement si les zones sont déjà chargées
    // if (this.zones.length > 0 && !this.isLoadingZones) {
    //   console.log("Zones déjà chargées, pas besoin de recharger");
    //   return;
    // }

    this.isLoadingZones = true;
    if (currentUser && currentUser._id) {
      const agencyId = currentUser.agencyId;
      this.agencyService.getAllzones$(agencyId).subscribe({
        next: (zones: any) => {
          console.log("zones charger>>>>>> :", zones);
          // S'assurer que zones est toujours un tableau
          if (zones && zones.data && Array.isArray(zones.data)) {
            this.zones = zones.data;
          } else if (Array.isArray(zones)) {
            this.zones = zones;
          } else {
            console.warn("Format de zones inattendu:", zones);
            this.zones = [];
          }

          console.log("zones charger>>>>>> :", this.zones);
          if (this.zones.length > 0) {
            console.log("Structure d'une zone:", this.zones[0]);
          }

          // Par défaut, afficher les infos de la première zone plutôt que de
          // laisser le panneau de détails vide tant que l'utilisateur n'a rien
          // cliqué — ne touche pas à une sélection déjà faite (ex. rechargement
          // après une action sur la zone actuellement affichée).
          if (this.zones.length > 0 && !this.selectedZoneForDisplay) {
            this.selectedZoneForDisplay = this.zones[0];
          }

          // Invalider le cache car les zones ont changé
          this.invalidateCache();

          const ZonesTab = this.tabs.find((tab) => tab.id === "zones");
          if (ZonesTab) {
            ZonesTab.badge = this.zones.length;
            this.cdr.detectChanges();
          }
          this.isLoadingZones = false;
        },
        error: (error) => {
          console.error(
            "Erreur lors du chargement des Zones de l agence:",
            error,
          );
          this.notificationService.showError(
            "Erreur",
            "Erreur lors du chargement des Zones de l agence.",
          );
          this.isLoadingZones = false;
        },
      });
    } else {
      console.warn("Aucun ID d'utilisateur courant disponible.");
      this.isLoadingZones = false;
    }
  }

  /**
   * Invalide le cache des valeurs calculées
   */
  private invalidateCache(): void {
    this._cachedWorkloadPercentage = null;
    this._cachedTotalZoneClients = null;
    this._cacheTimestamp = 0;
  }

  // Méthode pour retirer une zone
  isRemovingZone = false;
  async removeZone(zone: any): Promise<void> {
    if (!zone || this.isRemovingZone) return;

    const zoneName = this.getCoveredTerritoryName(zone);
    const ok = await this.confirmDialog.confirm({
      title: 'Retirer cette zone ?',
      message: `Êtes-vous sûr de vouloir retirer la zone "${zoneName}" ?`,
      variant: 'danger',
      confirmLabel: 'Retirer',
    });
    if (!ok) return;

    const agencyId = this.currentUser?.agencyId;
    if (!agencyId) {
      this.notificationService.showError("Erreur", "ID agence manquant.");
      return;
    }

    this.isRemovingZone = true;
    const zoneToRemove = zone?.territoryId
      ? { territoryId: zone.territoryId, territoryName: zoneName }
      : zoneName;
    this.agencyService.removeAgencyZones$(agencyId, [zoneToRemove]).subscribe({
      next: (response) => {
        this.isRemovingZone = false;

        this.zones = response?.data?.zoneActivite ?? this.zones.filter((z) => this.getCoveredTerritoryName(z) !== zoneName);

        this.invalidateCache();

        const zonesTab = this.tabs.find((tab) => tab.id === "zones");
        if (zonesTab) {
          zonesTab.badge = this.zones.length;
        }

        if (this.selectedZoneForDisplay === zone) {
          this.selectedZoneForDisplay = null;
        }
        this.cdr.detectChanges();

        this.notificationService.showSuccess(
          "Succès",
          `La zone "${zoneName}" a été retirée avec succès.`,
        );
      },
      error: (error) => {
        this.isRemovingZone = false;
        console.error("Erreur lors du retrait de la zone :", error);
        this.notificationService.showError(
          "Erreur",
          error?.error?.message || "Impossible de retirer cette zone.",
        );
      },
    });
  }

  getInitials(fullName: string) {
    return this.sharedService.getInitials(fullName);
  }

  getRandomColor(item: any): string {
    return this.sharedService.getRandomColor(item);
  }
  closeClientDetailsModal(): void {
    this.showClientDetailsModal = false;
    this.selectedClient = null;
    this.selectedClientLocations = [];
    this.selectedClientSubscriptionsCount = 0;
  }
  // recuperations des collecte par jour d une agences
  dayCollectes: any;

  loadCollectDay(): void {
    this.isLoadingCollections = true;
    const agencyId = this.currentUser?.agencyId;

    if (!agencyId) {
      console.error(
        "[DEBUG] Aucune collecte trouvée pour cette agence en jour",
      );
      this.notificationService.showError(
        "Erreur",
        "Aucune agence sélectionnée.",
      );
      this.isLoadingCollections = false;
      return;
    }
    this.agencyService.getAgencyAllCollectes$(agencyId).subscribe({
      next: (response) => {
        this.dayCollectes = response || [];
        console.log("Collectes journalières récupérées :", this.dayCollectes);
        const CollectesTab = this.tabs.find((tab) => tab.id === "collections");
        if (CollectesTab) {
          CollectesTab.badge = this.dayCollectes.length;
        }
        // Initialiser la pagination côté client
        this.collectesCurrentPage = 1;
        this.applyCollectesPagination();
        this.isLoadingCollections = false;
      },
      error: (error) => {
        console.error("Erreur récupération collectes :", error);
        const message =
          error?.error?.message || "Impossible de récupérer les collectes.";
        this.notificationService.showError("Erreur", message);
        this.isLoadingCollections = false;
      },
    });
  }

  /** Applique le filtre de statut + la pagination locale sur dayCollectes */
  applyCollectesPagination(): void {
    const all = Array.isArray(this.dayCollectes) ? this.dayCollectes : [];
    const filtered =
      this.collectionsFilter === 'all'
        ? all
        : all.filter((c: any) => c.status?.toLowerCase() === this.collectionsFilter);
    this.collectesTotalItems = filtered.length;
    this.collectesTotalPages = Math.ceil(this.collectesTotalItems / this.collectesItemsPerPage);
    if (this.collectesCurrentPage > this.collectesTotalPages && this.collectesTotalPages > 0) {
      this.collectesCurrentPage = this.collectesTotalPages;
    }
    if (this.collectesCurrentPage < 1) { this.collectesCurrentPage = 1; }
    const start = (this.collectesCurrentPage - 1) * this.collectesItemsPerPage;
    this.pagedCollectes = filtered.slice(start, start + this.collectesItemsPerPage);
  }

  goToCollectesPage(page: number): void {
    if (page >= 1 && page <= this.collectesTotalPages) {
      this.collectesCurrentPage = page;
      this.applyCollectesPagination();
    }
  }

  getCollectesPageNumbers(): number[] {
    const max = 5;
    let start = Math.max(1, this.collectesCurrentPage - Math.floor(max / 2));
    const end = Math.min(this.collectesTotalPages, start + max - 1);
    if (end - start + 1 < max) { start = Math.max(1, end - max + 1); }
    const pages: number[] = [];
    for (let i = start; i <= end; i++) { pages.push(i); }
    return pages;
  }

  getCollectesEndItem(): number {
    return Math.min(this.collectesCurrentPage * this.collectesItemsPerPage, this.collectesTotalItems);
  }

  changeCollectesItemsPerPage(size: number): void {
    this.collectesItemsPerPage = size;
    this.collectesCurrentPage = 1;
    this.applyCollectesPagination();
  }

  // recuperations des tarifs liee a une agences
  historyCollecte: any[] = [];
  historySearchTerm: string = "";
  historyDateFilter: string = "";

  get filteredHistoryCollecte(): any[] {
    const term = this.historySearchTerm.trim().toLowerCase();
    const dateFilter = this.historyDateFilter;
    return this.historyCollecte.filter((collecte) => {
      if (term) {
        const fullName = `${collecte?.clientId?.firstName || ""} ${collecte?.clientId?.lastName || ""}`.toLowerCase();
        if (!fullName.includes(term)) return false;
      }
      if (dateFilter) {
        const collecteDate = collecte?.collectedAt || collecte?.date;
        if (!collecteDate) return false;
        const isoDay = new Date(collecteDate).toISOString().slice(0, 10);
        if (isoDay !== dateFilter) return false;
      }
      return true;
    });
  }

  clearHistoryFilters(): void {
    this.historySearchTerm = "";
    this.historyDateFilter = "";
  }

  loadCollectHistory(): void {
    this.isLoading = true;
    const agencyId = this.currentUser?.agencyId;

    if (!agencyId) {
      console.error(
        "[DEBUG] Aucune collecte trouvée pour cette agence en jour",
      );
      this.notificationService.showError(
        "Erreur",
        "Aucune agence sélectionnée.",
      );
      this.isLoading = false;
      return;
    }

    this.agencyService.getAgencyCompletedCollectes$(agencyId).subscribe({
      next: (response) => {
        this.historyCollecte = response || [];
        console.log(
          "Historique des Collectes récupérées :",
          this.historyCollecte,
        );
        this.isLoading = false;
      },
      error: (error) => {
        console.error(
          "Erreur récupération de l historique des collectes :",
          error,
        );
        const message =
          error?.error?.message || "Impossible de récupérer les collectes.";
        this.notificationService.showError("Erreur", message);

        this.isLoading = false;
      },
    });
  }
  selectedImage: string | null = null;

  openImageModal(imageUrl: string): void {
    this.selectedImage = imageUrl;
  }

  closeImageModal(): void {
    this.selectedImage = null;
  }
  showHistoryModal: boolean = false;
  openHistoryModal(): void {
    this.showHistoryModal = true;
  }

  closeHistoryModal(): void {
    this.showHistoryModal = false;
    this.clearHistoryFilters();
  }

  //methode de verification de la disponibilite de l employee
  checkCollectorAvailability(
    collectorId: string,
    date: string,
    startTime: string,
    endTime: string,
  ): boolean {
    // Vérifier que schedules existe et est un tableau
    if (!this.schedules || !Array.isArray(this.schedules)) {
      console.warn("schedules is undefined or not an array, returning false");
      return false;
    }

    return this.schedules.some(
      (schedule) =>
        schedule.collectorId === collectorId &&
        schedule.date === date &&
        ((startTime >= schedule.startTime && startTime < schedule.endTime) ||
          (endTime > schedule.startTime && endTime <= schedule.endTime)),
    );
  }

  // Méthode de vérification de la disponibilité du collecteur pour la modification (exclut le planning en cours de modification)
  checkCollectorAvailabilityForUpdate(
    collectorId: string,
    date: string,
    startTime: string,
    endTime: string,
    excludeScheduleId: string,
  ): boolean {
    // Vérifier que schedules existe et est un tableau
    if (!this.schedules || !Array.isArray(this.schedules)) {
      console.warn("schedules is undefined or not an array, returning false");
      return false;
    }

    return this.schedules.some(
      (schedule) =>
        schedule._id !== excludeScheduleId && // Exclure le planning en cours de modification
        schedule.collectorId === collectorId &&
        schedule.date === date &&
        ((startTime >= schedule.startTime && startTime < schedule.endTime) ||
          (endTime > schedule.startTime && endTime <= schedule.endTime)),
    );
  }

  zoneCountries: Country[] = [];
  zoneLocationOptionsLoaded = false;
  zoneCountryId = "";
  isLoadingZoneOptions = false;
  cities: City[] = [];
  zoneSelection = {
    cityId: "",
    arrondissementId: "",
    sectorId: "",
    neighborhoodIds: [] as string[],
  };
  zoneArrondissements: Arrondissement[] = [];
  zoneSectors: Sector[] = [];
  zoneNeighborhoods: Quartier[] = [];
  private allZoneSectors: Sector[] = [];
  private allZoneNeighborhoods: Quartier[] = [];
  isLoadingZoneTerritories = false;
  zoneTerritoriesLoaded = false;
  private zoneTerritoryRequestId = 0;

  get zoneNeighborhoodOptions(): { value: string; label: string }[] {
    return this.zoneNeighborhoods.map((neighborhood) => ({
      value: neighborhood.id,
      label: neighborhood.name,
    }));
  }

  get zoneCities(): City[] {
    if (!this.zoneCountryId) return [];
    return this.cities.filter((city) => this.cityCountryId(city) === this.zoneCountryId);
  }

  get isZoneSelectionValid(): boolean {
    return !this.getZoneSelectionError();
  }

  private relationId(value: string | { id?: string; _id?: string } | undefined): string {
    if (typeof value === "string") return value;
    return value?.id || value?._id || "";
  }

  private cityCountryId(city: City): string {
    return this.relationId(city.countryId || city.country);
  }

  private getZoneSelectionError(): string | null {
    if (this.isLoadingZoneOptions) return "Le chargement des pays et des villes est en cours.";
    if (!this.zoneCountries.some((country) => country.id === this.zoneCountryId)) {
      return "Veuillez sélectionner un pays.";
    }
    const city = this.zoneCities.find((item) => item.id === this.zoneSelection.cityId);
    if (!city) return "Veuillez sélectionner une ville.";
    if (this.isLoadingZoneTerritories) return "Le découpage territorial est en cours de chargement.";
    if (!this.zoneTerritoriesLoaded) return "Le découpage territorial n’a pas pu être vérifié. Réessayez.";

    if (this.zoneArrondissements.length) {
      if (!this.zoneSelection.arrondissementId) return "Veuillez sélectionner un arrondissement.";
      if (
        this.zoneSectors.length &&
        !this.zoneSelection.sectorId &&
        !this.zoneSelection.neighborhoodIds.length
      ) {
        return "Veuillez sélectionner un secteur ou un quartier de cet arrondissement.";
      }
    } else if (
      this.zoneSectors.length &&
      !this.zoneSelection.sectorId &&
      !this.zoneSelection.neighborhoodIds.length
    ) {
      return "Veuillez sélectionner un secteur ou un quartier de cette ville.";
    }

    if (this.zoneNeighborhoods.length && !this.zoneSelection.neighborhoodIds.length) {
      return "Veuillez sélectionner au moins un quartier.";
    }

    if (
      !this.zoneArrondissements.length &&
      !this.zoneSectors.length &&
      !this.zoneNeighborhoods.length
    ) {
      return null;
    }

    if (
      this.zoneArrondissements.length &&
      !this.zoneSelection.arrondissementId
    ) {
      return "Veuillez sélectionner un arrondissement.";
    }
    if (
      this.zoneSelection.arrondissementId &&
      !this.zoneSelection.sectorId &&
      !this.zoneNeighborhoods.length &&
      this.zoneSectors.length
    ) {
      return "Veuillez sélectionner un secteur.";
    }
    return null;
  }

  private cityIdOf(item: Arrondissement | Sector | Quartier): string {
    if ("cityId" in item && item.cityId) return this.relationId(item.cityId);
    if ("city" in item) return this.relationId(item.city);
    return "";
  }

  private arrondissementIdOf(item: Sector | Quartier): string {
    if (item.arrondissementId) return this.relationId(item.arrondissementId);
    if ("arrondissement" in item) return this.relationId(item.arrondissement);
    return "";
  }

  private sectorIdOf(item: Quartier): string {
    if (item.sectorId) return this.relationId(item.sectorId);
    return this.relationId(item.sector);
  }

  private resetZoneTerritories(): void {
    this.zoneSelection = {
      ...this.zoneSelection,
      arrondissementId: "",
      sectorId: "",
      neighborhoodIds: [],
    };
    this.zoneArrondissements = [];
    this.zoneSectors = [];
    this.zoneNeighborhoods = [];
    this.allZoneSectors = [];
    this.allZoneNeighborhoods = [];
  }

  openZoneModalcouverture(): void {
    this.showZoneModalcouverture = true;
    this.zoneFormError = null;
    this.zoneFormDetailedErrors = {};
    this.zoneCountryId = "";
    this.zoneSelection = {
      cityId: "",
      arrondissementId: "",
      sectorId: "",
      neighborhoodIds: [],
    };
    this.resetZoneTerritories();
    this.zoneTerritoriesLoaded = false;
    if (this.zoneLocationOptionsLoaded || this.isLoadingZoneOptions) return;

    const requestId = ++this.zoneTerritoryRequestId;
    this.isLoadingZoneOptions = true;
    forkJoin({
      countries: this.territoryService.getCountries(),
      cities: this.territoryService.getAllCities(),
    }).subscribe({
      next: ({ countries, cities }) => {
        if (requestId !== this.zoneTerritoryRequestId) return;
        this.zoneCountries = countries;
        this.cities = cities;
        this.zoneLocationOptionsLoaded = true;
        this.isLoadingZoneOptions = false;
      },
      error: (error) => {
        if (requestId !== this.zoneTerritoryRequestId) return;
        console.error("Erreur chargement des pays et des villes :", error);
        this.isLoadingZoneOptions = false;
        this.zoneFormError = "Impossible de charger les pays et les villes. Veuillez réessayer.";
      },
    });
  }

  onZoneCountryChange(countryId: string): void {
    this.zoneTerritoryRequestId++;
    this.zoneCountryId = countryId;
    this.zoneSelection = {
      cityId: "",
      arrondissementId: "",
      sectorId: "",
      neighborhoodIds: [],
    };
    this.resetZoneTerritories();
    this.isLoadingZoneTerritories = false;
    this.zoneTerritoriesLoaded = false;
    this.zoneFormError = null;
    this.zoneFormDetailedErrors = {};
  }

  onZoneCityChange(cityId: string): void {
    const requestId = ++this.zoneTerritoryRequestId;
    this.zoneSelection = {
      cityId,
      arrondissementId: "",
      sectorId: "",
      neighborhoodIds: [],
    };
    this.zoneArrondissements = [];
    this.zoneSectors = [];
    this.zoneNeighborhoods = [];
    this.allZoneSectors = [];
    this.allZoneNeighborhoods = [];
    this.zoneFormError = null;
    this.zoneFormDetailedErrors = {};
    this.zoneTerritoriesLoaded = false;
    const city = this.zoneCities.find((item) => item.id === cityId);
    if (!city) {
      this.isLoadingZoneTerritories = false;
      return;
    }

    this.isLoadingZoneTerritories = true;
    forkJoin({
      arrondissements: this.territoryService.getArrondissementsByCity(city.id),
      sectors: this.territoryService.getAllSectors(),
      neighborhoods: this.territoryService.getAllNeighborhoods(),
    }).subscribe({
      next: ({ arrondissements, sectors, neighborhoods }) => {
        if (requestId !== this.zoneTerritoryRequestId || this.zoneSelection.cityId !== city.id) return;
        this.zoneArrondissements = arrondissements.filter((item) => this.cityIdOf(item) === city.id);
        const arrondissementIds = new Set(this.zoneArrondissements.map((item) => item.id));
        this.allZoneSectors = sectors.filter((item) =>
          this.cityIdOf(item) === city.id || arrondissementIds.has(this.arrondissementIdOf(item)),
        );
        const sectorIds = new Set(this.allZoneSectors.map((item) => item.id));
        this.allZoneNeighborhoods = neighborhoods.filter((item) =>
          this.cityIdOf(item) === city.id ||
          arrondissementIds.has(this.arrondissementIdOf(item)) ||
          sectorIds.has(this.sectorIdOf(item)),
        );
        if (!this.zoneArrondissements.length) {
          this.zoneSectors = this.allZoneSectors.filter((item) => !this.arrondissementIdOf(item));
          this.zoneNeighborhoods = this.allZoneNeighborhoods.filter(
            (item) => !this.arrondissementIdOf(item) && !this.sectorIdOf(item),
          );
        }
        this.isLoadingZoneTerritories = false;
        this.zoneTerritoriesLoaded = true;
      },
      error: (error) => {
        if (requestId !== this.zoneTerritoryRequestId) return;
        console.error("Erreur chargement du découpage territorial :", error);
        this.isLoadingZoneTerritories = false;
        this.zoneFormError = "Impossible de charger le découpage territorial de cette ville.";
      },
    });
  }

  onZoneArrondissementChange(arrondissementId: string): void {
    this.zoneFormError = null;
    this.zoneFormDetailedErrors = {};
    this.zoneSelection = {
      ...this.zoneSelection,
      arrondissementId,
      sectorId: "",
      neighborhoodIds: [],
    };
    this.zoneSectors = this.allZoneSectors.filter(
      (item) => this.arrondissementIdOf(item) === arrondissementId,
    );
    this.zoneNeighborhoods = this.allZoneNeighborhoods.filter(
      (item) =>
        this.arrondissementIdOf(item) === arrondissementId &&
        !this.sectorIdOf(item),
    );
  }

  onZoneSectorChange(sectorId: string): void {
    this.zoneFormError = null;
    this.zoneFormDetailedErrors = {};
    this.zoneSelection = {
      ...this.zoneSelection,
      sectorId,
      neighborhoodIds: [],
    };
    this.zoneNeighborhoods = sectorId
      ? this.allZoneNeighborhoods.filter((item) => this.sectorIdOf(item) === sectorId)
      : this.zoneSelection.arrondissementId
        ? this.allZoneNeighborhoods.filter(
            (item) =>
              this.arrondissementIdOf(item) === this.zoneSelection.arrondissementId &&
              !this.sectorIdOf(item),
          )
        : this.allZoneNeighborhoods.filter(
            (item) => !this.arrondissementIdOf(item) && !this.sectorIdOf(item),
          );
  }

  private selectedZonePayloads(): AgencyZoneTerritory[] {
    const city = this.zoneCities.find((item) => item.id === this.zoneSelection.cityId);
    if (!city) return [];
    const arrondissement = this.zoneArrondissements.find(
      (item) => item.id === this.zoneSelection.arrondissementId,
    );
    const sector = this.zoneSectors.find((item) => item.id === this.zoneSelection.sectorId);
    const selectedNeighborhoods = this.zoneNeighborhoods.filter((item) =>
      this.zoneSelection.neighborhoodIds.includes(item.id),
    );
    const parentFields = {
      city: city.name,
      cityId: city.id,
      ...(arrondissement
        ? { arrondissement: arrondissement.name, arrondissementId: arrondissement.id }
        : {}),
      ...(sector ? { sector: sector.name, sectorId: sector.id } : {}),
    };

    if (selectedNeighborhoods.length) {
      return selectedNeighborhoods.map((neighborhood) => ({
        ...parentFields,
        ...(neighborhood.arrondissementId && !arrondissement
          ? {
              arrondissementId: this.relationId(neighborhood.arrondissementId),
              arrondissement: this.zoneArrondissements.find(
                (item) => item.id === this.relationId(neighborhood.arrondissementId),
              )?.name,
            }
          : {}),
        ...(neighborhood.sectorId && !sector
          ? {
              sectorId: this.relationId(neighborhood.sectorId),
              sector: this.allZoneSectors.find(
                (item) => item.id === this.relationId(neighborhood.sectorId),
              )?.name,
            }
          : {}),
        neighborhood: neighborhood.name,
        neighborhoodId: neighborhood.id,
        territoryLevel: "neighborhood" as const,
        territoryId: neighborhood.id,
        territoryName: neighborhood.name,
      }));
    }

    if (sector) {
      return [{
        ...parentFields,
        territoryLevel: "sector",
        territoryId: sector.id,
        territoryName: sector.name,
      }];
    }

    if (arrondissement) {
      return [{
        city: city.name,
        cityId: city.id,
        arrondissement: arrondissement.name,
        arrondissementId: arrondissement.id,
        territoryLevel: "arrondissement",
        territoryId: arrondissement.id,
        territoryName: arrondissement.name,
      }];
    }
    return [{
      city: city.name,
      cityId: city.id,
      territoryLevel: "city",
      territoryId: city.id,
      territoryName: city.name,
    }];
  }

  getCoveredTerritoryName(zone: any): string {
    return zone?.territoryName || zone?.neighborhood || zone?.name || zone || "Territoire";
  }

  getCoveredTerritoryLevelLabel(zone: any): string {
    const labels: Record<string, string> = {
      city: "Ville",
      arrondissement: "Arrondissement",
      sector: "Secteur",
      neighborhood: "Quartier",
    };
    return labels[zone?.territoryLevel] ||
      (zone?.city || zone?.arrondissement || zone?.sector ? "Quartier" : "Niveau non précisé");
  }

  closeZoneModalcouverture(): void {
    this.zoneTerritoryRequestId++;
    this.isLoadingZoneTerritories = false;
    this.isLoadingZoneOptions = false;
    this.zoneTerritoriesLoaded = false;
    this.showZoneModalcouverture = false;
    // Réinitialiser les erreurs lors de la fermeture du modal
    this.zoneFormError = null;
    this.zoneFormDetailedErrors = {};
  }

  dismissZoneError(): void {
    this.zoneFormError = null;
    this.zoneFormDetailedErrors = {};
  }

  isSavingZoneAgency = false;
  addZoneAgency(): void {
    if (this.isSavingZoneAgency) return;
    // Réinitialiser les erreurs
    this.zoneFormError = null;
    this.zoneFormDetailedErrors = {};

    // Validation côté frontend
    if (!this.validateZoneData()) {
      return;
    }

    const zoneData = { zones: this.selectedZonePayloads() };

    const agencyId = this.currentUser?.agencyId;

    if (!agencyId) {
      this.zoneFormError = "ID agence manquant.";
      this.notificationService.showError("Erreur", "ID agence manquant.");
      return;
    }

    console.log("Zone mise à jour :", zoneData);
    this.isSavingZoneAgency = true;
    this.agencyService.updateAgencyZones$(agencyId, zoneData).subscribe({
      next: (response) => {
        this.isSavingZoneAgency = false;
        console.log("Zone mise à jour :", response);

        // Utiliser directement les zones retournées par l'API de modification
        if (response.data && response.data.zoneActivite) {
          this.zones = response.data.zoneActivite;
          console.log("Zones récupérées depuis la réponse :", this.zones);

          // Mettre à jour le badge des zones
          const ZonesTab = this.tabs.find((tab) => tab.id === "zones");
          if (ZonesTab) {
            ZonesTab.badge = this.zones.length;
          }
        } else {
          // Fallback : charger les zones si la structure de réponse est différente
          this.loadZones(this.currentUser);
        }

        this.notificationService.showSuccess(
          "Succès",
          "La zone a été mise à jour avec succès.",
        );
        this.closeZoneModalcouverture();
      },
      error: (error) => {
        this.isSavingZoneAgency = false;
        console.error("Erreur lors de la mise à jour de la zone :", error);

        // Utilisation de la méthode utilitaire pour obtenir un message convivial
        const friendlyMessage = this.getFriendlyZoneErrorMessage(error);
        this.zoneFormError = friendlyMessage;

        // Gestion des erreurs détaillées du backend
        if (error.error && typeof error.error === "object") {
          // Si l'erreur contient des détails de validation
          if (error.error.details) {
            this.zoneFormDetailedErrors = error.error.details;
          }
        }

        this.notificationService.showError("Erreur", friendlyMessage);
      },
    });
  }

  private validateZoneData(): boolean {
    const validationError = this.getZoneSelectionError();
    if (validationError) this.zoneFormError = validationError;
    return !validationError;
  }

  private getFriendlyZoneErrorMessage(error: any): string {
    if (error?.error) {
      const backendError = error.error;

      // Messages spécifiques selon le type d'erreur
      if (backendError.error === "newZones is not iterable") {
        return "Format des zones invalide. Veuillez vérifier la sélection des quartiers.";
      }

      if (backendError.message) {
        return backendError.message;
      }

      if (backendError.error) {
        return backendError.error;
      }
    }

    if (error?.message) {
      return error.message;
    }

    return "Une erreur inattendue s'est produite lors de la mise à jour des zones.";
  }

  getAllCountries() {
    // Utiliser les villes définies localement
    console.log("Villes disponibles :", this.cities);
  }

  ngAfterViewChecked() {
    this.scrollToBottom();
  }

  private scrollToBottom(): void {
    try {
      this.myScrollContainer.nativeElement.scrollTop =
        this.myScrollContainer.nativeElement.scrollHeight;
    } catch (err) { }
  }


  refreshZoneAnalytics(): void {
    this.generateZoneAnalyticsData();
    this.generateZoneRecommendations();
    this.notificationService.showSuccess(
      "Succès",
      "Données d'analyse actualisées",
    );
  }

  getTotalClientsByType(
    type: "household" | "business" | "institution",
  ): number {
    return this.activeClients.filter(
      (client) => this.getClientType(client) === type,
    ).length;
  }

  getPercentageByType(type: "household" | "business" | "institution"): number {
    const total = this.activeClients.length;
    if (total === 0) return 0;
    const typeCount = this.getTotalClientsByType(type);
    return Math.round((typeCount / total) * 100);
  }

  getWorkloadPercentage(): number {
    const now = Date.now();
    if (
      this._cachedWorkloadPercentage !== null &&
      now - this._cacheTimestamp < this.CACHE_DURATION
    ) {
      return this._cachedWorkloadPercentage;
    }

    const totalClients = this.activeClients.length;
    // this.collectors (peuplé par loadCollectors(), toujours actif) remplace l'ancien
    // allEmployees.filter(role === "collector") — même liste de collecteurs, sans
    // dépendre de l'ancien état employés supprimé avec l'onglet.
    const maxCapacity = this.collectors.length * 50; // 50 clients par collecteur
    if (maxCapacity === 0) {
      this._cachedWorkloadPercentage = 0;
    } else {
      this._cachedWorkloadPercentage = Math.min(
        Math.round((totalClients / maxCapacity) * 100),
        100,
      );
    }

    this._cacheTimestamp = now;
    return this._cachedWorkloadPercentage;
  }

  getWorkloadStatus(): string {
    const percentage = this.getWorkloadPercentage();
    if (percentage <= 80) return "Optimal";
    if (percentage <= 95) return "Attention";
    return "Critique";
  }

  getZoneAnalyticsData(): ZoneAnalytics[] {
    // S'assurer que zoneAnalyticsData est un tableau
    if (!this.zoneAnalyticsData || !Array.isArray(this.zoneAnalyticsData)) {
      return [];
    }

    if (this.zoneAnalyticsData.length === 0) {
      this.generateZoneAnalyticsData();
    }
    return this.zoneAnalyticsData;
  }

  private generateZoneAnalyticsData(): void {
    if (!this.currentUser?._id) return;



  }

  private getClientType(
    client: ClientApi,
  ): "household" | "business" | "institution" {
    if (
      client.firstName?.toLowerCase().includes("entreprise") ||
      client.lastName?.toLowerCase().includes("sarl") ||
      client.lastName?.toLowerCase().includes("sas")
    ) {
      return "business";
    }
    if (
      client.firstName?.toLowerCase().includes("mairie") ||
      client.firstName?.toLowerCase().includes("école") ||
      client.firstName?.toLowerCase().includes("hôpital")
    ) {
      return "institution";
    }
    return "household";
  }

  getCapacityStatus(capacityUsage: number): string {
    if (capacityUsage <= 70) return "good";
    if (capacityUsage <= 90) return "warning";
    return "critical";
  }

  getCapacityIcon(capacityUsage: number): string {
    if (capacityUsage <= 70) return "check_circle";
    if (capacityUsage <= 90) return "warning";
    return "error";
  }

  viewZoneDetails(zoneId: string): void {
    this.loadZoneDetails(zoneId);

    this.loadZoneWorkloadMetrics(zoneId);

    const zone = this.zoneAnalyticsData.find((z) => z.id === zoneId);
    if (zone) {
      this.notificationService.showInfo(
        "Information",
        `Chargement des détails de la zone: ${zone.name}`,
      );
    }
  }

  /**
   * Optimise la capacité d'une zone - Version améliorée avec API
   */
  optimizeZoneCapacity(zoneId: string): void {
    this.optimizeSpecificZone(zoneId, "all");
  }

  /**
   * Affiche une alerte de capacité pour une zone
   */
  showCapacityAlert(zone: ZoneAnalytics): void {
    const message =
      zone.capacityUsage > 95
        ? `Zone ${zone.name} surchargée (${zone.capacityUsage}%)`
        : `Zone ${zone.name} approche de la saturation (${zone.capacityUsage}%)`;

    this.notificationService.showWarning("Alerte Capacité", message);
  }

  /**
   * Retourne les recommandations pour les zones
   */
  getZoneRecommendations(): LocalZoneRecommendation[] {
    // S'assurer que zoneRecommendations est un tableau
    if (!this.zoneRecommendations || !Array.isArray(this.zoneRecommendations)) {
      return [];
    }

    if (this.zoneRecommendations.length === 0) {
      this.generateZoneRecommendations();
    }
    return this.zoneRecommendations;
  }

  /**
   * Génère les recommandations automatiques en utilisant l'API
   */
  private generateZoneRecommendations(): void {
    if (!this.currentUser?._id) return;

    // this.agencyService.getZoneRecommendations$(this.currentUser._id).subscribe({
    //   next: (response) => {
    //     if (response.success && response.data) {
    //       this.zoneRecommendations = response.data.map(rec => ({
    //         id: rec.id,
    //         title: rec.title,
    //         description: rec.description,
    //         priority: rec.priority,
    //         icon: this.getRecommendationIcon(rec.type, rec.priority),
    //         zoneId: rec.zoneId
    //       }));
    //     } else {

    //       this.generateZoneRecommendationsFallback();
    //     }
    //   },
    //   error: (error) => {
    //     console.error('Erreur lors du chargement des recommandations:', error);

    //     this.generateZoneRecommendationsFallback();
    //   }
    // });
  }

  /**
   * Méthode de fallback pour générer les recommandations localement
   */
  private generateZoneRecommendationsFallback(): void {
    this.zoneRecommendations = [];

    this.zoneAnalyticsData.forEach((zone) => {
      if (zone.capacityUsage > 95) {
        this.zoneRecommendations.push({
          id: `rec-${zone.id}-critical`,
          title: `Zone ${zone.name} surchargée`,
          description: `Cette zone dépasse sa capacité optimale. Considérez ajouter une équipe ou redistribuer les clients.`,
          priority: "high",
          icon: "error",
          zoneId: zone.id,
        });
      } else if (zone.capacityUsage > 80) {
        this.zoneRecommendations.push({
          id: `rec-${zone.id}-warning`,
          title: `Zone ${zone.name} approche de la saturation`,
          description: `Préparez-vous à augmenter les ressources pour cette zone.`,
          priority: "medium",
          icon: "warning",
          zoneId: zone.id,
        });
      }

      if (zone.growth > 15) {
        this.zoneRecommendations.push({
          id: `rec-${zone.id}-growth`,
          title: `Croissance rapide dans ${zone.name}`,
          description: `Cette zone connaît une croissance de ${zone.growth}%. Anticipez les besoins futurs.`,
          priority: "medium",
          icon: "trending_up",
          zoneId: zone.id,
        });
      }
    });
  }

  /**
   * Retourne l'icône appropriée pour une recommandation
   */
  private getRecommendationIcon(type: string, priority: string): string {
    switch (type) {
      case "capacity":
        return priority === "high" ? "error" : "warning";
      case "growth":
        return "trending_up";
      case "efficiency":
        return "tune";
      case "resource":
        return "build";
      default:
        return "info";
    }
  }

  /**
   * Applique une recommandation
   */
  applyRecommendation(recommendation: LocalZoneRecommendation): void {
    this.notificationService.showSuccess(
      "Succès",
      `Recommandation "${recommendation.title}" appliquée`,
    );
    this.dismissRecommendation(recommendation);
  }

  /**
   * Ignore une recommandation
   */
  dismissRecommendation(recommendation: LocalZoneRecommendation): void {
    this.zoneRecommendations = this.zoneRecommendations.filter(
      (r) => r.id !== recommendation.id,
    );
  }

  // ================================
  // méthode pour l analyse avance
  // ================================

  /**
   * Charge les détails d'une zone spécifique
   */
  loadZoneDetails(zoneId: string): void {
    if (!this.currentUser?._id) return;

    this.agencyService
      .getZoneStatistics$(this.currentUser._id, zoneId)
      .subscribe({
        next: (response) => {
          if (response.success && response.data) {
            console.log("Détails de la zone:", response.data);

            const zoneIndex = this.zoneAnalyticsData.findIndex(
              (z) => z.id === zoneId,
            );
            if (zoneIndex !== -1) {
              const zoneStats = response.data;
              this.zoneAnalyticsData[zoneIndex] = {
                ...this.zoneAnalyticsData[zoneIndex],
                totalClients: zoneStats.clientStats.totalClients,
                households: zoneStats.clientStats.households,
                businesses: zoneStats.clientStats.businesses,
                institutions: zoneStats.clientStats.institutions,
                capacityUsage:
                  zoneStats.workloadMetrics.capacityUsagePercentage,
                estimatedTime: zoneStats.workloadMetrics.estimatedWorkHours,
                requiredTeam: zoneStats.workloadMetrics.requiredTeamSize,
                requiredVehicles: zoneStats.workloadMetrics.requiredVehicles,
                growth: zoneStats.growthMetrics.monthlyGrowthRate,
              };
            }
          }
        },
        error: (error) => {
          console.error(
            "Erreur lors du chargement des détails de la zone:",
            error,
          );
          this.notificationService.showInfo(
            "Info",
            "Impossible de charger les détails de la zone",
          );
        },
      });
  }

  /**
   * Charge les métriques de charge de travail pour une zone
   */
  loadZoneWorkloadMetrics(zoneId: string): void {
    if (!this.currentUser?._id) return;

    this.agencyService
      .getZoneWorkloadMetrics$(this.currentUser._id, zoneId)
      .subscribe({
        next: (response) => {
          if (response.success && response.data) {
            console.log("Métriques de charge:", response.data);

            if (response.data.recommendations.length > 0) {
              const zone = this.zoneAnalyticsData.find((z) => z.id === zoneId);
              const message = `Recommandations pour ${zone?.name || "la zone"}:\n${response.data.recommendations.join("\n")}`;
              this.notificationService.showInfo(
                "Recommandations de charge",
                message,
              );
            }
          }
        },
        error: (error) => {
          console.error(
            "Erreur lors du chargement des métriques de charge:",
            error,
          );
        },
      });
  }

  /**
   * Charge l'évolution des abonnements
   */
  loadSubscriptionEvolution(period: string = "month"): void {
    if (!this.currentUser?._id) return;

    this.agencyService
      .getSubscriptionEvolution$(this.currentUser._id, undefined, period)
      .subscribe({
        next: (response) => {
          if (response.success && response.data) {
            console.log("Évolution des abonnements:", response.data);

            this.processSubscriptionEvolution(response.data);
          }
        },
        error: (error) => {
          console.error(
            "Erreur lors du chargement de l'évolution des abonnements:",
            error,
          );
        },
      });
  }

  /**
   * Traite les données d'évolution des abonnements
   */
  private processSubscriptionEvolution(data: any[]): void {
    data.forEach((zoneEvolution) => {
      const zoneIndex = this.zoneAnalyticsData.findIndex(
        (z) => z.id === zoneEvolution.zoneId,
      );
      if (zoneIndex !== -1) {
        this.zoneAnalyticsData[zoneIndex].growth = zoneEvolution.growthRate;
      }
    });
  }

  /**
   * Compare les performances des zones
   */
  compareZonePerformance(): void {
    if (!this.currentUser?._id) return;

    this.agencyService.compareZonePerformance$(this.currentUser._id).subscribe({
      next: (response) => {
        if (response.success && response.data) {
          console.log("Comparaison des zones:", response);
          this.displayZoneComparison(response);
        }
      },
      error: (error) => {
        console.error("Erreur lors de la comparaison des zones:", error);
      },
    });
  }

  /**
   * Affiche les résultats de comparaison des zones
   */
  private displayZoneComparison(comparison: any): void {
    const bestZone = comparison.data.find((z: any) => z.rank === 1);
    const summary = comparison.summary;

    const message = `
       Résumé de performance:
      Meilleure zone: ${summary.bestPerformingZone}
       Plus efficace: ${summary.mostEfficient}
       Zones nécessitant attention: ${summary.needsAttention.join(", ")}
    `;

    this.notificationService.showInfo("Comparaison des zones", message);
  }

  /**
   * Optimise les ressources d'une zone spécifique
   */
  optimizeSpecificZone(
    zoneId: string,
    optimizationType: "team" | "vehicles" | "schedule" | "all" = "all",
  ): void {
    if (!this.currentUser?._id) return;

    this.agencyService
      .optimizeZoneResources$(this.currentUser._id, zoneId, optimizationType)
      .subscribe({
        next: (response) => {
          if (response.success && response.data) {
            console.log("Optimisation de zone:", response.data);
            this.displayOptimizationResults(response.data);
          }
        },
        error: (error) => {
          this.notificationService.showInfo(
            "Info",
            "Impossible d'optimiser la zone",
          );
        },
      });
  }

  /**
   * Affiche les résultats d'optimisation
   */
  private displayOptimizationResults(results: any): void {
    const improvements = results.expectedImprovements;
    const message = `
       Optimisation ${results.optimizationType} terminée!
      
      Améliorations attendues:
       Efficacité: +${improvements.efficiency}%
       Réduction des coûts: ${improvements.costReduction}%
       Gain de temps: ${improvements.timeReduction}%
      
      Étapes d'implémentation:
      ${results.implementationSteps.map((step: string, i: number) => `${i + 1}. ${step}`).join("\n")}
    `;

    this.notificationService.showSuccess("Optimisation réussie", message);
  }

  generateZoneReport(
    zoneId: string,
    reportType:
      | "performance"
      | "financial"
      | "operational"
      | "complete" = "complete",
  ): void {
    if (!this.currentUser?._id) return;

    this.agencyService
      .generateZoneReport$(this.currentUser._id, zoneId, reportType)
      .subscribe({
        next: (response) => {
          if (response.success && response.data) {
            console.log("Rapport généré:", response.data);
            if (response.data.downloadUrl) {
              // Ouvrir le lien de téléchargement
              window.open(response.data.downloadUrl, "_blank");
            }
            this.notificationService.showSuccess(
              "Rapport généré",
              "Le rapport a été généré avec succès",
            );
          }
        },
        error: (error) => {
          console.error("Erreur lors de la génération du rapport:", error);
          this.notificationService.showInfo(
            "Info",
            "Impossible de générer le rapport",
          );
        },
      });
  }

  refreshZoneData(zoneId?: string): void {
    if (zoneId) {
      this.loadZoneDetails(zoneId);
      this.loadZoneWorkloadMetrics(zoneId);
    } else {
      this.refreshZoneAnalytics();
      this.loadSubscriptionEvolution();
    }
  }

  // === MÉTHODES POUR L'AFFICHAGE MODERNE DES ZONES ===

  getTotalZoneClients(): number {
    const now = Date.now();
    if (
      this._cachedTotalZoneClients !== null &&
      now - this._cacheTimestamp < this.CACHE_DURATION
    ) {
      return this._cachedTotalZoneClients;
    }

    this._cachedTotalZoneClients = this.activeClients
      ? this.activeClients.length
      : 0;
    this._cacheTimestamp = now;
    return this._cachedTotalZoneClients;
  }

  selectZone(zone: any): void {
    this.selectedZoneForDisplay = zone;
    console.log("Zone sélectionnée:", zone);
  }

  expandedRows: any = {};

  expandAll() {
    this.expandedRows = {};
    this.filteredActiveClients.forEach((p: any) => {
      this.expandedRows[p._id!] = true;
    });
  }

  collapseAll() {
    this.expandedRows = {};
  }

  onRowExpand(event: any) {
    console.log("Row expanded", event.data);
  }

  onRowCollapse(event: any) {
    console.log("Row collapsed", event.data);
  }

  getSeverity(status: string): "success" | "info" | "danger" {
    switch (status) {
      case "true":
        return "success";
      case "false":
        return "danger";
      default:
        return "info";
    }
  }

  isSubscriptionActiveDisplay(contrat: any): boolean {
    return isContratCurrentlyActive(contrat);
  }

  // Utiliser une API tierce pour générer le QR code
  generateQRCode(data: string): string {
    return data ? data : "Pas de code QR généré";
  }
}
