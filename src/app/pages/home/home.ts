import { Component, OnInit } from '@angular/core';
import { DecimalPipe } from '@angular/common';

import { RouterModule, Router } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { AgencyService } from '../../services/agency.service';
import { Agency } from '../../models/agency.model';
import { debounceTime, distinctUntilChanged, forkJoin, of, Subject } from 'rxjs';
import { catchError } from 'rxjs/operators';
import * as L from 'leaflet';
import { NotificationService } from '../../services/notification.service';
import { Arrondissement, City, Quartier, Sector } from '../../models/countries-org.model';
import { TerritoryHttpService } from '../../services/territory-http.service';
import { AuthService } from '../../services/auth.service';
import { TerritorySelectComponent, toTerritoryOptions } from '../../shared/territory-select/territory-select';


@Component({
  selector: 'app-home',
  imports: [RouterModule, FormsModule, TerritorySelectComponent, DecimalPipe],
  templateUrl: './home.html',
  styleUrl: './home.scss'
})
export class Home  implements OnInit {
  readonly toTerritoryOptions = toTerritoryOptions;
  /** Nombre de clients visible seulement pour le manager de CETTE agence, la
   * municipalité ou le super_admin — jamais pour les clients, les managers d'une
   * autre agence, ou un visiteur non connecté. */
  canSeeClientCount(agency: Agency): boolean {
    const user = this.authService.getCurrentUser();
    if (!user) return false;
    if (typeof agency.totalClients !== 'number' || !Number.isFinite(agency.totalClients)) return false;
    if (user.role === 'super_admin' || user.role === 'municipality') return true;
    return user.role === 'manager' && user.agencyId === agency._id;
  }
  searchQuery = '';
  searchResults: Agency[] = [];
  isSearching = false;
  filteredAgencies: Agency[] = [];
  filteredAgenciesOnMap : Agency[] = [];
  // Suivi des markers d'agence déjà posés sur la carte
  private agencyMarkersOnMap: L.Marker[] = [];
  randomStarsList: number[] = [];
  sortBy = 'name';
  maxPrice: string = '';
  suggestions: any[] = [];
   private searchSubject = new Subject<string>();
   map: any;
  

  features = [
    {
      icon: 'search',
      title: '1. Rechercher',
      description: 'Trouvez instantanément les agences de collecte qui desservent votre zone géographique avec notre moteur de recherche intelligent.',
      items: [
        'Recherche par adresse précise',
        // 'Géolocalisation automatique',
        'Filtres par type de service',
        'Résultats en temps réel'
      ]
    },
    {
      icon: 'compare_arrows',
      title: '2. Comparer',
      description: 'Analysez et comparez facilement, tarifs et évaluations des différentes agences pour faire le meilleur choix.',
      items: [
        'Comparaison des tarifs',
        'Zones de couverture'
      ]
    },
    {
      icon: 'check_circle',
      title: '3. S\'abonner',
      description: 'Souscrivez en quelques clics au service qui vous convient et profitez d\'une collecte régulière et fiable.',
      items: [
        'Abonnement flexible',
        'Paiement sécurisé',
        'Suivi en temps réel',
        'Support client 24/7'
      ]
    }
  ];

  stats = [
    {
      icon: 'business',
      number: '150+',
      label: 'Agences partenaires',
      description: 'Agences certifiées dans toute la région'
    },
    {
      icon: 'people',
      number: '50,000+',
      label: 'Clients satisfaits',
      description: 'Utilisateurs actifs sur la plateforme'
    },
    {
      icon: 'star',
      number: '95%',
      label: 'Taux de satisfaction',
      description: 'Clients recommandent nos services'
    },
    {
      icon: 'local_shipping',
      number: '500+',
      label: 'Collectes par jour',
      description: 'Collectes effectuées quotidiennement'
    }
  ];

