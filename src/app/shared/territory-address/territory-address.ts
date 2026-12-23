import { Component, EventEmitter, Input, OnInit, Output, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Observable, forkJoin, of } from 'rxjs';
import { catchError, shareReplay } from 'rxjs/operators';
import { TerritoryHttpService } from '../../services/territory-http.service';
import { Arrondissement, City, Country, Quartier, Sector } from '../../models/countries-org.model';
import { TerritorySelectComponent, TerritoryOption } from '../territory-select/territory-select';

/** Adresse territoriale : libellés (historiques, lus partout) + références (ids). */
export interface TerritoryAddressValue {
  countryId?: string;
  city?: string;
  cityId?: string;
  arrondissement?: string;
  arrondissementId?: string;
  sector?: string;
  sectorId?: string;
  neighborhood?: string;
  neighborhoodId?: string;
}

interface TerritoryData {
  pays: Country[];
  villes: City[];
  arrondissements: Arrondissement[];
  secteurs: Sector[];
  quartiers: Quartier[];
}

/** Découpage chargé une seule fois pour toute l'application (lecture seule). */
let territoryData$: Observable<TerritoryData> | null = null;

const ID = (v: unknown): string => (v === null || v === undefined ? '' : String(v));
const sameName = (a?: string | null, b?: string | null) =>
  !!a && !!b && a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * Adresse en mode « découpage dynamique » : Pays → Ville, puis seulement les niveaux qui
 * existent réellement sous la ville choisie (arrondissement, secteur, quartier — un
 * secteur peut dépendre directement d'une ville, un quartier d'un arrondissement…).
 * Même mécanique que employee-form (fiche employé), extraite ici pour être réutilisée.
 *
 * Émet à chaque choix l'adresse complète (libellés + ids) via (valueChange).
 */
@Component({
  selector: 'app-territory-address',
  standalone: true,
  imports: [CommonModule, TerritorySelectComponent],
  templateUrl: './territory-address.html',
  styleUrl: './territory-address.scss',
})
export class TerritoryAddressComponent implements OnInit {
  private territoryService = inject(TerritoryHttpService);

  /** Adresse initiale (édition) : restaurée par ids, à défaut par libellés. */
  @Input() set value(v: TerritoryAddressValue | null | undefined) {
    this.initial = v ?? {};
    if (this.data) this.restore();
  }
  @Input() appearance: 'compact' | 'form' = 'compact';
  /** Affiche l'astérisque « requis » sur les niveaux présents. */
  @Input() required = false;
  @Output() valueChange = new EventEmitter<TerritoryAddressValue>();

  loading = true;
  error = '';

  paysOptions: TerritoryOption[] = [];
  villesOptions: TerritoryOption[] = [];
  arrondissementsOptions: TerritoryOption[] = [];
  secteursOptions: TerritoryOption[] = [];
  quartiersOptions: TerritoryOption[] = [];

  paysId: string | null = null;
  villeId: string | null = null;
  arrondissementId: string | null = null;
  secteurId: string | null = null;
  quartierId: string | null = null;

  private data: TerritoryData | null = null;
  private initial: TerritoryAddressValue = {};

  ngOnInit(): void {
    territoryData$ ??= forkJoin({
      pays: this.territoryService.getCountries(),
      villes: this.territoryService.getAllCities(),
      arrondissements: this.territoryService.getAllArrondissements(),
      secteurs: this.territoryService.getAllSectors(),
      quartiers: this.territoryService.getAllNeighborhoods(),
    }).pipe(
      catchError((err) => {
        territoryData$ = null; // nouvel essai à la prochaine ouverture
        throw err;
      }),
      shareReplay(1),
    );

    territoryData$.subscribe({
      next: (data) => {
        this.data = data;
        this.loading = false;
        this.paysOptions = this.opts(data.pays);
        this.restore();
      },
      error: () => {
        this.loading = false;
        this.error = 'Impossible de charger le découpage territorial.';
      },
    });
  }

  // ── Rattachements (les API renvoient tantôt l'id, tantôt l'objet parent) ──
  private countryOf = (v: City) => ID(v.countryId || v.country?.id);
  private cityOfArr = (a: Arrondissement) => ID(a.cityId || a.city?.id);
  private arrOfSector = (s: Sector) => ID(s.arrondissementId || s.arrondissement?.id);
  private cityOfSector = (s: Sector) =>
    ID(s.cityId || s.arrondissement?.cityId || s.arrondissement?.city?.id);
  private sectorOfQ = (q: Quartier) => ID(q.sectorId || q.sector?.id);
  private arrOfQ = (q: Quartier) =>
    ID(q.arrondissementId || q.sector?.arrondissementId || q.sector?.arrondissement?.id);
  private cityOfQ = (q: Quartier) =>
    ID(q.cityId || q.sector?.cityId || q.sector?.arrondissement?.cityId || q.sector?.arrondissement?.city?.id);

  private opts(items: Array<{ id: string; name: string }>): TerritoryOption[] {
    return items
      .map((i) => ({ value: ID(i.id), label: i.name }))
      .sort((a, b) => a.label.localeCompare(b.label, 'fr', { numeric: true }));
  }

