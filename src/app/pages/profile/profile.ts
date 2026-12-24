import { Component, ElementRef, OnDestroy, OnInit, ViewChild } from "@angular/core";
import * as L from "leaflet";

import { FormsModule } from "@angular/forms";
import { AuthService } from "../../services/auth.service";
import { RegisterUserData, User } from "../../models/user.model";
import { NotificationService } from "../../services/notification.service";
import QRCode from "qrcode";
import jsPDF  from "jspdf";
import {
  Arrondissement,
  City,
  Country,
  Quartier,
  Sector,
} from "../../models/countries-org.model";
import { TerritoryHttpService } from "../../services/territory-http.service";
import { SharedService } from "../../services/shared-service";
import { PhoneInputDirective } from "../../shared/phone-input.directive";
import { TerritorySelectComponent, toTerritoryOptions } from "../../shared/territory-select/territory-select";
import { toSearchOptions } from "../../shared/search-select/search-select";
import { forkJoin } from "rxjs";
import { PersonalDataPanel } from "../../shared/personal-data-panel/personal-data-panel";
import { Breadcrumb, BreadcrumbItem } from "../../shared/breadcrumb/breadcrumb";
import { dashboardLabelForRole, dashboardRouteForRole } from "../../shared/notification-route.util";
import { PageHeroComponent } from '../../shared/page-hero/page-hero';

@Component({
  selector: "app-profile",
  imports: [PageHeroComponent, FormsModule, PhoneInputDirective, TerritorySelectComponent, PersonalDataPanel, Breadcrumb],
  templateUrl: "./profile.html",
  styleUrl: "./profile.css",
})
export class Profile implements OnInit, OnDestroy {
  readonly toTerritoryOptions = toTerritoryOptions;
  /** Options mises en cache, valeurs en chaîne (comme selectedCountryId). */
  readonly toSearchOptions = toSearchOptions;

  userData: RegisterUserData = {
    _id: "",
    id: "",
    userId: "",
    subscribedAgencyId: "",
    firstName: "",
    lastName: "",
    email: "",
    password: "",
    phone: "",
    role: "",
    address: {
      arrondissement: "",
      sector: "",
      street: "",
      doorNumber: "",
      doorColor: "",
      neighborhood: "",
      city: "",
      postalCode: "",
      latitude: 0,
      longitude: 0,
    },
    acceptTerms: true,
    receiveOffers: false,
    agencyId: "",
    status: "",
    nbGestionnaires: 0,
    isOwnerAgency: false,
    slogan: "",
    longitude: 0,
    latitude: 0,
    agencyName: "",
    agencyDescription: "",
    createdAt: "",
    updatedAt: "",
    isActive: true,
    avatar: "",
    commune: {
      name: "",
      region: "",
      province: "",
    },
    agency: {
      name: "",
      agencyDescription: "",
      zoneActivite: [],
      client: "",
      collector: "",
      slogan: "",
      gestionnaires: [],
      owner: "",
      documents: [],
      status: "active",
      longitude: 0,
      latitude: 0,
    },
  };

  arrondissementss: Arrondissement[] = [];
  cities: City[] = [];
  countries: Country[] = [];
  secteurss: Sector[] = [];
  quartierss: Quartier[] = [];
  validationErrors: { [key: string]: string[] } = {};
  generalError: string = "";
  isLoadingCities = false;
  territoryError = "";
  selectedCountryId = "";
  private allArrondissements: Arrondissement[] = [];
  private allSectors: Sector[] = [];
  private allNeighborhoods: Quartier[] = [];

  user: any;

  get breadcrumbItems(): BreadcrumbItem[] {
    const role = this.user?.role;
    return [
      { label: dashboardLabelForRole(role), route: dashboardRouteForRole(role), icon: 'home' },
      { label: 'Mon profil' },
    ];
  }

  /** Initiales affichées à la place d'une photo quand l'utilisateur n'en a pas. */
  get initiales(): string {
    const i = ((this.user?.firstName || '').trim()[0] || '') + ((this.user?.lastName || '').trim()[0] || '');
    return i.toUpperCase() || '?';
  }

  // Pour agency
  allServices: string[] = [
    "Collecte ménagère",
    "Recyclage",
    "Collecte industrielle",
    "Collecte spéciale",
    "Traitement déchets dangereux",
  ];
  isLoading: boolean = false;
  currentUserId: string | null = null;
  /** Instantané des données chargées depuis le serveur — sert à griser le bouton
   * "Modifier le compte" tant qu'aucun champ du formulaire n'a réellement changé. */
  private originalUserData: RegisterUserData | null = null;