 testimonials = [
  {
    text: 'ZéroDéchet+ a complètement transformé notre gestion des déchets. Simple, efficace et écologique !',
    name: 'GANGO Siméon',
    role: 'Particulier, Kossodo',
    rating: 5,
     avatar: '/assets/homeUseCases/symon.png'

  },
  {
    text: 'Une plateforme intuitive qui nous fait gagner un temps précieux. Le service client est exceptionnel.',
    name: 'W.Paulin GUIGMA',
    role: 'Gérant d\'entreprise, Ouagadougou',
    rating: 5,
    avatar: '/assets/homeUseCases/paulBoss.jpg'
  },
  {
    text: 'Grâce à ZéroDéchet+, nous avons amélioré notre tri et réduit nos coûts de 30%. Parfait !',
    name: 'Rimvie OUEDRAOGO',
    role: 'Responsable RSE, Tampouy',
    rating: 5,
    avatar: '/assets/homeUseCases/rimvie.png'

  },
  
];

  carouselImages = [
    // { src: 'https://images.pexels.com/photos/193338/pexels-photo-193338.jpeg?auto=compress&w=400&h=200&fit=crop', alt: 'Collecte de déchets' },
    { src: 'https://images.unsplash.com/photo-1611284446314-60a58ac0deb9?q=80&w=2070&auto=format&fit=crop&ixlib=rb-4.1.0&ixid=M3wxMjA3fDB8MHxwaG90by1wYWdlfHx8fGVufDB8fHx8fA%3D%3D', alt: 'Tri sélectif' },
    // { src: 'https://images.unsplash.com/photo-1611284446314-60a58ac0deb9?q=80&w=2070&auto=format&fit=crop&ixlib=rb-4.1.0&ixid=M3wxMjA3fDB8MHxwaG90by1wYWdlfHx8fGVufDB8fHx8fA%3D%3D', alt: 'Tri sélectif' },
    { src: 'https://images.unsplash.com/photo-1595278069441-2cf29f8005a4?q=80&w=2071&auto=format&fit=crop&ixlib=rb-4.1.0&ixid=M3wxMjA3fDB8MHxwaG90by1wYWdlfHx8fGVufDB8fHx8fA%3D%3D', alt: 'Recyclage' },
    { src: 'https://images.unsplash.com/photo-1740635313618-35636018c870?q=80&w=1074&auto=format&fit=crop&ixlib=rb-4.1.0&ixid=M3wxMjA3fDB8MHxwaG90by1wYWdlfHx8fGVufDB8fHx8fA%3D%3D', alt: 'Camion de collecte' },
    { src: 'https://i.pinimg.com/736x/25/85/0b/25850b6dac3595a04de4aa307397d122.jpg', alt: 'Sensibilisation environnement' }
  ];
  carouselDuration = 20;
  selectedCity: string = '';
  // userPosition: { lat: number, lng: number } | null = null;
  userPosition: any = null;
  routeLayer: any = null;
  loading = true;
  mapLoading = true;


  constructor(
    private agencyService: AgencyService,
    private notificationsService: NotificationService,
    private router: Router,
    private territoryService: TerritoryHttpService,
    private authService: AuthService

  ) {}

  ngOnInit(): void {
    this.loadFeaturedAgenciesFromApi();
    this.loadCities();
    this.applyFilters();
    this.searchSubject.pipe(
          debounceTime(300),
          distinctUntilChanged() 
        ).subscribe((query) => {
          this.fetchSuggestions(query);
        })

        // this.initMap();
        // Géolocalisation déclenchée uniquement sur clic explicite de "Ma position"
        // (voir useGeolocations()) — jamais automatiquement au chargement de la page.
        console.log('selected city ==>', this.selectedCity);

        
  }

  ngAfterViewInit(): void {

  }