  /** Recalcule les listes visibles à partir de la sélection courante. */
  private refreshOptions(): void {
    const d = this.data!;
    this.villesOptions = this.paysId ? this.opts(d.villes.filter((v) => this.countryOf(v) === this.paysId)) : [];
    this.arrondissementsOptions = this.villeId
      ? this.opts(d.arrondissements.filter((a) => this.cityOfArr(a) === this.villeId))
      : [];

    const cityHasArr = this.arrondissementsOptions.length > 0;
    if (this.arrondissementId) {
      this.secteursOptions = this.opts(d.secteurs.filter((s) => this.arrOfSector(s) === this.arrondissementId));
    } else if (this.villeId && !cityHasArr) {
      this.secteursOptions = this.opts(
        d.secteurs.filter((s) => !this.arrOfSector(s) && this.cityOfSector(s) === this.villeId),
      );
    } else {
      this.secteursOptions = [];
    }

    if (this.secteurId) {
      this.quartiersOptions = this.opts(d.quartiers.filter((q) => this.sectorOfQ(q) === this.secteurId));
    } else if (this.secteursOptions.length) {
      this.quartiersOptions = []; // choisir d'abord le secteur
    } else if (this.arrondissementId) {
      this.quartiersOptions = this.opts(
        d.quartiers.filter((q) => !this.sectorOfQ(q) && this.arrOfQ(q) === this.arrondissementId),
      );
    } else if (this.villeId && !cityHasArr) {
      this.quartiersOptions = this.opts(
        d.quartiers.filter((q) => !this.sectorOfQ(q) && !this.arrOfQ(q) && this.cityOfQ(q) === this.villeId),
      );
    } else {
      this.quartiersOptions = [];
    }
  }

  /** Retrouve une option par id, sinon par libellé (adresses historiques sans id). */
  private pick(options: TerritoryOption[], id?: string, name?: string): string | null {
    const hit = id
      ? options.find((o) => o.value === ID(id))
      : options.find((o) => sameName(o.label, name));
    return hit ? String(hit.value) : null;
  }

  private restore(): void {
    if (!this.data) return;
    const a = this.initial;
    const d = this.data;

    // Pays : explicite, sinon déduit de la ville enregistrée.
    const ville = a.cityId
      ? d.villes.find((v) => ID(v.id) === ID(a.cityId))
      : d.villes.find((v) => sameName(v.name, a.city));
    this.paysId = a.countryId ? ID(a.countryId) : ville ? this.countryOf(ville) || null : null;
    // Un seul pays configuré : présélectionné.
    if (!this.paysId && this.paysOptions.length === 1) this.paysId = String(this.paysOptions[0].value);

    this.villeId = this.arrondissementId = this.secteurId = this.quartierId = null;
    this.refreshOptions();
    this.villeId = this.pick(this.villesOptions, a.cityId, a.city);
    this.refreshOptions();
    this.arrondissementId = this.pick(this.arrondissementsOptions, a.arrondissementId, a.arrondissement);
    this.refreshOptions();
    this.secteurId = this.pick(this.secteursOptions, a.sectorId, a.sector);
    this.refreshOptions();
    this.quartierId = this.pick(this.quartiersOptions, a.neighborhoodId, a.neighborhood);
  }

  // ── Choix utilisateur ──────────────────────────────────────

  changerPays(id: string | number | null): void {
    this.paysId = id === null ? null : String(id);
    this.villeId = this.arrondissementId = this.secteurId = this.quartierId = null;
    this.refreshOptions();
    this.emit();
  }

  changerVille(id: string | number | null): void {
    this.villeId = id === null ? null : String(id);
    this.arrondissementId = this.secteurId = this.quartierId = null;
    this.refreshOptions();
    this.emit();
  }

  changerArrondissement(id: string | number | null): void {
    this.arrondissementId = id === null ? null : String(id);
    this.secteurId = this.quartierId = null;
    this.refreshOptions();
    this.emit();
  }

  changerSecteur(id: string | number | null): void {
    this.secteurId = id === null ? null : String(id);
    this.quartierId = null;
    this.refreshOptions();
    this.emit();
  }

  changerQuartier(id: string | number | null): void {
    this.quartierId = id === null ? null : String(id);
    this.emit();
  }

  /** Niveaux à saisir (pour la validation par le parent). */
  get missingLevels(): string[] {
    const missing: string[] = [];
    if (!this.villeId) missing.push('ville');
    if (this.arrondissementsOptions.length && !this.arrondissementId) missing.push('arrondissement');
    if (this.secteursOptions.length && !this.secteurId) missing.push('secteur');
    if (this.quartiersOptions.length && !this.quartierId) missing.push('quartier');
    return missing;
  }

  private label(options: TerritoryOption[], id: string | null): string {
    return id ? options.find((o) => o.value === id)?.label ?? '' : '';
  }

  private emit(): void {
    this.valueChange.emit({
      countryId: this.villeId && this.paysId ? this.paysId : undefined,
      city: this.label(this.villesOptions, this.villeId),
      cityId: this.villeId ?? undefined,
      arrondissement: this.label(this.arrondissementsOptions, this.arrondissementId),
      arrondissementId: this.arrondissementId ?? undefined,
      sector: this.label(this.secteursOptions, this.secteurId),
      sectorId: this.secteurId ?? undefined,
      neighborhood: this.label(this.quartiersOptions, this.quartierId),
      neighborhoodId: this.quartierId ?? undefined,
    });
  }
}

/** Réinitialise le cache du découpage (tests). */
export function resetTerritoryAddressCache(): void {
  territoryData$ = null;
}

/** Pour les tests : injecte un découpage sans appel HTTP. */
export function primeTerritoryAddressCache(data: TerritoryData): void {
  territoryData$ = of(data);
}
