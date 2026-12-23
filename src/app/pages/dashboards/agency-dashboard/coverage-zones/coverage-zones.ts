import { Component, EventEmitter, Input, Output, computed, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';

export type ZoneLevel = 'city' | 'arrondissement' | 'sector' | 'neighborhood';
export type ZoneView = 'table' | 'cards';
type LevelFilter = ZoneLevel | 'all';

const VIEW_STORAGE_KEY = 'agency.coverageZones.view';

const LEVEL_LABELS: Record<ZoneLevel, string> = {
  city: 'Ville',
  arrondissement: 'Arrondissement',
  sector: 'Secteur',
  neighborhood: 'Quartier',
};

const LEVEL_PLURALS: Record<ZoneLevel, string> = {
  city: 'Villes',
  arrondissement: 'Arrondissements',
  sector: 'Secteurs',
  neighborhood: 'Quartiers',
};

/**
 * Onglet « Zones » du tableau de bord de l'agence : territoires couverts
 * choisis dans le découpage administratif. Composant d'affichage : le
 * chargement, l'ajout et le retrait restent gérés par le tableau de bord.
 */
@Component({
  selector: 'app-agency-coverage-zones',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './coverage-zones.html',
  styleUrl: './coverage-zones.scss',
})
export class AgencyCoverageZones {
  private readonly zonesSig = signal<any[]>([]);

  @Input() set zones(value: any[] | null | undefined) {
    this.zonesSig.set(Array.isArray(value) ? value : []);
  }
  @Input() loading = false;
  @Input() removing = false;
  /** Clients actifs de l'agence. */
  @Input() clientsCount = 0;

  @Output() add = new EventEmitter<void>();
  @Output() remove = new EventEmitter<any>();

  readonly view = signal<ZoneView>(AgencyCoverageZones.storedView());
  readonly search = signal('');
  readonly level = signal<LevelFilter>('all');

  readonly levels: ZoneLevel[] = ['neighborhood', 'sector', 'arrondissement', 'city'];

  /** Zones triées par ville puis par nom. */
  readonly sorted = computed(() =>
    [...this.zonesSig()].sort(
      (a, b) =>
        (a?.city || '').localeCompare(b?.city || '', 'fr') || this.name(a).localeCompare(this.name(b), 'fr'),
    ),
  );

  readonly counts = computed(() => {
    const byLevel: Record<ZoneLevel, number> = { city: 0, arrondissement: 0, sector: 0, neighborhood: 0 };
    const cities = new Set<string>();
    for (const z of this.zonesSig()) {
      byLevel[this.levelOf(z)]++;
      if (z?.city) cities.add(z.city);
    }
    return { total: this.zonesSig().length, cities: cities.size, byLevel };
  });

  readonly visible = computed(() => {
    const level = this.level();
    const term = this.normalize(this.search());
    return this.sorted().filter((z) => {
      if (level !== 'all' && this.levelOf(z) !== level) return false;
      if (!term) return true;
      return this.normalize([this.name(z), z?.city, z?.arrondissement, z?.sector].join(' ')).includes(term);
    });
  });

  /** Zones visibles regroupées par ville, pour la vue cartes. */
  readonly groups = computed(() => {
    const map = new Map<string, any[]>();
    for (const z of this.visible()) {
      const key = z?.city || 'Ville non précisée';
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(z);
    }
    return [...map.entries()].map(([city, zones]) => ({ city, zones }));
  });

  setView(view: ZoneView): void {
    this.view.set(view);
    try {
      localStorage.setItem(VIEW_STORAGE_KEY, view);
    } catch {
      /* stockage indisponible : le choix vaut pour la session */
    }
  }

  private static storedView(): ZoneView {
    try {
      return localStorage.getItem(VIEW_STORAGE_KEY) === 'cards' ? 'cards' : 'table';
    } catch {
      return 'table';
    }
  }

  setLevel(level: LevelFilter): void {
    this.level.set(this.level() === level ? 'all' : level);
  }

  name(zone: any): string {
    return zone?.territoryName || zone?.neighborhood || zone?.name || (typeof zone === 'string' ? zone : '') || 'Territoire';
  }

  /** Niveau déclaré, sinon déduit (les anciennes zones étaient des quartiers). */
  levelOf(zone: any): ZoneLevel {
    const level = zone?.territoryLevel as ZoneLevel;
    return LEVEL_LABELS[level] ? level : 'neighborhood';
  }

  levelLabel(zone: any): string {
    return LEVEL_LABELS[this.levelOf(zone)];
  }

  levelPlural(level: ZoneLevel): string {
    return LEVEL_PLURALS[level];
  }

  levelIcon(level: ZoneLevel): string {
    return { city: 'location_city', arrondissement: 'map', sector: 'grid_view', neighborhood: 'home_work' }[level];
  }

  /** Territoires parents, du plus large au plus fin, sans le territoire lui-même. */
  parents(zone: any): string[] {
    const chain: [ZoneLevel, string | undefined][] = [
      ['city', zone?.city],
      ['arrondissement', zone?.arrondissement],
      ['sector', zone?.sector],
    ];
    const own = this.levelOf(zone);
    const order: ZoneLevel[] = ['city', 'arrondissement', 'sector', 'neighborhood'];
    return chain
      .filter(([lvl, value]) => !!value && order.indexOf(lvl) < order.indexOf(own))
      .map(([, value]) => value as string);
  }

  trackZone(zone: any): string {
    return zone?.territoryId || zone?._id || this.name(zone);
  }

  private normalize(value: string): string {
    return (value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  }
}