  assignAgenciesCoordinatesAndDisplayOnMap(): void {
    if (!this.map) return;
    // Retire les markers d'un appel précédent avant d'en reposer — évite les
    // doublons si les données arrivent après un premier passage (voir l'appel
    // depuis applyFilters() ci-dessous, qui couvre le cas où la recherche se
    // termine APRÈS l'ouverture de la carte, alors que initMap() n'appelle
    // cette méthode qu'une fois, à l'ouverture).
    this.agencyMarkersOnMap.forEach((m) => this.map.removeLayer(m));
    this.agencyMarkersOnMap = [];
    // Sans icône explicite, L.marker() retombe sur L.Icon.Default, qui résout
    // ses images via un chemin relatif cassé une fois bundlé par Angular/esbuild
    // (404 silencieux — le marker existe mais reste invisible, seul son alt
    // "Marker" apparaît si le navigateur affiche le texte de l'image manquante).
    // Même remède que redIcon plus bas dans ce fichier : une URL CDN explicite.
    const blueIcon = L.icon({
      iconUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-icon.png',
      shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-shadow.png',
      iconSize: [25, 41],
      iconAnchor: [12, 41],
      popupAnchor: [1, -34],
      shadowSize: [41, 41]
    });
    // Exemple de coordonnées dans Ouagadougou (latitude ~12.35 à 12.40, longitude ~-1.55 à -1.48)
    this.filteredAgenciesOnMap.forEach((agency, i) => {
      // Génère des coordonnées aléatoires dans la zone de Ouagadougou
      const lat = 12.35 + Math.random() * 0.05; // 12.35 à 12.40
      const lng = -1.55 + Math.random() * 0.07; // -1.55 à -1.48
      const popupContent = `
        <b>${agency.name}</b><br>
        ${agency.address.city || ''}<br>
        <button class="itineraire-btn" data-lat="${lat}" data-lng="${lng}" data-agency="${agency.name}"><i class="material-icons">directions</i>Itinéraire</button>
      `;
      // agency.coordinates = { lat, lng };
      // Ajoute un marker sur la carte
      {
        const marker = L.marker([lat, lng], { icon: blueIcon }).addTo(this.map);
        this.agencyMarkersOnMap.push(marker);
        // Ajoute un bouton avec un id unique basé sur l'index ou l'id de l'agence
        const popupContent = `
          <b>${agency.name}</b><br>
          ${agency.address.city || ''}<br>
          <button class="popup-btn itineraire-btn" data-lat="${lat}" data-lng="${lng}" data-agency="${agency.name}">
            <i class="material-icons">directions</i>Itinéraire
          </button>
          <button class="popup-btn start-btn" data-lat="${lat}" data-lng="${lng}" data-agency="${agency.name}">
            <i class="material-icons">play_arrow</i>Démarrer
          </button>
        `;
        marker.bindPopup(popupContent);
        // Ajoute un listener pour le bouton après l'ouverture du popup
        marker.on('popupopen', (event: any) => {
          setTimeout(() => {
            const itinBtn = document.querySelector('.itineraire-btn') as HTMLButtonElement;
            if (itinBtn) {
              itinBtn.onclick = () => this.showItineraryToAgency(lat, lng, agency.name);
            }
            const startBtn = document.querySelector('.start-btn') as HTMLButtonElement;
            if (startBtn) {
              startBtn.onclick = () => this.startLiveNavigation(lat, lng, agency.name);
            }
          }, 1000);
        });
      }
    });
  }

