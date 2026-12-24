import { Component, ElementRef, OnDestroy, OnInit, ViewChild, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import * as L from 'leaflet';
import { TerritoryHttpService } from '../../services/territory-http.service';
import { NotificationService } from '../../services/notification.service';
import { ConfirmDialogService } from '../../services/confirm-dialog.service';
import { AuthService } from '../../services/auth.service';
import { Breadcrumb, BreadcrumbItem } from '../../shared/breadcrumb/breadcrumb';
import { dashboardRouteForRole, dashboardLabelForRole } from '../../shared/notification-route.util';
import { PhoneInputDirective } from '../../shared/phone-input.directive';
import { normalizePhone } from '../../shared/phone.util';
import { ServiceLocationService } from '../../services/service-location.service';
import { ScrollLockDirective } from '../../shared/scroll-lock.directive';
import { ServiceLocation, ServiceLocationType, CreateServiceLocationPayload } from '../../models/service-location.model';
import { City, Arrondissement, Sector, Quartier } from '../../models/countries-org.model';
import { TerritorySelectComponent, toTerritoryOptionsById } from '../../shared/territory-select/territory-select';
import { PageHeroComponent } from '../../shared/page-hero/page-hero';

interface ServiceLocationForm {
  name: string;
  type: ServiceLocationType | '';
  city: string;
  cityId: string;
  arrondissement: string;
  arrondissementId: string;
  sector: string;
  sectorId: string;
  neighborhood: string;
  neighborhoodId: string;
  street: string;
  doorNumber: string;
  doorColor: string;
  postalCode: string;
  latitude: number | null;
  longitude: number | null;
  onSiteContactName: string;
  onSiteContactPhone: string;
  accessInstructions: string;
}

const EMPTY_FORM: ServiceLocationForm = {
  name: '',
  type: '',
  city: '',
  cityId: '',
  arrondissement: '',
  arrondissementId: '',
  sector: '',
  sectorId: '',
  neighborhood: '',
  neighborhoodId: '',
  street: '',
  doorNumber: '',
  doorColor: '',
  postalCode: '',
  latitude: null,
  longitude: null,
  onSiteContactName: '',
  onSiteContactPhone: '',
  accessInstructions: '',
};

interface SavedTerritories {
  arrondissement: string;
  arrondissementId: string;
  sector: string;
  sectorId: string;
  neighborhood: string;
  neighborhoodId: string;
}

interface TypeOption {
  value: ServiceLocationType;
  label: string;
  icon: string;
}

const TYPE_OPTIONS: TypeOption[] = [
  { value: 'maison', label: 'Maison', icon: 'home' },
  { value: 'boutique', label: 'Boutique', icon: 'storefront' },
  { value: 'bureau', label: 'Bureau', icon: 'business_center' },
  { value: 'restaurant', label: 'Restaurant', icon: 'restaurant' },
  { value: 'entreprise', label: 'Entreprise', icon: 'apartment' },
  { value: 'entrepot', label: 'Entrepôt', icon: 'warehouse' },
  { value: 'chantier', label: 'Chantier', icon: 'construction' },
  { value: 'evenement', label: 'Événement', icon: 'event' },
  { value: 'autre', label: 'Autre', icon: 'place' },
];

@Component({
  selector: 'app-service-locations',
  standalone: true,
  imports: [PageHeroComponent, CommonModule, FormsModule, Breadcrumb, PhoneInputDirective, TerritorySelectComponent, ScrollLockDirective],
  templateUrl: './service-locations.html',
  styleUrl: './service-locations.scss',
})
export class ServiceLocationsComponent implements OnInit, OnDestroy {
  readonly toTerritoryOptionsById = toTerritoryOptionsById;
  private auth = inject(AuthService);

  readonly breadcrumbItems: BreadcrumbItem[] = [
    {
      label: dashboardLabelForRole(this.auth.getCurrentUser()?.role),
      route: dashboardRouteForRole(this.auth.getCurrentUser()?.role),
      icon: 'home',
    },
    { label: 'Mes lieux de service' },
  ];

  readonly typeOptions = TYPE_OPTIONS;

  isLoading = true;
  isSaving = false;
  isDeleting = false;
  erreur: string | null = null;

  locations: ServiceLocation[] = [];
  filteredLocations: ServiceLocation[] = [];
  search = '';

  cities: City[] = [];
  arrondissements: Arrondissement[] = [];
  sectors: Sector[] = [];
  neighborhoods: Quartier[] = [];
  isLoadingCities = false;
  isLoadingArrondissements = false;
  isLoadingSectors = false;
  isLoadingNeighborhoods = false;
  territoryError: string | null = null;
  private territoryCatalogError: string | null = null;
  private territoryRequestId = 0;
  private restoringEdit = false;

  showForm = false;
  editingId: string | null = null;
  form: ServiceLocationForm = { ...EMPTY_FORM };
  /** Instantané pris à l'ouverture de l'édition — griser "Enregistrer" tant
   * qu'aucun champ n'a changé (voir hasFormChanged). */
  private originalForm: ServiceLocationForm | null = null;

  hasFormChanged(): boolean {
    if (!this.originalForm) return true;
    return JSON.stringify(this.form) !== JSON.stringify(this.originalForm);
  }

  // Position GPS précise du lieu — même convention que profile.ts (carte Leaflet,
  // repère déplaçable, géolocalisation navigateur) pour que le collecteur retrouve
  // exactement l'endroit, au-delà du seul quartier/secteur déclaratif.
  private readonly DEFAULT_MAP_CENTER: [number, number] = [12.3714, -1.5197];
  private locationMap?: L.Map;
  private locationMarker?: L.Marker;
  isLocatingMe = false;
  @ViewChild('locationMapEl') set locationMapEl(el: ElementRef<HTMLDivElement> | undefined) {
    if (el && !this.locationMap) this.initLocationMap(el.nativeElement);
  }

  showDetail = false;
  detailLocation: ServiceLocation | null = null;

  // Phase 9 — QR code par lieu (coexiste avec le QR compte de profile.ts).
  showQrCode = false;
  qrCodeLocation: ServiceLocation | null = null;
  qrCodeDataUrl: string | null = null;
  isLoadingQrCode = false;

  constructor(
    private readonly serviceLocationService: ServiceLocationService,
    private readonly territoryService: TerritoryHttpService,
    private readonly notificationService: NotificationService,
    private readonly confirmDialog: ConfirmDialogService,
  ) {}

  ngOnInit(): void {
    this.charger();
    this.chargerVilles();
  }

  ngOnDestroy(): void {
    this.locationMap?.remove();
  }

  get showArrondissementField(): boolean {
    return this.arrondissements.length > 0;
  }

  get showSectorField(): boolean {
    return this.sectors.length > 0;
  }

  get showNeighborhoodField(): boolean {
    return this.neighborhoods.length > 0;
  }

  get isLoadingTerritory(): boolean {
    return this.isLoadingArrondissements || this.isLoadingSectors || this.isLoadingNeighborhoods;
  }

  reessayer(): void {
    this.charger();
  }

  private charger(): void {
    this.isLoading = true;
    this.erreur = null;
    this.serviceLocationService.listMine$().subscribe({
      next: ({ data }) => {
        this.locations = data;
        this.filterer();
        this.isLoading = false;
      },
      error: () => {
        this.erreur = 'Impossible de charger vos lieux de service.';
        this.isLoading = false;
      },
    });
  }

  private chargerVilles(): void {
    this.isLoadingCities = true;
    this.territoryService.getAllCities().subscribe({
      next: (cities) => {
        this.cities = cities;
        this.isLoadingCities = false;
        this.territoryCatalogError = null;
      },
      error: () => {
        this.cities = [];
        this.isLoadingCities = false;
        this.territoryCatalogError = 'Impossible de charger la liste des villes.';
        if (this.showForm) this.territoryError = this.territoryCatalogError;
      },
    });
  }

  filterer(): void {
    const terme = this.search.trim().toLowerCase();
    this.filteredLocations = !terme
      ? this.locations
      : this.locations.filter((loc) =>
          `${loc.name} ${loc.type} ${loc.address.city} ${loc.address.neighborhood ?? ''}`.toLowerCase().includes(terme),
        );
  }

  // ── Cascade géographique (Ville → Arrondissement → Secteur → Quartier) ──

  onCityChange(value: string | number | null, preserveDownstream = false): void {
    const saved = preserveDownstream ? this.currentSavedTerritories() : null;
    const requestId = ++this.territoryRequestId;
    this.restoringEdit = preserveDownstream && this.editingId !== null;
    this.arrondissements = [];
    this.sectors = [];
    this.neighborhoods = [];
    this.territoryError = null;
    this.isLoadingArrondissements = false;
    this.isLoadingSectors = false;
    this.isLoadingNeighborhoods = false;
    const city = value === null ? undefined : this.cities.find((item) => item.id === String(value));
    this.form = {
      ...this.form,
      city: city?.name ?? '',
      cityId: city?.id ?? '',
      arrondissement: '',
      arrondissementId: '',
      sector: '',
      sectorId: '',
      neighborhood: '',
      neighborhoodId: '',
    };
    this.syncDefaultPositionFromTerritory();
    if (!city) {
      if (value !== null) this.territoryError = 'La ville sélectionnée n’est plus disponible.';
      this.finishTerritoryRestore(requestId);
      return;
    }

    this.isLoadingArrondissements = true;
    this.territoryService.getArrondissementsByCity(city.id).subscribe({
      next: (arr) => {
        if (requestId !== this.territoryRequestId || this.form.cityId !== city.id) return;
        this.arrondissements = arr.filter((item) => this.arrondissementCityId(item) === city.id);
        this.isLoadingArrondissements = false;
        if (this.arrondissements.length) {
          const arrondissement = saved
            ? this.findSavedTerritory(this.arrondissements, saved.arrondissementId, saved.arrondissement)
            : undefined;
          if (arrondissement) {
            this.onArrondissementChange(arrondissement.id, true, saved);
          } else {
            if (saved?.arrondissement || saved?.sector || saved?.neighborhood) {
              this.territoryError = 'Les subdivisions enregistrées ne correspondent plus à cette ville. Veuillez les sélectionner à nouveau.';
            }
            this.finishTerritoryRestore(requestId);
          }
          return;
        }

        if (saved?.arrondissement) {
          this.territoryError = 'L’arrondissement enregistré n’existe plus dans cette ville.';
        }
        this.loadCitySectors(city, requestId, saved);
      },
      error: () => {
        if (requestId !== this.territoryRequestId) return;
        this.arrondissements = [];
        this.isLoadingArrondissements = false;
        this.territoryError = 'Impossible de charger le découpage territorial de cette ville.';
        this.finishTerritoryRestore(requestId);
      },
    });
  }

  onArrondissementChange(
    value: string | number | null,
    preserveDownstream = false,
    savedOverride?: SavedTerritories | null,
  ): void {
    const requestId = ++this.territoryRequestId;
    this.restoringEdit = preserveDownstream && this.editingId !== null;
    const saved = savedOverride ?? (preserveDownstream ? this.currentSavedTerritories() : null);
    const arrondissement = value === null
      ? undefined
      : this.arrondissements.find((item) => item.id === String(value));
    this.sectors = [];
    this.neighborhoods = [];
    this.territoryError = null;
    this.isLoadingSectors = false;
    this.isLoadingNeighborhoods = false;
    this.form = {
      ...this.form,
      arrondissement: arrondissement?.name ?? '',
      arrondissementId: arrondissement?.id ?? '',
      sector: '',
      sectorId: '',
      neighborhood: '',
      neighborhoodId: '',
    };
    this.syncDefaultPositionFromTerritory();
    if (!arrondissement) {
      if (value !== null) this.territoryError = 'L’arrondissement sélectionné n’est plus disponible.';
      this.finishTerritoryRestore(requestId);
      return;
    }

    this.isLoadingSectors = true;
    this.territoryService.getSectorsByArrondissement(arrondissement.id).subscribe({
      next: (sectors) => {
        if (requestId !== this.territoryRequestId || this.form.arrondissementId !== arrondissement.id) return;
        this.sectors = sectors.filter((sector) => this.sectorArrondissementId(sector) === arrondissement.id);
        this.isLoadingSectors = false;
        if (this.sectors.length) {
          const sector = saved
            ? this.findSavedTerritory(this.sectors, saved.sectorId, saved.sector)
            : undefined;
          if (sector) {
            this.onSectorChange(sector.id, true, saved);
          } else {
            if (saved?.sector || saved?.neighborhood) {
              this.territoryError = 'Le secteur ou le quartier enregistré ne correspond plus à cet arrondissement.';
            }
            this.finishTerritoryRestore(requestId);
          }
          return;
        }

        if (saved?.sector) {
          this.territoryError = 'Le secteur enregistré n’existe plus dans cet arrondissement.';
        }
        this.loadDirectNeighborhoodsForArrondissement(arrondissement.id, requestId, saved);
      },
      error: () => {
        if (requestId !== this.territoryRequestId) return;
        this.sectors = [];
        this.isLoadingSectors = false;
        this.territoryError = 'Impossible de charger les secteurs de cet arrondissement.';
        this.finishTerritoryRestore(requestId);
      },
    });
  }

  onSectorChange(
    value: string | number | null,
    preserveDownstream = false,
    savedOverride?: SavedTerritories | null,
  ): void {
    const requestId = ++this.territoryRequestId;
    this.restoringEdit = preserveDownstream && this.editingId !== null;
    const saved = savedOverride ?? (preserveDownstream ? this.currentSavedTerritories() : null);
    const sector = value === null ? undefined : this.sectors.find((item) => item.id === String(value));
    this.neighborhoods = [];
    this.territoryError = null;
    this.isLoadingNeighborhoods = false;
    this.form = {
      ...this.form,
      sector: sector?.name ?? '',
      sectorId: sector?.id ?? '',
      neighborhood: '',
      neighborhoodId: '',
    };
    this.syncDefaultPositionFromTerritory();
    if (!sector) {
      if (value !== null) this.territoryError = 'Le secteur sélectionné n’est plus disponible.';
      this.finishTerritoryRestore(requestId);
      return;
    }

    this.isLoadingNeighborhoods = true;
    this.territoryService.getNeighborhoodsBySector(sector.id).subscribe({
      next: (n) => {
        if (requestId !== this.territoryRequestId || this.form.sectorId !== sector.id) return;
        this.neighborhoods = n.filter((item) => item.sectorId === sector.id);
        this.isLoadingNeighborhoods = false;
        const neighborhood = saved
          ? this.findSavedTerritory(this.neighborhoods, saved.neighborhoodId, saved.neighborhood)
          : undefined;
        if (neighborhood) {
          this.form = {
            ...this.form,
            neighborhood: neighborhood.name,
            neighborhoodId: neighborhood.id,
          };
        } else if (saved?.neighborhood) {
          this.territoryError = 'Le quartier enregistré n’existe plus dans ce secteur.';
        }
        this.finishTerritoryRestore(requestId);
      },
      error: () => {
        if (requestId !== this.territoryRequestId) return;
        this.neighborhoods = [];
        this.isLoadingNeighborhoods = false;
        this.territoryError = 'Impossible de charger les quartiers de ce secteur.';
        this.finishTerritoryRestore(requestId);
      },
    });
  }

  onNeighborhoodChange(value: string | number | null): void {
    const neighborhood = value === null
      ? undefined
      : this.neighborhoods.find((item) => item.id === String(value));
    this.territoryError = null;
    this.form = {
      ...this.form,
      neighborhood: neighborhood?.name ?? '',
      neighborhoodId: neighborhood?.id ?? '',
    };
    this.syncDefaultPositionFromTerritory();
  }

  private loadCitySectors(city: City, requestId: number, saved: SavedTerritories | null): void {
    this.isLoadingSectors = true;
    this.territoryService.getAllSectors().subscribe({
      next: (sectors) => {
        if (requestId !== this.territoryRequestId || this.form.cityId !== city.id) return;
        this.sectors = sectors.filter((sector) =>
          !this.sectorArrondissementId(sector) && this.sectorCityId(sector) === city.id,
        );
        this.isLoadingSectors = false;
        const sector = saved
          ? this.findSavedTerritory(this.sectors, saved.sectorId, saved.sector)
          : undefined;
        if (sector) {
          this.onSectorChange(sector.id, true, saved);
          return;
        }
        if (saved?.sector) {
          this.territoryError = 'Le secteur enregistré n’existe plus dans cette ville.';
        }
        if (this.sectors.length) {
          if (saved?.neighborhood) {
            this.territoryError = 'Le quartier enregistré ne correspond plus au découpage de cette ville.';
          }
          this.finishTerritoryRestore(requestId);
          return;
        }
        this.loadDirectNeighborhoodsForCity(city.id, requestId, saved);
      },
      error: () => {
        if (requestId !== this.territoryRequestId) return;
        this.sectors = [];
        this.isLoadingSectors = false;
        this.territoryError = 'Impossible de charger les secteurs de cette ville.';
        this.finishTerritoryRestore(requestId);
      },
    });
  }

  private loadDirectNeighborhoodsForCity(cityId: string, requestId: number, saved: SavedTerritories | null): void {
    this.isLoadingNeighborhoods = true;
    this.territoryService.getAllNeighborhoods().subscribe({
      next: (neighborhoods) => {
        if (requestId !== this.territoryRequestId || this.form.cityId !== cityId) return;
        this.neighborhoods = neighborhoods.filter((item) =>
          !item.sectorId && !item.arrondissementId && item.cityId === cityId,
        );
        this.restoreNeighborhood(saved, requestId);
      },
      error: () => {
        if (requestId !== this.territoryRequestId) return;
        this.neighborhoods = [];
        this.isLoadingNeighborhoods = false;
        this.territoryError = 'Impossible de charger les quartiers de cette ville.';
        this.finishTerritoryRestore(requestId);
      },
    });
  }

  private loadDirectNeighborhoodsForArrondissement(
    arrondissementId: string,
    requestId: number,
    saved: SavedTerritories | null,
  ): void {
    this.isLoadingNeighborhoods = true;
    this.territoryService.getAllNeighborhoods().subscribe({
      next: (neighborhoods) => {
        if (requestId !== this.territoryRequestId || this.form.arrondissementId !== arrondissementId) return;
        this.neighborhoods = neighborhoods.filter((item) =>
          !item.sectorId && item.arrondissementId === arrondissementId,
        );
        this.restoreNeighborhood(saved, requestId);
      },
      error: () => {
        if (requestId !== this.territoryRequestId) return;
        this.neighborhoods = [];
        this.isLoadingNeighborhoods = false;
        this.territoryError = 'Impossible de charger les quartiers de cet arrondissement.';
        this.finishTerritoryRestore(requestId);
      },
    });
  }

  private restoreNeighborhood(saved: SavedTerritories | null, requestId: number): void {
    this.isLoadingNeighborhoods = false;
    const neighborhood = saved
      ? this.findSavedTerritory(this.neighborhoods, saved.neighborhoodId, saved.neighborhood)
      : undefined;
    if (neighborhood) {
      this.form = {
        ...this.form,
        neighborhood: neighborhood.name,
        neighborhoodId: neighborhood.id,
      };
    } else if (saved?.neighborhood) {
      this.territoryError = 'Le quartier enregistré ne correspond plus au découpage de cette ville.';
    }
    this.finishTerritoryRestore(requestId);
  }

  private currentSavedTerritories(): SavedTerritories {
    return {
      arrondissement: this.form.arrondissement,
      arrondissementId: this.form.arrondissementId,
      sector: this.form.sector,
      sectorId: this.form.sectorId,
      neighborhood: this.form.neighborhood,
      neighborhoodId: this.form.neighborhoodId,
    };
  }

  private findSavedTerritory<T extends { id: string; name: string }>(
    items: T[],
    id: string,
    name: string,
  ): T | undefined {
    if (id) return items.find((item) => item.id === id);
    const matches = items.filter((item) => item.name === name);
    return matches.length === 1 ? matches[0] : undefined;
  }

  private arrondissementCityId(arrondissement: Arrondissement): string {
    return arrondissement.cityId || arrondissement.city?.id || '';
  }

  private sectorArrondissementId(sector: Sector): string {
    return sector.arrondissementId || sector.arrondissement?.id || '';
  }

  private sectorCityId(sector: Sector): string {
    return sector.cityId || sector.arrondissement?.cityId || sector.arrondissement?.city?.id || '';
  }

  private finishTerritoryRestore(requestId: number): void {
    if (this.restoringEdit && requestId === this.territoryRequestId) {
      this.originalForm = JSON.parse(JSON.stringify(this.form));
      this.restoringEdit = false;
    }
  }

  addressSummary(address: ServiceLocation['address']): string {
    return [address.neighborhood, address.sector, address.arrondissement, address.city]
      .filter((part): part is string => !!part)
      .join(', ');
  }

  setField<K extends keyof ServiceLocationForm>(field: K, value: ServiceLocationForm[K]): void {
    this.form = { ...this.form, [field]: value };
  }

  // ── Position GPS (carte Leaflet, même convention que profile.ts) ────────

  private initLocationMap(container: HTMLDivElement): void {
    const position = this.positionFor(this.form);
    const center = position ?? this.DEFAULT_MAP_CENTER;

    this.locationMap = L.map(container, { center, zoom: 15, zoomControl: true });
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '© OpenStreetMap', maxZoom: 19,
    }).addTo(this.locationMap);

    if (position) this.setLocationMarker(position);
    this.locationMap.on('click', (e: L.LeafletMouseEvent) => {
      this.applyPosition(e.latlng.lat, e.latlng.lng);
    });

    setTimeout(() => this.locationMap?.invalidateSize(), 200);
  }

  private setLocationMarker(position: [number, number]): void {
    if (!this.locationMap) return;
    if (this.locationMarker) {
      this.locationMarker.setLatLng(position);
      return;
    }

    const pinIcon = L.icon({
      iconUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-icon.png',
      iconRetinaUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-icon-2x.png',
      shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-shadow.png',
      iconSize: [25, 41],
      iconAnchor: [12, 41],
      popupAnchor: [1, -34],
      shadowSize: [41, 41],
    });
    this.locationMarker = L.marker(position, { draggable: true, icon: pinIcon }).addTo(this.locationMap);
    this.locationMarker.on('dragend', () => {
      const pos = this.locationMarker?.getLatLng();
      if (!pos) return;
      this.applyPosition(pos.lat, pos.lng);
    });
  }

  private applyPosition(lat: number, lng: number): void {
    this.form = { ...this.form, latitude: lat, longitude: lng };
    this.setLocationMarker([lat, lng]);
    this.locationMap?.setView([lat, lng], this.locationMap.getZoom());
  }

  private syncDefaultPositionFromTerritory(): void {
    if (this.restoringEdit) return;

    const selectedUnits = [
      this.neighborhoods.find((unit) => unit.id === this.form.neighborhoodId),
      this.sectors.find((unit) => unit.id === this.form.sectorId),
      this.arrondissements.find((unit) => unit.id === this.form.arrondissementId),
      this.cities.find((unit) => unit.id === this.form.cityId),
    ];
    const position = selectedUnits
      .map((unit) => this.positionFor(unit))
      .find((coordinates): coordinates is [number, number] => coordinates !== null);

    if (position) {
      this.applyPosition(position[0], position[1]);
      return;
    }

    this.form = { ...this.form, latitude: null, longitude: null };
    this.locationMarker?.remove();
    this.locationMarker = undefined;
    this.locationMap?.setView(this.DEFAULT_MAP_CENTER, 15);
  }

  private positionFor(
    unit: { latitude?: number | null; longitude?: number | null } | null | undefined,
  ): [number, number] | null {
    const latitude = unit?.latitude;
    const longitude = unit?.longitude;
    if (
      typeof latitude !== 'number'
      || !Number.isFinite(latitude)
      || latitude < -90
      || latitude > 90
      || typeof longitude !== 'number'
      || !Number.isFinite(longitude)
      || longitude < -180
      || longitude > 180
      || (latitude === 0 && longitude === 0)
    ) {
      return null;
    }
    return [latitude, longitude];
  }

  useMyLocation(): void {
    if (this.isLocatingMe) return;
    if (!navigator.geolocation) {
      this.notificationService.showInfo('Info', "La géolocalisation n'est pas disponible sur cet appareil.");
      return;
    }
    if (!window.isSecureContext) {
      this.notificationService.showInfo(
        'Géolocalisation indisponible',
        "La géolocalisation nécessite une connexion sécurisée (HTTPS). Placez votre position manuellement sur la carte en attendant.",
      );
      return;
    }
    this.isLocatingMe = true;
    navigator.geolocation.getCurrentPosition(
      (position) => {
        this.isLocatingMe = false;
        this.applyPosition(position.coords.latitude, position.coords.longitude);
        this.notificationService.showSuccess('Position détectée', "Votre position a été placée sur la carte — n'oubliez pas d'enregistrer.");
      },
      (error) => {
        this.isLocatingMe = false;
        const detail = error.code === error.PERMISSION_DENIED
          ? "Vous avez refusé l'accès à votre position — autorisez la géolocalisation dans les réglages de votre navigateur, ou placez votre position manuellement sur la carte."
          : "Impossible d'obtenir votre position. Placez-la manuellement sur la carte.";
        this.notificationService.showInfo('Géolocalisation indisponible', detail);
      },
      { enableHighAccuracy: true, timeout: 10000 },
    );
  }

  // ── Formulaire création/édition ─────────────────────────────────────────

  ouvrirCreation(): void {
    this.editingId = null;
    this.form = { ...EMPTY_FORM };
    this.originalForm = null;
    this.territoryError = this.territoryCatalogError;
    this.restoringEdit = false;
    this.territoryRequestId++;
    this.arrondissements = [];
    this.sectors = [];
    this.neighborhoods = [];
    this.showForm = true;
  }

  ouvrirEdition(loc: ServiceLocation): void {
    this.editingId = loc._id;
    this.restoringEdit = false;
    const cityMatches = this.cities.filter((city) => city.name === loc.address.city);
    const city = loc.address.cityId
      ? this.cities.find((item) => item.id === loc.address.cityId)
      : cityMatches.length === 1 ? cityMatches[0] : undefined;
    this.form = {
      name: loc.name,
      type: loc.type,
      city: city?.name ?? loc.address.city,
      cityId: city?.id ?? '',
      arrondissement: loc.address.arrondissement ?? '',
      arrondissementId: loc.address.arrondissementId ?? '',
      sector: loc.address.sector ?? '',
      sectorId: loc.address.sectorId ?? '',
      neighborhood: loc.address.neighborhood ?? '',
      neighborhoodId: loc.address.neighborhoodId ?? '',
      street: loc.address.street ?? '',
      doorNumber: loc.address.doorNumber ?? '',
      doorColor: loc.address.doorColor ?? '',
      postalCode: loc.address.postalCode ?? '',
      latitude: loc.address.latitude ?? null,
      longitude: loc.address.longitude ?? null,
      onSiteContactName: loc.onSiteContactName ?? '',
      onSiteContactPhone: loc.onSiteContactPhone ?? '',
      accessInstructions: loc.accessInstructions ?? '',
    };
    this.showDetail = false;
    this.showForm = true;
    if (city) {
      this.onCityChange(city.id, true);
    } else {
      this.territoryError = cityMatches.length > 1
        ? 'Plusieurs villes portent ce nom. Sélectionnez la bonne ville avant de continuer.'
        : 'La ville enregistrée n’est plus disponible. Sélectionnez une ville avant de continuer.';
      this.originalForm = JSON.parse(JSON.stringify(this.form));
    }
  }

  fermerForm(): void {
    this.showForm = false;
    // Le conteneur Leaflet disparaît avec le drawer (@if) — détruire l'instance pour
    // qu'une réouverture (création ou édition suivante) réinitialise une carte propre,
    // centrée sur la bonne position, plutôt que de garder une référence à un nœud DOM
    // déjà retiré.
    this.locationMap?.remove();
    this.locationMap = undefined;
    this.locationMarker = undefined;
  }

  enregistrer(): void {
    const { name, type, city, cityId } = this.form;
    if (!name.trim() || !type) {
      this.notificationService.showError('Erreur', 'Le nom et le type de lieu sont obligatoires.');
      return;
    }
    if (!city || !cityId) {
      this.notificationService.showError('Erreur', 'Veuillez sélectionner une ville.');
      return;
    }
    if (this.territoryError) {
      this.notificationService.showError('Erreur', this.territoryError);
      return;
    }
    if (this.isLoadingTerritory) {
      this.notificationService.showError('Erreur', 'Veuillez attendre le chargement du découpage territorial.');
      return;
    }
    if (this.showArrondissementField && !this.form.arrondissementId) {
      this.notificationService.showError('Erreur', 'Veuillez sélectionner un arrondissement.');
      return;
    }
    if (this.showSectorField && !this.form.sectorId) {
      this.notificationService.showError('Erreur', 'Veuillez sélectionner un secteur.');
      return;
    }
    if (this.showNeighborhoodField && !this.form.neighborhoodId) {
      this.notificationService.showError('Erreur', 'Veuillez sélectionner un quartier.');
      return;
    }
    if (this.form.latitude == null || this.form.longitude == null) {
      this.notificationService.showError(
        'Erreur',
        "La position GPS exacte est obligatoire — placez le repère sur la carte ou utilisez votre position actuelle, pour que le collecteur retrouve précisément ce lieu.",
      );
      return;
    }

    const payload: CreateServiceLocationPayload = {
      name: name.trim(),
      type: type as ServiceLocationType,
      address: {
        city,
        cityId,
        ...(this.form.arrondissementId ? {
          arrondissement: this.form.arrondissement,
          arrondissementId: this.form.arrondissementId,
        } : {}),
        ...(this.form.sectorId ? {
          sector: this.form.sector,
          sectorId: this.form.sectorId,
        } : {}),
        ...(this.form.neighborhoodId ? {
          neighborhood: this.form.neighborhood,
          neighborhoodId: this.form.neighborhoodId,
        } : {}),
        street: this.form.street.trim() || undefined,
        doorNumber: this.form.doorNumber.trim() || undefined,
        doorColor: this.form.doorColor.trim() || undefined,
        postalCode: this.form.postalCode.trim() || undefined,
        latitude: this.form.latitude ?? undefined,
        longitude: this.form.longitude ?? undefined,
      },
      onSiteContactName: this.form.onSiteContactName.trim() || undefined,
      onSiteContactPhone: normalizePhone(this.form.onSiteContactPhone) || undefined,
      accessInstructions: this.form.accessInstructions.trim() || undefined,
    };

    this.isSaving = true;
    const requete = this.editingId
      ? this.serviceLocationService.update$(this.editingId, payload)
      : this.serviceLocationService.create$(payload);

    requete.subscribe({
      next: () => {
        this.notificationService.showSuccess('Succès', this.editingId ? 'Lieu modifié avec succès.' : 'Lieu ajouté avec succès.');
        this.isSaving = false;
        this.showForm = false;
        this.charger();
      },
      error: (err: any) => {
        this.isSaving = false;
        this.notificationService.showError('Erreur', err?.error?.error?.message ?? "Impossible d'enregistrer ce lieu.");
      },
    });
  }

  // ── Détail ───────────────────────────────────────────────────────────

  voir(loc: ServiceLocation): void {
    this.detailLocation = loc;
    this.showDetail = true;
  }

  fermerDetail(): void {
    this.showDetail = false;
    this.detailLocation = null;
  }

  modifierDepuisDetail(): void {
    if (!this.detailLocation) return;
    this.ouvrirEdition(this.detailLocation);
  }

  // ── QR code du lieu (Phase 9) ────────────────────────────────────────

  voirQrCode(loc: ServiceLocation): void {
    this.qrCodeLocation = loc;
    this.qrCodeDataUrl = null;
    this.showQrCode = true;
    this.isLoadingQrCode = true;
    this.serviceLocationService.getQrCode$(loc._id).subscribe({
      next: ({ data }) => {
        this.qrCodeDataUrl = data.qrCode;
        this.isLoadingQrCode = false;
      },
      error: () => {
        this.isLoadingQrCode = false;
        this.notificationService.showError('Erreur', 'Impossible de générer le QR code de ce lieu.');
        this.showQrCode = false;
      },
    });
  }

  fermerQrCode(): void {
    this.showQrCode = false;
    this.qrCodeLocation = null;
    this.qrCodeDataUrl = null;
  }

  // ── Désactivation ────────────────────────────────────────────────────

  async desactiver(loc: ServiceLocation): Promise<void> {
    if (this.isDeleting) return;
    const ok = await this.confirmDialog.confirm({
      title: `Désactiver "${loc.name}" ?`,
      message: 'Ce lieu de service ne sera plus proposé pour de nouvelles collectes ou de nouveaux abonnements.',
      variant: 'danger',
      confirmLabel: 'Désactiver',
    });
    if (!ok) return;

    this.isDeleting = true;
    this.serviceLocationService.delete$(loc._id).subscribe({
      next: () => {
        this.isDeleting = false;
        this.notificationService.showSuccess('Succès', 'Lieu désactivé.');
        this.charger();
      },
      error: (err: any) => {
        this.isDeleting = false;
        this.notificationService.showError('Erreur', err?.error?.error?.message ?? 'Impossible de désactiver ce lieu.');
      },
    });
  }

  // ── Libellés / icônes ────────────────────────────────────────────────

  typeLabel(type: ServiceLocationType): string {
    return this.typeOptions.find((t) => t.value === type)?.label ?? type;
  }

  typeIcon(type: ServiceLocationType): string {
    return this.typeOptions.find((t) => t.value === type)?.icon ?? 'place';
  }

  coverageLabel(status: ServiceLocation['coverageStatus']): string {
    if (status === 'covered') return 'Couvert';
    if (status === 'not_covered') return 'Non couvert';
    return 'Vérification en cours';
  }

  coverageClass(status: ServiceLocation['coverageStatus']): string {
    if (status === 'covered') return 'sl-badge--success';
    if (status === 'not_covered') return 'sl-badge--danger';
    return 'sl-badge--pending';
  }

  statusLabel(status: ServiceLocation['status']): string {
    return status === 'active' ? 'Actif' : 'Inactif';
  }

  statusClass(status: ServiceLocation['status']): string {
    return status === 'active' ? 'sl-badge--success' : 'sl-badge--neutral';
  }
}
