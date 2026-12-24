import { Component, DestroyRef, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { DecimalPipe } from '@angular/common';
import { Meta, Title } from '@angular/platform-browser';
import { RouterModule } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { Subject, of } from 'rxjs';
import { catchError, debounceTime, distinctUntilChanged } from 'rxjs/operators';
import { AgencyService } from '../../services/agency.service';
import { Agency } from '../../models/agency.model';
import { NotificationService } from '../../services/notification.service';
import { City } from '../../models/countries-org.model';
import { TerritoryHttpService } from '../../services/territory-http.service';
import { AuthService } from '../../services/auth.service';
import { TerritorySelectComponent, toTerritoryOptions } from '../../shared/territory-select/territory-select';
import { AgencyCardComponent } from '../../shared/agency-card/agency-card';

/** Nombre d'agences mises en avant sur l'accueil. */
const FEATURED_COUNT = 6;

interface PlatformFigures {
  agencies: number;
  cities: number;
  averageRating: number | null;
}

@Component({
  selector: 'app-home',
  imports: [RouterModule, FormsModule, DecimalPipe, TerritorySelectComponent, AgencyCardComponent],
  templateUrl: './home.html',
  styleUrl: './home.scss',
})
export class Home implements OnInit {
  private readonly agencyService = inject(AgencyService);
  private readonly notifications = inject(NotificationService);
  private readonly territoryService = inject(TerritoryHttpService);
  private readonly authService = inject(AuthService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly title = inject(Title);
  private readonly meta = inject(Meta);

  readonly toTerritoryOptions = toTerritoryOptions;
  readonly currentYear = new Date().getFullYear();

  // ── Recherche ───────────────────────────────────────────────────────────
  searchQuery = '';
  selectedCity = '';
  cities: City[] = [];
  suggestions: Array<{ _id?: string; name: string }> = [];
  isLocating = false;
  private readonly suggest$ = new Subject<string>();

  // ── Données ─────────────────────────────────────────────────────────────
  loading = true;
  loadError = false;
  agencies: Agency[] = [];
  /** Chiffres réels de la plateforme (aucune valeur inventée). */
  figures: PlatformFigures | null = null;

  readonly steps = [
    {
      icon: 'travel_explore',
      title: 'Trouvez une agence',
      text: 'Recherchez les agences de collecte qui desservent votre ville et votre quartier.',
    },
    {
      icon: 'compare',
      title: 'Comparez',
      text: 'Consultez les tarifs, les zones couvertes, les types de déchets et les avis des clients.',
    },
    {
      icon: 'task_alt',
      title: 'Abonnez-vous',
      text: "Souscrivez en ligne, payez par mobile money et suivez chaque passage depuis votre espace.",
    },
  ];

  readonly audiences = [
    {
      icon: 'home',
      title: 'Particuliers',
      text: 'Un abonnement de collecte à domicile, un planning clair et le suivi de chaque passage.',
      cta: { label: 'Trouver une agence', link: '/agencies' },
    },
    {
      icon: 'storefront',
      title: 'Entreprises',
      text: 'Plusieurs lieux de service sous un même compte, factures et historique centralisés.',
      cta: { label: 'Créer un compte', link: '/register' },
    },
    {
      icon: 'local_shipping',
      title: 'Agences de collecte',
      text: 'Clients, tournées, équipes, encaissements et signalements réunis dans un seul outil.',
      cta: { label: 'Inscrire mon agence', link: '/register' },
    },
    {
      icon: 'account_balance',
      title: 'Municipalités',
      text: "Une vue d'ensemble de la couverture du territoire, de l'activité des agences et des incidents.",
      cta: { label: 'Nous contacter', link: '/contact' },
    },
  ];

  readonly testimonials = [
    {
      text: 'ZéroDéchet+ a complètement transformé notre gestion des déchets. Simple, efficace et écologique !',
      name: 'GANGO Siméon',
      role: 'Particulier, Kossodo',
      avatar: '/assets/homeUseCases/symon.png',
    },
    {
      text: 'Une plateforme intuitive qui nous fait gagner un temps précieux. Le service client est exceptionnel.',
      name: 'W. Paulin GUIGMA',
      role: "Gérant d'entreprise, Ouagadougou",
      avatar: '/assets/homeUseCases/paulBoss.jpg',
    },
    {
      text: 'Grâce à ZéroDéchet+, nous avons amélioré notre tri et réduit nos coûts de 30 %. Parfait !',
      name: 'Rimvie OUEDRAOGO',
      role: 'Responsable RSE, Tampouy',
      avatar: '/assets/homeUseCases/rimvie.png',
    },
  ];

  ngOnInit(): void {
    this.title.setTitle('ZéroDéchet+ — Trouvez votre agence de collecte des déchets');
    this.meta.updateTag({
      name: 'description',
      content:
        "Comparez les agences de collecte des déchets de votre ville, abonnez-vous en ligne et suivez chaque passage. Particuliers, entreprises, agences et municipalités.",
    });

    this.loadAgencies();
    this.territoryService
      .getAllCities()
      .pipe(catchError(() => of([] as City[])), takeUntilDestroyed(this.destroyRef))
      .subscribe((cities) => (this.cities = cities));

    this.suggest$
      .pipe(debounceTime(250), distinctUntilChanged(), takeUntilDestroyed(this.destroyRef))
      .subscribe((q) => this.fetchSuggestions(q));
  }

  // ── Chargement ──────────────────────────────────────────────────────────
  /** Charge l'annuaire (agences actives) selon la recherche courante. */
  loadAgencies(): void {
    this.loading = true;
    this.loadError = false;
    const filtered = this.isFiltered;
    this.agencyService
      .searchAgencie({
        term: this.searchQuery.trim(),
        city: this.selectedCity,
        status: 'active',
        getAll: true,
      } as any)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (response: any) => {
          this.agencies = (response?.data || []) as Agency[];
          // Les chiffres de la plateforme ne se calculent que sur l'annuaire complet.
          if (!filtered) this.figures = computeFigures(this.agencies);
          this.loading = false;
        },
        error: () => {
          this.agencies = [];
          this.loadError = true;
          this.loading = false;
        },
      });
  }

  // ── Recherche ───────────────────────────────────────────────────────────
  get isFiltered(): boolean {
    return !!this.searchQuery.trim() || !!this.selectedCity;
  }

  /** Agences affichées : les mieux notées d'abord. */
  get featured(): Agency[] {
    return [...this.agencies]
      .sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0) || (b.ratingsCount ?? 0) - (a.ratingsCount ?? 0) || a.name.localeCompare(b.name))
      .slice(0, FEATURED_COUNT);
  }

  onQueryInput(): void {
    this.suggest$.next(this.searchQuery.trim());
  }

  submitSearch(): void {
    this.suggestions = [];
    this.loadAgencies();
  }

  applySuggestion(s: { name: string }): void {
    this.searchQuery = s.name;
    this.submitSearch();
  }

  onCityChange(city: string | null): void {
    this.selectedCity = city ?? '';
    this.loadAgencies();
  }

  clearSearch(): void {
    this.searchQuery = '';
    this.selectedCity = '';
    this.suggestions = [];
    this.loadAgencies();
  }

  /** « Ma position » : déduit la ville (géocodage inversé) et filtre l'annuaire. */
  useMyLocation(): void {
    if (!('geolocation' in navigator)) {
      this.notifications.showInfo('Position', "La géolocalisation n'est pas disponible sur cet appareil.");
      return;
    }
    this.isLocating = true;
    navigator.geolocation.getCurrentPosition(
      async ({ coords }) => {
        try {
          const res = await fetch(
            `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${coords.latitude}&lon=${coords.longitude}`,
          );
          const data = await res.json();
          const city = data?.address?.city || data?.address?.town || data?.address?.village || '';
          const known = this.cities.find((c) => normalize(c.name) === normalize(city));
          if (known) {
            this.onCityChange(known.name);
          } else {
            this.notifications.showInfo('Position', city
              ? `Aucune agence n'est encore référencée à ${city}.`
              : 'Votre ville n\'a pas pu être déterminée.');
          }
        } catch {
          this.notifications.showInfo('Position', 'Impossible de déterminer votre ville pour le moment.');
        } finally {
          this.isLocating = false;
        }
      },
      () => {
        this.isLocating = false;
        this.notifications.showInfo('Position', "L'accès à votre position a été refusé.");
      },
      { timeout: 10000 },
    );
  }

  private fetchSuggestions(query: string): void {
    if (query.length < 3) {
      this.suggestions = [];
      return;
    }
    this.agencyService
      .getSuggestions(query)
      .pipe(catchError(() => of([])), takeUntilDestroyed(this.destroyRef))
      .subscribe((list: any) => (this.suggestions = Array.isArray(list) ? list.slice(0, 6) : []));
  }

  // ── Affichage ───────────────────────────────────────────────────────────
  get currentUser(): any {
    return this.authService.getCurrentUser();
  }

  isSubscribed(agency: Agency): boolean {
    const u = this.currentUser;
    return !!agency?._id && (u?.subscribedAgencyId === agency._id || u?.agencyId === agency._id);
  }

  /** Nombre de clients : manager de l'agence, municipalité, super admin uniquement. */
  canSeeClientCount(agency: Agency): boolean {
    const u = this.currentUser;
    if (!u || typeof agency.totalClients !== 'number') return false;
    if (u.role === 'super_admin' || u.role === 'municipality') return true;
    return u.role === 'manager' && u.agencyId === agency._id;
  }

  plural(n: number, one: string, many: string): string {
    return `${n} ${n > 1 ? many : one}`;
  }
}

function normalize(v: string): string {
  return (v || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
}

/** Chiffres réels calculés sur l'annuaire : agences actives, villes, note moyenne. */
export function computeFigures(agencies: Agency[]): PlatformFigures {
  const cities = new Set(
    agencies.map((a: any) => normalize(a?.address?.city || '')).filter(Boolean),
  );
  const rated = agencies.map((a) => Number(a.rating)).filter((r) => r > 0);
  const averageRating = rated.length ? rated.reduce((s, r) => s + r, 0) / rated.length : null;
  return { agencies: agencies.length, cities: cities.size, averageRating };
}