  private profileMap?: L.Map;
  private profileMarker?: L.Marker;
  isLocatingMe = false;
  @ViewChild('profileMapEl') set profileMapEl(el: ElementRef<HTMLDivElement> | undefined) {
    if (el && !this.profileMap) this._initProfileMap(el.nativeElement);
  }

  constructor(
    private authService: AuthService,
    private notificationService: NotificationService,
    private territoryService: TerritoryHttpService,
    private sharedService: SharedService
  ) {}

  ngOnInit(): void {
    this.currentUserId = this.authService.getCurrentUser()?._id!;
    if(this.currentUserId){
      this.getAllCountries(() => this.getUser(this.currentUserId!));
    }
  }

  ngOnDestroy(): void {
    this.profileMap?.remove();
  }

  // generer code qr en image
  generateQRCode(data: string): string {
    // Utiliser une API tierce pour générer le QR code
    return data ? data : "Pas de code QR généré";
  }
  renewQRCode(clientId: string) {
    console.log("renewQRCode clientId>>>>>>>>>>>",clientId);
    this.authService.generateQRCode(clientId).subscribe({
      next:(response)=>{
        this.getUser(this.currentUserId!);
        console.log("Générer QR code", response);
      }
    });
  }
  // generer code qr en pdf
  async downloadQRCodePDF(data: string) {
    if (!data) {
      console.error("Donnée QR vide");
      return;
    }
    try {
      // Génère le QR code en base64 PNG
      const qrCodeDataUrl = await QRCode.toDataURL(data, {
        width: 256,
        margin: 2,
      });
      const doc = new jsPDF();
      doc.setFontSize(18);
      doc.text("Votre QR Code", 20, 20);
      // Ajoute l'image au PDF
      doc.addImage(qrCodeDataUrl, "PNG", 40, 40, 120, 120);
      doc.save("qrcode.pdf");
    } catch (err) {
      console.error("Erreur lors de la génération du PDF QR:", err);
    }
  }


  getUser(userID: string) {
    this.authService.getUserProfile(userID).subscribe((response: RegisterUserData | null) => {
      this.user = response?.data;
      if (!this.user) return;
      this.userData = this.user as RegisterUserData;
      const address = this.userData.address;
      this.userData.address = Object.assign(
        {
          countryId: "",
          cityId: "",
          arrondissement: "",
          arrondissementId: "",
          sector: "",
          sectorId: "",
          street: "",
          doorNumber: "",
          doorColor: "",
          neighborhood: "",
          neighborhoodId: "",
          city: "",
          postalCode: "",
          latitude: 0,
          longitude: 0,
        },
        address,
      );
      if (this.userData.address.city) {
        const city = this.cities.find((item) => item.id === this.userData.address.cityId)
          ?? this.cities.find((item) => item.name === this.userData.address.city
            && (!this.userData.address.countryId || this.idPaysVille(item) === this.userData.address.countryId));
        this.selectedCountryId = this.userData.address.countryId || (city ? this.idPaysVille(city) : "");
        this.onCityChange(city?.name || this.userData.address.city, true);
      }
      this.originalUserData = JSON.parse(JSON.stringify(this.userData));
      if (this.profileMap) {
        this._setProfileMarkerPosition(
          this.userData.address.latitude || this.DEFAULT_MAP_CENTER[0],
          this.userData.address.longitude || this.DEFAULT_MAP_CENTER[1],
        );
      }
    });
    console.log("Current User", this.user);
  }

  private readonly DEFAULT_MAP_CENTER: [number, number] = [12.3714, -1.5197];