  startNavigation(destLat: number, destLng: number, name: string) {
    // Exemple : ouvre Google Maps dans un nouvel onglet
    window.open(`https://www.google.com/maps/dir/?api=1&destination=${destLat},${destLng}`, '_blank');
  }

watchId: number | null = null;
userLiveMarker: any = null;
liveRouteLayer: any = null;

startLiveNavigation(destLat: number, destLng: number, name: string) {
  // Arrête le suivi précédent si besoin
  if (this.watchId) {
    navigator.geolocation.clearWatch(this.watchId);
    this.watchId = null;
  }
  // Supprime l'ancien marker et la route
  if (this.userPosition) {
    this.map.removeLayer(this.userPosition);
    this.userPosition = null;
  }
  if (this.liveRouteLayer) {
    this.map.removeLayer(this.liveRouteLayer);
    this.liveRouteLayer = null;
  }

  // Icône rouge pour la position utilisateur
  const redIcon = L.icon({
    iconUrl: 'https://raw.githubusercontent.com/pointhi/leaflet-color-markers/master/img/marker-icon-red.png',
    shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-shadow.png',
    iconSize: [25, 41],
    iconAnchor: [12, 41],
    popupAnchor: [1, -34],
    shadowSize: [41, 41]
  });

  // Suivi en temps réel
  this.watchId = navigator.geolocation.watchPosition(
    async (position) => {
      const { latitude, longitude } = position.coords;
      // Met à jour le marker utilisateur
      if (this.userPosition) {
        this.userPosition.setLatLng([latitude, longitude]);
      } else {
        this.userPosition = L.marker([latitude, longitude], { icon: redIcon }).addTo(this.map)
          .bindPopup('Votre position actuelle').openPopup();
      }
      // Recalcule l'itinéraire
      const url = `https://router.project-osrm.org/route/v1/driving/${longitude},${latitude};${destLng},${destLat}?overview=full&geometries=geojson`;
      try {
        const response = await fetch(url);
        const data = await response.json();
        if (data.routes && data.routes.length) {
          const coords = data.routes[0].geometry.coordinates.map((c: any) => [c[1], c[0]]);
          // Supprime l'ancien tracé
          if (this.liveRouteLayer) {
            this.map.removeLayer(this.liveRouteLayer);
          }
          this.liveRouteLayer = L.polyline(coords, { color: 'orange', weight: 6, dashArray: '10,10' }).addTo(this.map);
          this.map.fitBounds(this.liveRouteLayer.getBounds());
        }
      } catch (err) {
        // Optionnel : afficher une notification d'erreur
      }
    },
    (error) => {
      this.notificationsService.showInfo('Info', 'Impossible de suivre votre position');
    },
    { enableHighAccuracy: true, maximumAge: 0, timeout: 10000 }
  );
}


  async showItineraryToAgency(destLat: number, destLng: number, agencyName: string) {
    if (!this.userPosition) {
      this.notificationsService.showInfo('Info', 'Votre position n\'est pas disponible');
      return;
    }
    
    if (this.watchId) {
      navigator.geolocation.clearWatch(this.watchId);
      this.watchId = null;
    }
    // Supprime l'ancien marker et la route
    if (this.userPosition) {
      this.map.removeLayer(this.userPosition);
      this.userPosition = null;
    }
    if (this.liveRouteLayer) {
      this.map.removeLayer(this.liveRouteLayer);
      this.liveRouteLayer = null;
    }

    
    // Appel à l'API OSRM pour le routage
    const url = `https://router.project-osrm.org/route/v1/driving/${this.userPosition.lng},${this.userPosition.lat};${destLng},${destLat}?overview=full&geometries=geojson`;
    try {
      const response = await fetch(url);
      const data = await response.json();
      if (data.routes && data.routes.length) {
        const coords = data.routes[0].geometry.coordinates.map((c: any) => [c[1], c[0]]);
        this.routeLayer = L.polyline(coords, { color: 'blue', weight: 5 }).addTo(this.map);
        this.map.fitBounds(this.routeLayer.getBounds());
        this.notificationsService.showSuccess('Itinéraire', `Itinéraire vers ${agencyName} affiché sur la carte.`);
      } else {
        this.notificationsService.showInfo('Info', 'Aucun itinéraire trouvé');
      }
    } catch (err) {
      this.notificationsService.showInfo('Info', 'Impossible de calculer l\'itinéraire');
    }
  }

