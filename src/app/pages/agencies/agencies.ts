import { Component, OnInit } from '@angular/core';
import { DecimalPipe } from '@angular/common';

import { RouterModule, Router, ActivatedRoute } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { AgencyService } from '../../services/agency.service';
import { Agency, SearchAgency, Tarif, WasteService } from '../../models/agency.model';
import { debounceTime, distinctUntilChanged, forkJoin, of, Subject } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { Arrondissement, City, Quartier, Sector } from '../../models/countries-org.model';
import { TerritoryHttpService } from '../../services/territory-http.service';
import { AuthService } from '../../services/auth.service';
import { PaginatorModule } from 'primeng/paginator';
import { MatIconModule } from '@angular/material/icon';
import { TerritorySelectComponent, toTerritoryOptions } from '../../shared/territory-select/territory-select';
import { chatAvatarColor, chatInitials } from '../../shared/chat-format.util';

@Component({
  selector: 'app-agencies',
  imports: [RouterModule, FormsModule, PaginatorModule, MatIconModule, TerritorySelectComponent, DecimalPipe],
  templateUrl: './agencies.html',
  styleUrl: './agencies.css'
})
export class Agencies  implements OnInit {
  readonly toTerritoryOptions = toTerritoryOptions;

  agencies: SearchAgency = { data: [], pagination: {} };
  filteredAgencies: Agency[] = [];
  searchQuery = '';
  selectedCity = '';
  selectedService = '';
  maxPrice = '';
  minRating = '';
  sortBy = 'name';
  viewMode: 'grid' | 'list' | 'map' = 'grid';
  // Masqué par défaut en mobile (bouton "Afficher les filtres") — sans effet en
  // desktop, où le bloc Ville/Secteur/Quartier reste toujours visible (voir la
  // media query dédiée dans agencies.css).
  showAdvancedFilters = false;
  agencyTariffs: WasteService[] = [];
  cities: City[] = [];
  suggestions: any[] = [];

arrondissementss: Arrondissement[] = [];
secteurss: Sector[] = [];
quartierss: Quartier[] = [];

// selectedCity: string = '';
selectedArrondissement: string = '';
selectedSector: string = '';
selectedNeighborhood: string = '';
// minRating: string = '';

//Pagination 
rows = 6;
totalRecords = 0;

first = 0;
last = 0;

currentPage = 1;
totalPages = 1;
pagedAgencies: any[] = [];

onPageChange(event: any) {

  this.first = event.first;
  this.rows = event.rows;

  this.currentPage = event.page + 1;
  this.totalPages = Math.ceil(this.totalRecords / this.rows);

  this.applyFilters();
}
onCityChange(city: string) {
  const cityObj = this.cities.find(c => c.name === city);
  this.selectedArrondissement = '';
  this.secteurss = [];
  this.selectedSector = '';
  this.quartierss = [];
  this.selectedNeighborhood = '';
  if (cityObj) this.getCitiesContent(cityObj.id);
  this.applyFilters();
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

currentUser!: any ;

 private searchSubject = new Subject<string>();
  constructor(
    private agencyService: AgencyService,
        private authService: AuthService,
    
    private router: Router,
    private route: ActivatedRoute,
    private territoryService: TerritoryHttpService

  ) { }

  ngOnInit(): void {

    this.getUser();

    this.loadAgenciesFromApi();
    this.loadCities();
    this.searchSubject.pipe(
      debounceTime(300),
      distinctUntilChanged()
    ).subscribe((query) => {
      this.fetchSuggestions(query);
    })
     const id = this.route.snapshot.paramMap.get('id');
    console.log('ID récupéré :', id);

  }

  private loadCities(): void {
    this.territoryService.getAllCities().pipe(
      catchError((err) => { console.error('Erreur chargement des villes :', err); return of([]); }),
    ).subscribe((cities) => { this.cities = cities; });
  }

  getUser(){
   this.authService.currentUser$.subscribe((user) => {
      this.currentUser = user;

    });
    console.log("Current User", this.currentUser);
  }

  /** Nombre de clients visible seulement pour le manager de CETTE agence, la
   * municipalité ou le super_admin — jamais pour les clients, les managers d'une
   * autre agence, ou un visiteur non connecté. */
  canSeeClientCount(agency: any): boolean {
    if (!this.currentUser) return false;
    if (typeof agency.totalClients !== 'number' || !Number.isFinite(agency.totalClients)) return false;
    if (this.currentUser.role === 'super_admin' || this.currentUser.role === 'municipality') return true;
    return this.currentUser.role === 'manager' && this.currentUser.agencyId === agency._id;
  }

 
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


  private mapApiAgency(apiAgency: any): Agency {
    return {
      _id: apiAgency._id || '',
      userId: apiAgency.userId || '',
      firstName: apiAgency.firstName || '',
      lastName: apiAgency.lastName || '',
      name: apiAgency.name || '',
      // agencyName: apiAgency.agencyName || '',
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

  loadAgenciesFromApi(): void {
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
    this.agencyService.searchAgencie(payload).subscribe((response: any) => {
      this.agencies = response;
      console.log("Agences chargées depuis l'API backend:", this.agencies);
      this.filteredAgencies = (response.data || []).map((a: any) => this.mapApiAgency(a));;
      console.log("Agences chargées :", this.agencies);
      // this.applyFilters();
    });
  }

  onSearch(): void {
    this.applyFilters();
  }

 // ...existing code...

applyFilters(): void {
  const payload: any = {
    term: this.searchQuery || '',
    city: this.selectedCity,
    arrondissement: this.selectedArrondissement,
    sector: this.selectedSector,
    neighborhood: this.selectedNeighborhood,
    rating: this.minRating ? parseFloat(this.minRating) : null,
    status: 'active',
    getAll: true,
  };

  this.agencyService.searchAgencie(payload).subscribe({
    next: (response: any) => {
      this.filteredAgencies = (response.data || []).map((a: any) => this.mapApiAgency(a));
      console.log("Agences filtrées dans applyFilters:", this.filteredAgencies);
      this.sortAgencies();
    },

    error: (err) => {
      console.error('Erreur lors de la recherche des agences :', err);
      this.filteredAgencies = [];
    }
  });
}



// ...existing code...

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

  clearFilters(): void {
    this.searchQuery = '';
    this.selectedCity = '';
    this.selectedArrondissement = '';
    this.selectedSector = '';
    this.selectedNeighborhood = '';
    this.arrondissementss = [];
    this.secteurss = [];
    this.quartierss = [];
    this.selectedService = '';
    this.maxPrice = '';
    this.minRating = '';
    this.applyFilters();
  }

  getStars(rating: number | null): number[] {
    if (!rating || rating < 0) return [];
    return Array(Math.floor(rating)).fill(0);
  }

  // ── Présentation des cartes ──────────────────────────────────────────────
  readonly initials = chatInitials;
  readonly avatarColor = chatAvatarColor;

  /** 5 icônes d'étoile (pleine / demi / vide) pour une note sur 5. */
  starIcons(rating: number | null | undefined): string[] {
    const r = Math.max(0, Math.min(5, Number(rating) || 0));
    return [0, 1, 2, 3, 4].map((i) => (r >= i + 1 ? 'star' : r >= i + 0.5 ? 'star_half' : 'star_border'));
  }

  /** Adresse lisible : seuls les niveaux renseignés, sans « - » de remplissage. */
  formatAddress(agency: Agency): string {
    const a: any = agency?.address || {};
    const parts = [a.neighborhood, a.sector, a.arrondissement, a.city]
      .map((p) => (typeof p === 'string' ? p.trim() : ''))
      .filter((p) => p && p !== '-');
    return [...new Set(parts)].join(', ');
  }

  isSubscribed(agency: Agency): boolean {
    const id = agency?._id;
    return !!id && (this.currentUser?.subscribedAgencyId === id || this.currentUser?.agencyId === id);
  }

  get activeFilterCount(): number {
    return [this.selectedCity, this.selectedSector, this.selectedNeighborhood].filter(Boolean).length;
  }

  get hasActiveFilters(): boolean {
    return !!this.searchQuery || this.activeFilterCount > 0;
  }

  plural(n: number, one: string, many: string): string {
    return `${n} ${n > 1 ? many : one}`;
  }
  getMinPrice(agency: Agency): number {
    return Math.min(...agency.services.map(service => service.price));
  }

  getFrequencyText(agency: Agency): string {
    const frequencies = agency.services.map(s => s.frequency);
    if (frequencies.includes('weekly' as any)) return 'hebdomadaire';
    if (frequencies.includes('biweekly' as any)) return 'bi-hebdomadaire';
    if (frequencies.includes('monthly' as any)) return 'mensuelle';
    return 'régulière';
  }

  subscribeToAgency(agencyId: string): void {
    this.router.navigate(['/agencies', agencyId]);
  }



  onSearchInput(): void {
    this.searchSubject.next(this.searchQuery); // Émet la valeur saisie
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

//application des suggestion
applySuggestion(suggestion: any): void {
  this.searchQuery = suggestion.name;
  this.suggestions = [];
  this.applyFilters();
}
// recuperations des tarifs liee a une agences
tariffs: Tarif[] = [];
  isLoading: boolean = false;
 loadTariffs(): void {
  this.isLoading = true;
  const agencyId = this.route.snapshot.paramMap.get('id'); 
  if (!agencyId) {
    console.error('[DEBUG] Aucun agencyId trouvé pour l’utilisateur courant');
    this.isLoading = false;
    return;
  }

  this.agencyService.getAgencyAllTarifs$(agencyId).subscribe({
    next: (data: Tarif[]) => {
      this.tariffs = data;
      console.log('Tarifs récupérés :', this.tariffs);
      this.isLoading = false;
    },
    error: (error) => {
      console.error('[DEBUG] Erreur lors du chargement des tarifs :', error);
      this.isLoading = false;
    }
  });
}
 
}