  private _initProfileMap(container: HTMLDivElement): void {
    const lat = this.userData.address.latitude || this.DEFAULT_MAP_CENTER[0];
    const lng = this.userData.address.longitude || this.DEFAULT_MAP_CENTER[1];

    this.profileMap = L.map(container, { center: [lat, lng], zoom: 15, zoomControl: true });
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '© OpenStreetMap', maxZoom: 19,
    }).addTo(this.profileMap);

    const pinIcon = L.icon({
      iconUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-icon.png',
      iconRetinaUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-icon-2x.png',
      shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-shadow.png',
      iconSize: [25, 41],
      iconAnchor: [12, 41],
      popupAnchor: [1, -34],
      shadowSize: [41, 41],
    });
    this.profileMarker = L.marker([lat, lng], { draggable: true, icon: pinIcon }).addTo(this.profileMap);
    this.profileMarker.on('dragend', () => {
      const pos = this.profileMarker!.getLatLng();
      this._applyPosition(pos.lat, pos.lng);
    });
    this.profileMap.on('click', (e: L.LeafletMouseEvent) => {
      this._applyPosition(e.latlng.lat, e.latlng.lng);
    });

    setTimeout(() => this.profileMap?.invalidateSize(), 200);
  }

  private _setProfileMarkerPosition(lat: number, lng: number): void {
    this.profileMarker?.setLatLng([lat, lng]);
    this.profileMap?.setView([lat, lng], this.profileMap.getZoom());
  }

  private _applyPosition(lat: number, lng: number): void {
    this.userData.address.latitude = lat;
    this.userData.address.longitude = lng;
    this._setProfileMarkerPosition(lat, lng);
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
        this._applyPosition(position.coords.latitude, position.coords.longitude);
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

  getRoleLabel(role: string): string {
    const roleLabels: { [key: string]: string } = {
      client: "Client",
      agency: "Agence",
      collector: "Collecteur",
      municipality: "Mairie",
    };
    return roleLabels[role] || role;
  }

      

  //Edit agency
  edit: boolean = false;
  get citiesForSelectedCountry(): City[] {
    return this.cities.filter((city) => this.idPaysVille(city) === this.selectedCountryId);
  }

  onCountryChange(value: string | number | null): void {
    this.selectedCountryId = value === null ? "" : String(value);
    this.userData.address.city = "";
    this.reinitialiserNiveauxTerritoriaux();
    this.arrondissementss = [];
    this.secteurss = [];
    this.quartierss = [];
    this.territoryError = "";
  }

  onArrondissementChange(value: string | number | null): void {
    const arrondissement = value === null ? "" : String(value);
    this.userData.address.arrondissement = arrondissement;
    this.userData.address.sector = "";
    this.userData.address.neighborhood = "";
    this.secteurss = [];
    this.quartierss = [];
    const selected = this.arrondissementss.find((item) => item.name === arrondissement);
    if (!selected) return;
    this.chargerNiveauxArrondissement(selected);
  }

  onSecteurChange(value: string | number | null): void {
    const secteur = value === null ? "" : String(value);
    this.userData.address.sector = secteur;
    this.userData.address.neighborhood = "";
    this.quartierss = [];
    const selected = this.secteurss.find((item) => item.name === secteur);
    if (!selected) return;
    this.quartierss = this.allNeighborhoods.filter((item) => this.idSecteurQuartier(item) === selected.id);
    this.restaurerQuartier("");
  }

  onCityChange(value: string | number | null, preserveSelection = false): void {
    const city = value === null ? "" : String(value);
    const arrondissementEnregistre = preserveSelection ? this.userData.address.arrondissement : "";
    const secteurEnregistre = preserveSelection ? this.userData.address.sector : "";
    const quartierEnregistre = preserveSelection ? this.userData.address.neighborhood : "";
    this.userData.address.city = city;
    if (!preserveSelection) this.reinitialiserNiveauxTerritoriaux();
    this.arrondissementss = [];
    this.secteurss = [];
    this.quartierss = [];
    this.territoryError = "";
    if (!city) return;

    const cityObj = this.citiesForSelectedCountry.find((item) => item.name === city);
    if (!cityObj?.id) {
      if (!preserveSelection) this.reinitialiserNiveauxTerritoriaux();
      this.territoryError = "Cette ville n’est pas disponible dans le découpage territorial.";
      return;
    }

    this.arrondissementss = this.allArrondissements.filter(
      (item) => this.idVilleArrondissement(item) === cityObj.id,
    );
    if (this.arrondissementss.length) {
      const arrondissement = this.arrondissementss.find((item) => item.name === arrondissementEnregistre);
      if (arrondissement) {
        this.userData.address.arrondissement = arrondissement.name;
        this.chargerNiveauxArrondissement(arrondissement, secteurEnregistre, quartierEnregistre);
      } else {
        this.reinitialiserNiveauxTerritoriaux();
      }
      return;
    }

    this.userData.address.arrondissement = "";
    this.chargerSecteursVille(cityObj.id, secteurEnregistre, quartierEnregistre);
  }

  private chargerNiveauxArrondissement(
    arrondissement: Arrondissement,
    secteurEnregistre = "",
    quartierEnregistre = "",
  ): void {
    this.secteurss = this.allSectors.filter((item) => this.idArrondissementSecteur(item) === arrondissement.id);
    if (this.secteurss.length) {
      const secteur = this.secteurss.find((item) => item.name === secteurEnregistre);
      if (secteur) {
        this.userData.address.sector = secteur.name;
        this.quartierss = this.allNeighborhoods.filter((item) => this.idSecteurQuartier(item) === secteur.id);
        this.restaurerQuartier(quartierEnregistre);
      } else {
        this.userData.address.sector = "";
        this.userData.address.neighborhood = "";
        this.quartierss = [];
      }
      return;
    }

    this.userData.address.sector = "";
    this.chargerQuartiersDirectsArrondissement(arrondissement.id, quartierEnregistre);
  }

  private chargerSecteursVille(cityId: string, secteurEnregistre = "", quartierEnregistre = ""): void {
    this.secteurss = this.allSectors.filter(
      (item) => !this.idArrondissementSecteur(item) && this.idVilleSecteur(item) === cityId,
    );
    if (this.secteurss.length) {
      const secteur = this.secteurss.find((item) => item.name === secteurEnregistre);
      if (secteur) {
        this.userData.address.sector = secteur.name;
        this.quartierss = this.allNeighborhoods.filter((item) => this.idSecteurQuartier(item) === secteur.id);
        this.restaurerQuartier(quartierEnregistre);
      } else {
        this.userData.address.sector = "";
        this.userData.address.neighborhood = "";
      }
      return;
    }

    this.userData.address.sector = "";
    this.chargerQuartiersDirectsVille(cityId, quartierEnregistre);
  }

  private chargerQuartiersDirectsVille(cityId: string, quartierEnregistre: string): void {
    this.quartierss = this.allNeighborhoods.filter(
      (item) => !this.idSecteurQuartier(item) && !this.idArrondissementQuartier(item) && this.idVilleQuartier(item) === cityId,
    );
    this.restaurerQuartier(quartierEnregistre);
  }

  private chargerQuartiersDirectsArrondissement(arrondissementId: string, quartierEnregistre: string): void {
    this.quartierss = this.allNeighborhoods.filter(
      (item) => !this.idSecteurQuartier(item) && this.idArrondissementQuartier(item) === arrondissementId,
    );
    this.restaurerQuartier(quartierEnregistre);
  }

  private restaurerQuartier(nom: string): void {
    this.userData.address.neighborhood = this.quartierss.some((item) => item.name === nom) ? nom : "";
  }

  private reinitialiserNiveauxTerritoriaux(): void {
    this.userData.address.arrondissement = "";
    this.userData.address.sector = "";
    this.userData.address.neighborhood = "";
  }

  private idPaysVille(city: City): string {
    return city.countryId || city.country?.id || "";
  }

  private idVilleArrondissement(arrondissement: Arrondissement): string {
    return arrondissement.cityId || arrondissement.city?.id || "";
  }

  private idArrondissementSecteur(sector: Sector): string {
    return sector.arrondissementId || sector.arrondissement?.id || "";
  }

  private idVilleSecteur(sector: Sector): string {
    return sector.cityId || sector.arrondissement?.cityId || sector.arrondissement?.city?.id || "";
  }

  private idSecteurQuartier(quartier: Quartier): string {
    return quartier.sectorId || quartier.sector?.id || "";
  }

  private idArrondissementQuartier(quartier: Quartier): string {
    return quartier.arrondissementId || quartier.sector?.arrondissementId || quartier.sector?.arrondissement?.id || "";
  }

  private idVilleQuartier(quartier: Quartier): string {
    return quartier.cityId || quartier.sector?.cityId || quartier.sector?.arrondissement?.cityId
      || quartier.sector?.arrondissement?.city?.id || "";
  }

  getAllCountries(onDone?: () => void): void {
    this.isLoadingCities = true;
    this.territoryError = "";
    forkJoin({
      countries: this.territoryService.getCountries(),
      cities: this.territoryService.getAllCities(),
      arrondissements: this.territoryService.getAllArrondissements(),
      sectors: this.territoryService.getAllSectors(),
      neighborhoods: this.territoryService.getAllNeighborhoods(),
    }).subscribe({
      next: ({ countries, cities, arrondissements, sectors, neighborhoods }) => {
        this.countries = countries;
        this.cities = cities;
        this.allArrondissements = arrondissements;
        this.arrondissementss = [];
        this.allSectors = sectors;
        this.allNeighborhoods = neighborhoods;
        this.isLoadingCities = false;
        onDone?.();
      },
      error: () => {
        this.countries = [];
        this.cities = [];
        this.allArrondissements = [];
        this.arrondissementss = [];
        this.allSectors = [];
        this.allNeighborhoods = [];
        this.isLoadingCities = false;
        this.territoryError = "Impossible de charger la liste des pays et des villes.";
        onDone?.();
      },
    });
  }

  isButtonDisabled(): boolean {
    if (this.isLoading || this.isLoadingCities) return true;
    return !this.hasUnsavedChanges();
  }

  private validerAdresseTerritoriale(): boolean {
    if (this.territoryError || !this.selectedCountryId
      || !this.citiesForSelectedCountry.some((city) => city.name === this.userData.address.city)) {
      this.notificationService.showError("Erreur", "Veuillez sélectionner un pays et une ville disponibles.");
      return false;
    }
    if (this.arrondissementss.length
      && !this.arrondissementss.some((item) => item.name === this.userData.address.arrondissement)) {
      this.notificationService.showError("Erreur", "Veuillez sélectionner un arrondissement.");
      return false;
    }
    if (this.secteurss.length && !this.secteurss.some((item) => item.name === this.userData.address.sector)) {
      this.notificationService.showError("Erreur", "Veuillez sélectionner un secteur.");
      return false;
    }
    if (this.quartierss.length && !this.quartierss.some((item) => item.name === this.userData.address.neighborhood)) {
      this.notificationService.showError("Erreur", "Veuillez sélectionner un quartier.");
      return false;
    }
    return true;
  }

  /** Vrai si au moins un champ du formulaire diffère de l'instantané pris au
   * chargement (voir getUser) — le bouton "Modifier le compte" reste grisé tant
   * qu'aucun champ n'a réellement été modifié. */
  private hasUnsavedChanges(): boolean {
    if (!this.originalUserData) return true;
    return JSON.stringify(this.userData) !== JSON.stringify(this.originalUserData);
  }
  private handleRegistrationError(
    error: string | { [key: string]: string[] } | undefined,
    fallbackMessage?: string
  ): void {
    this.validationErrors = {};
    this.generalError = "";

    if (typeof error === "object" && error !== null) {
      // Handle field-specific validation errors
      this.validationErrors = error;
      this.notificationService.showError(
        "Erreurs de validation",
        "Veuillez corriger les erreurs dans le formulaire"
      );
    } else if (typeof error === "string" && error.trim()) {
      // Handle general error message
      this.generalError = error;
      this.notificationService.showError("Erreur lors de l'inscription", error);
    } else {
      // Handle fallback error
      const message = fallbackMessage || "Une erreur inconnue s'est produite";
      this.generalError = message;
      this.notificationService.showError(
        "Erreur lors de l'inscription",
        message
      );
    }
  }

  onUpdateUser(): void {
    if (this.isLoading || this.isLoadingCities) return;
    if (!this.validerAdresseTerritoriale()) return;
    console.log("[DEBUG] onRegister() appelée");
    console.log("[DEBUG] Données utilisateur:", this.userData);

    // Clear previous errors
    this.validationErrors = {};
    this.generalError = "";

    console.log(
      "[DEBUG] Validation réussie, démarrage inscription...",
      this.userData
    );

    // Handle AGENCY role using the unified register method

    const ville = this.citiesForSelectedCountry.find((item) => item.name === this.userData.address.city);
    const arrondissement = this.arrondissementss.find((item) => item.name === this.userData.address.arrondissement);
    const secteur = this.secteurss.find((item) => item.name === this.userData.address.sector);
    const quartier = this.quartierss.find((item) => item.name === this.userData.address.neighborhood);
    this.userData.address.countryId = this.selectedCountryId;
    this.userData.address.cityId = ville?.id || "";
    this.userData.address.arrondissementId = arrondissement?.id || "";
    this.userData.address.sectorId = secteur?.id || "";
    this.userData.address.neighborhoodId = quartier?.id || "";
    const registrationData: RegisterUserData =
      this.authService.prepareRegistrationData(this.userData);

    console.log(
      "[DEBUG] Données de modification agence préparées:",
      registrationData
    );
    console.log("[DEBUG] agencyName value:", this.userData.firstName);
    console.log("[DEBUG] agencyId value:", this.userData._id);
    console.log(
      "[DEBUG] agencyDescription value:",
      this.userData.agencyDescription
    );

    this.isLoading = true;
    this.sharedService
      .updateUser(this.userData._id, registrationData)
      .subscribe({
        next: (response) => {
          this.isLoading = false;

          console.log("[DEBUG] Réponse modification agence:", response);
          // Use the unified RegisterResponse structure
          const isSuccess = response.success;

          if (isSuccess) {
            this.notificationService.showSuccess(
              "Modification agence réussie",
              "Votre profil a été mis à jour avec succès."
            );
            this.getUser(this.user?._id);
          } else {
            this.handleRegistrationError(response.message || response.error);
          }
        },
        error: (error) => {
          this.isLoading = false;
          this.handleRegistrationError(error.error || error.message || error);
        },
      });
    return;
  }
}