  initMap(): void {
    this.map = L.map('map').setView([12.3714, -1.5197], 12); // Ouagadougou par défaut
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      // attribution: '© OpenStreetMap contributors'
      attribution: '© Zéro Déchet + ;)'
    }).addTo(this.map);

    // Ajoute un bouton ou une logique pour géolocaliser
    this.map.locate({ setView: true, maxZoom: 32 });
    this.map.on('locationfound', (e: any) => {
      const { lat, lng } = e.latlng;
      this.userPosition = { lat, lng };
      const redIcon = L.icon({
        iconUrl: 'https://raw.githubusercontent.com/pointhi/leaflet-color-markers/master/img/marker-icon-red.png',
        shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-shadow.png',
        iconSize: [25, 41],
        iconAnchor: [12, 41],
        popupAnchor: [1, -34],
        shadowSize: [41, 41]
      });
      L.marker([lat, lng], { icon: redIcon }).addTo(this.map)
        .bindPopup('Vous êtes ici').openPopup();
      this.reverseGeocode(lat, lng);
    });
    this.map.on('locationerror', () => {
      // alert('Impossible d\'obtenir votre position');
      this.notificationsService.showInfo('Info', 'Impossible d\'obtenir votre position');

    });
    this.assignAgenciesCoordinatesAndDisplayOnMap();
  }

  async reverseGeocode(lat: number, lng: number): Promise<void> {
    const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}`;
    try {
      const response = await fetch(url);
      const data = await response.json();
      const city = data.address.city || data.address.town || data.address.village || '';
      const sector = data.address.suburb || data.address.quarter || '';
      const neighborhood = data.address.neighbourhood || '';
      this.applyFilters();
    } catch (err) {
      console.error('Erreur géocodage:', err);
    }
  }

  private fetchSuggestions(query: string): void {
    if (query.length > 2) {
      this.agencyService.getSuggestions(query).subscribe({
        next: (response) => {
          console.log('Suggestions reçues :', response);
          this.suggestions = response || [];
        },
        error: (err) => {
          console.error('Erreur lors de la récupération des suggestions :', err);
        }
      });
    } else {
      this.suggestions = [];
    }
  }


private mapApiAgency(apiAgency: any): Agency {
  return {
    _id: apiAgency._id || '',
    userId: apiAgency.userId || '',
    firstName: apiAgency.firstName || '',
    lastName: apiAgency.lastName || '',
    // agencyName: apiAgency.agencyName || '',
    name: apiAgency.name || '',
    agencyDescription: apiAgency.agencyDescription || '',
    phone: apiAgency.phone || '',
    address: apiAgency.address || { 
      street: '', 
      arrondissement: '', 
      sector: '', 
      neighborhood: '', 
      city: '', 
      postalCode: '' 
    },
    arrondissement: apiAgency.arrondissement || '',
    secteur: apiAgency.secteur || '',
    quartier: apiAgency.quartier || '',
    licenseNumber: apiAgency.licenseNumber || '',
    members: apiAgency.members || [],
    serviceZones: apiAgency.serviceZones || [],
    services: apiAgency.services || [],
    employees: apiAgency.employees || [],
    schedule: apiAgency.schedule || [],
    collectors: apiAgency.collectors || [],
    clients: apiAgency.clients || [],
    collections: apiAgency.collections || [],
    incidents: apiAgency.incidents || [],
    rating: apiAgency.rating ?? null,
    ratingsCount: apiAgency.ratingsCount || 0,
    totalClients: Number.isFinite(apiAgency.totalClients)
      ? apiAgency.totalClients
      : Array.isArray(apiAgency.clients) ? apiAgency.clients.length : undefined,
    acceptTerms: apiAgency.acceptTerms || false,
    receiveOffers: apiAgency.receiveOffers || false,
    isActive: apiAgency.isActive !== undefined ? apiAgency.isActive : true,
    createdAt: apiAgency.createdAt || '',
    updatedAt: apiAgency.updatedAt || '',
    __v: apiAgency.__v || 0
  };
}


  loadFeaturedAgenciesFromApi(): void {
    this.applyFilters();
  }

  

  onSearch(): void {
    this.applyFilters();
  }

applyFilters(): void {
 
  const payload: any = {
    term: this.searchQuery || '',
    city: this.selectedCity,
    arrondissement: this.selectedArrondissement,
    sector: this.selectedSector,
    neighborhood: this.selectedNeighborhood,
    rating: this.minRating ? parseFloat(this.minRating) : null,
    status: 'active',
    getAll: true
    // maxPrice: this.maxPrice ? parseFloat(this.maxPrice) : null
  };
  this.agencyService.searchAgencie(payload).subscribe({
    next: (response: any) => {
        console.log("responses filtrées :", response);
        this.filteredAgenciesOnMap = (response.data || []).map((a: any) => this.mapApiAgency(a));
        // Si la carte est déjà ouverte (ex. l'utilisateur a cliqué "Proximités"
        // avant la fin de cette recherche), (re)poser les markers avec les
        // données à jour — initMap() ne les pose lui-même qu'une fois, à
        // l'ouverture, donc sans ça une recherche terminée après coup ne
        // les afficherait jamais.
        if (this.map) {
          this.assignAgenciesCoordinatesAndDisplayOnMap();
        }

        this.filteredAgencies =this.agencyService.getRandomAgencies((response.data || []).map((a: any) => this.mapApiAgency(a)));
        console.log("Agences filtrées :", this.filteredAgencies);
        this.loading = false;
        this.mapLoading = false;

      // if(response.data.length < 5){


      this.generateRandomStarsList();
      this.sortAgencies();
    },
    error: (err) => {
      console.error('Erreur lors de la recherche des agences :', err);
      this.filteredAgencies = [];
      this.loading = false;
    }
  });
}

generateRandomStarsList(): void {
    this.randomStarsList = Array.from({ length: this.filteredAgencies.length }, () =>
      Math.floor(Math.random() * 5) + 1
    );
  }

  sortAgencies(): void {
    this.filteredAgencies.sort((a, b) => {
      switch (this.sortBy) {
        case 'name':
          return a.name.localeCompare(b.name);
        case 'rating':
          return (b.rating ?? 0) - (a.rating ?? 0);
        case 'price':
          return this.getMinPrice(a) - this.getMinPrice(b);
        case 'clients':
          return (b.totalClients ?? 0) - (a.totalClients ?? 0);
        default:
          return 0;
      }
    });
  }

  getMinPrice(agency: Agency): number {
      return Math.min(...agency.services.map(service => service.price));
  }

  // ...existing properties...
  selectedSearchOption: 'geolocation' | 'zone' | 'advanced' | null = null;
  /** Devient vrai seulement après une géolocalisation réussie (clic explicite sur
   * "Ma position") — sert à masquer le badge "Vous êtes à ..." tant que l'utilisateur
   * n'a rien demandé. */
  hasUsedGeolocation = false;

  // Utility to mark an option active
  selectOption(option: 'geolocation' | 'zone' | 'advanced') {
    this.selectedSearchOption = option;
  }

  useGeolocations(): void {
    this.selectOption('geolocation');
    this.showMap = false;
    this.showAdvancedSear = false;
  if ('geolocation' in navigator) {
    navigator.geolocation.getCurrentPosition(
      async (position) => {
        const { latitude, longitude } = position.coords;
        // Appel à l'API de géocodage inversé
        const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${latitude}&lon=${longitude}`;
        try {
          const response = await fetch(url);
          const data = await response.json();
          console.log('Données de géocodage:', data);
          if (!data.address) {
            // alert('Impossible de récupérer les informations de localisation');
            this.notificationsService.showInfo('Info', 'Impossible de récupérer les informations de localisation');
            return;
          }
          // Extraction des infos
          const city = data.address.city || data.address.town || data.address.village || '';
          const sector = data.address.suburb || data.address.quarter || '';
          const neighborhood = data.address.neighbourhood || '';
          // this.searchQuery = city;
          this.selectedCity = city;
          this.hasUsedGeolocation = true;
          console.log('selected city geolocated ==>', this.selectedCity);
          if(this.selectedCity){
            this.onCityChange(this.selectedCity);
          }

          // Utilisation des infos (ex : pré-remplir les filtres)
          // this.searchQuery = city;
          // Tu peux aussi filtrer directement
          this.applyFilters();
        } catch (err) {

        }
      },
      (error) => {
        console.error('Geolocation error:', error);
        // alert('Impossible d\'obtenir votre position');
        this.notificationsService.showInfo('Info', 'La géolocalisation n\'est pas supportée par votre navigateur');

      }
    );
  } else {
    // alert('La géolocalisation n\'est pas supportée par votre navigateur');
    this.notificationsService.showInfo('Info', 'Impossible d\'obtenir votre position');
  }
}
  showMap:boolean = false;
  showZoneSelector(): void {
    this.selectOption('zone');
    console.log('Show zone selector');
    this.showMap = true;
    this.showAdvancedSear = false;
    setTimeout(()=>{
      this.initMap();
    }, 500);
    // this.initMap();
  }

  showAdvancedSear:boolean = false;

  showAdvancedSearch(): void {
    this.selectOption('advanced');
    console.log('Show advanced search');
    this.showAdvancedSear = true;
    this.showMap = false;

  }

  getStars(rating: number | null): number[] {
    if (!rating || rating < 0) return [];
    return new Array(Math.floor(rating)).fill(0);
  }

  viewAgencyDetails(agencyId: string): void {
    this.router.navigate(['/agencies', agencyId]);
  }

  subscribeToAgency(agencyId: string): void {
    this.router.navigate(['/agencies', agencyId]);
  }

  playDemo(): void {
    // window.open('https://www.youtube.com/watch?v=dQw4w9WgXcQ', '_blank');
    window.open('#');
  }

agencies: Agency[] = [];
  selectedService = '';
  minRating = '';
  viewMode: 'grid' | 'list' | 'map' = 'grid';
  // Chantier "unifier la géographie" — remplace le catalogue statique
  // (CountriesOrgMockService) par le vrai référentiel (TerritoryHttpService,
  // GET /api/territories/*). Chargé de façon asynchrone dans ngOnInit().
  cities: City[] = [];

  arrondissementss: Arrondissement[] = [];
  secteurss: Sector[] = [];
  quartierss: Quartier[] = [];

  selectedArrondissement: string = '';
  selectedSector: string = '';
  selectedNeighborhood: string = '';

  private loadCities(): void {
    this.territoryService.getAllCities().pipe(
      catchError((err) => { console.error('Erreur chargement des villes :', err); return of([]); }),
    ).subscribe((cities) => { this.cities = cities; });
  }

  onCityChange(city: string) {
    console.log('selected city ==>', city);
    const cityObj = this.cities.find(c => c.name === city);
    this.selectedArrondissement = '';
    this.secteurss = [];
    this.selectedSector = '';
    this.quartierss = [];
    this.selectedNeighborhood = '';
    if (cityObj) this.getCitiesContent(cityObj.id);
    this.applyFilters();
  }

  // Équivalent asynchrone de l'ancien CountriesOrgMockService.getAllArrondissementsByVille/
  // getAllSectorsByVille/getAllNeighborhoodsByVille(nomVille) — voir agencies.ts::
  // getCitiesContent pour le même correctif et son explication complète (le référentiel
  // réel ne cascade qu'à un niveau à la fois, par id).
  getCitiesContent(cityId: string): void {
    this.territoryService.getArrondissementsByCity(cityId).pipe(
      catchError((err) => { console.error('Erreur chargement des arrondissements :', err); return of([]); }),
    ).subscribe((arrondissements) => {
      this.arrondissementss = arrondissements;
      if (!arrondissements.length) { this.secteurss = []; this.quartierss = []; return; }

      forkJoin(arrondissements.map(a => this.territoryService.getSectorsByArrondissement(a.id))).pipe(
        catchError((err) => { console.error('Erreur chargement des secteurs :', err); return of([] as Sector[][]); }),
      ).subscribe((sectorLists) => {
        const sectors = sectorLists.flat();
        this.secteurss = sectors;
        if (!sectors.length) { this.quartierss = []; return; }

        forkJoin(sectors.map(s => this.territoryService.getNeighborhoodsBySector(s.id))).pipe(
          catchError((err) => { console.error('Erreur chargement des quartiers :', err); return of([] as Quartier[][]); }),
        ).subscribe((neighborhoodLists) => { this.quartierss = neighborhoodLists.flat(); });
      });
    });
  }

  onArrondissementChange(arrondissement: string) {
    this.selectedSector = '';
    this.quartierss = [];
    this.selectedNeighborhood = '';
    // this.applyFilters();
  }

  onSecteurChange(secteur: string) {
    this.selectedNeighborhood = '';
    this.applyFilters();
  }

  clearFilters(): void {
    this.searchQuery = '';
    this.selectedCity = '';
    this.selectedService = '';
    this.maxPrice = '';
    this.selectedSector = ''
    // this.minRating = '';
    this.applyFilters();
  }
}
