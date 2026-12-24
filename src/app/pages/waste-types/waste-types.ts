import { Component, DestroyRef, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { Meta, Title } from '@angular/platform-browser';
import { RouterModule } from '@angular/router';
import { WASTE_CODES, WasteReference, WasteReferenceService } from '../../services/waste-reference.service';
import { PageHeroComponent } from '../../shared/page-hero/page-hero';

export interface WasteType {
  id: string;
  code?: string | null;
  name: string;
  description: string;
  icon: string;
  color: string;
  instructions: string[];
  acceptedItems: string[];
  rejectedItems: string[];
  tips: string[];
  frequency: string;
  binColor: string;
}

export interface Category {
  id: string;
  name: string;
  icon: string;
}

@Component({
  selector: 'app-waste-types',
  imports: [RouterModule, FormsModule, PageHeroComponent],
  templateUrl: './waste-types.html',
  styleUrl: './waste-types.scss'
})
export class WasteTypes implements OnInit {
  private readonly wasteReference = inject(WasteReferenceService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly title = inject(Title);
  private readonly meta = inject(Meta);

  selectedCategory = 'all';
  /** Recherche « Où jeter… ? » : nom d'objet ou de type de déchet. */
  query = '';
  /** Le référentiel est en cours de chargement (évite l'affichage puis le remplacement du contenu fixe). */
  loading = true;

  /** true quand les fiches viennent du référentiel géré par l'administrateur (T78). */
  fromApi = false;

  categories: Category[] = FALLBACK_CATEGORIES;
  wasteTypes: WasteType[] = FALLBACK_WASTE_TYPES;

  ngOnInit(): void {
    this.title.setTitle('Guide du tri des déchets — ZéroDéchet+');
    this.meta.updateTag({
      name: 'description',
      content: 'Quel déchet dans quel bac ? Consignes de tri, objets acceptés et refusés, fréquence de collecte et bonnes pratiques.',
    });

    // Le référentiel géré par l'administrateur remplace le contenu fixe s'il est renseigné.
    this.wasteReference.listPublic().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (list) => {
        if (list?.length) {
          this.wasteTypes = list.map(toWasteType);
          this.categories = buildCategories(list);
          this.fromApi = true;
          this.selectedCategory = 'all';
        }
        this.loading = false;
      },
      error: () => { this.loading = false; /* secours : contenu fixe */ },
    });
  }

  selectCategory(categoryId: string): void {
    this.selectedCategory = categoryId;
  }

  clearFilters(): void {
    this.query = '';
    this.selectedCategory = 'all';
  }

  /** Fiches de la catégorie choisie (sans la recherche). */
  private inCategory(categoryId: string): WasteType[] {
    if (categoryId === 'all') return this.wasteTypes;
    if (this.fromApi) return this.wasteTypes.filter(type => type.code === categoryId);
    const ids = FALLBACK_CATEGORY_MAP[categoryId] || [];
    return this.wasteTypes.filter(type => ids.includes(type.id));
  }

  /** Nombre de fiches par catégorie, recherche comprise (affiché sur les filtres). */
  countFor(categoryId: string): number {
    return this.inCategory(categoryId).filter(t => this.matchesQuery(t)).length;
  }

  getFilteredWasteTypes(): WasteType[] {
    return this.inCategory(this.selectedCategory).filter(t => this.matchesQuery(t));
  }

  /** La fiche contient le texte recherché (nom, description, objets, consignes). */
  private matchesQuery(type: WasteType): boolean {
    const q = normalize(this.query);
    if (!q) return true;
    return [type.name, type.description, ...type.acceptedItems, ...type.rejectedItems, ...type.instructions, ...type.tips]
      .some(text => normalize(text).includes(q));
  }

  /** Met en évidence un objet correspondant à la recherche. */
  isMatch(item: string): boolean {
    const q = normalize(this.query);
    return !!q && normalize(item).includes(q);
  }

  /** Icône Material (« recycling ») ou caractère libre (emoji) saisi par l'administrateur. */
  isMaterialIcon(icon: string): boolean {
    return /^[a-z0-9_]+$/.test(icon || '');
  }

  /** Couleur de la pastille du bac : binColor s'il est une couleur, sinon la couleur de la fiche. */
  binSwatch(wasteType: WasteType): string {
    return HEX_RE.test(wasteType.binColor) ? wasteType.binColor : wasteType.color;
  }

  getBinColorName(color: string): string {
    if (color && !HEX_RE.test(color)) return color.toLowerCase();
    const colorMap: { [key: string]: string } = {
      '#4caf50': 'vert',
      '#ffeb3b': 'jaune',
      '#2196f3': 'bleu',
      '#8bc34a': 'vert clair',
      '#8d6e63': 'marron',
      '#f44336': 'rouge',
      '#9c27b0': 'violet'
    };
    return colorMap[(color || '').toLowerCase()] || 'standard';
  }
}

function normalize(v: string): string {
  return (v || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
}

const FALLBACK_CATEGORY_MAP: Record<string, string[]> = {
  household: ['1'],
  recyclable: ['2', '3'],
  organic: ['4'],
  hazardous: ['5', '6'],
};

const HEX_RE = /^#[0-9a-fA-F]{3}([0-9a-fA-F]{3})?$/;
const DEFAULT_COLOR = '#4caf50';

/** Convertit une fiche du référentiel en carte affichable. */
export function toWasteType(ref: WasteReference): WasteType {
  const color = ref.color && HEX_RE.test(ref.color) ? ref.color : DEFAULT_COLOR;
  return {
    id: ref._id,
    code: ref.code ?? null,
    name: ref.name,
    description: ref.description ?? '',
    icon: ref.icon || 'delete',
    color,
    binColor: ref.binColor || color,
    frequency: ref.frequency ?? '',
    instructions: ref.instructions ?? [],
    acceptedItems: ref.acceptedItems ?? [],
    rejectedItems: ref.rejectedItems ?? [],
    tips: ref.tips ?? [],
  };
}

/** Une catégorie par code présent dans le référentiel, dans l'ordre des codes. */
export function buildCategories(list: WasteReference[]): Category[] {
  const present = new Set(list.map(r => r.code).filter(Boolean));
  return [
    { id: 'all', name: 'Tous', icon: 'category' },
    ...WASTE_CODES.filter(c => present.has(c.value)).map(c => ({ id: c.value, name: c.label, icon: CODE_ICONS[c.value] })),
  ];
}

const CODE_ICONS: Record<string, string> = {
  menagers: 'home',
  recyclables: 'recycling',
  verts: 'eco',
  encombrants: 'chair',
  speciaux: 'warning',
};

const FALLBACK_CATEGORIES: Category[] = [
  { id: 'all', name: 'Tous', icon: 'category' },
  { id: 'household', name: 'Ménagers', icon: 'home' },
  { id: 'recyclable', name: 'Recyclables', icon: 'recycling' },
  { id: 'organic', name: 'Organiques', icon: 'eco' },
  { id: 'hazardous', name: 'Dangereux', icon: 'warning' }
];

/** Contenu de secours, affiché tant que le référentiel est vide ou injoignable. */
const FALLBACK_WASTE_TYPES: WasteType[] = [
  {
    id: '1',
    name: 'Déchets Ménagers',
    description: 'Déchets non recyclables du quotidien',
    icon: 'delete',
    color: '#4caf50',
    binColor: '#4caf50',
    frequency: 'hebdomadaire',
    instructions: [
      'Placer dans le bac vert avec couvercle bien fermé',
      'Sortir la veille au soir ou le matin avant 7h',
      'Utiliser des sacs plastiques fermés',
      'Ne pas dépasser le niveau du bac'
    ],
    acceptedItems: [
      'Épluchures de légumes', 'Restes alimentaires', 'Papiers souillés',
      'Mouchoirs usagés', 'Litière de chat', 'Couches', 'Emballages non recyclables'
    ],
    rejectedItems: [
      'Verre', 'Métaux', 'Plastiques recyclables', 'Papiers propres',
      'Déchets dangereux', 'Électronique', 'Piles'
    ],
    tips: [
      'Composter les déchets organiques si possible',
      'Réduire les emballages à la source',
      'Nettoyer le bac régulièrement',
      'Éviter les liquides dans le bac'
    ]
  },
  {
    id: '2',
    name: 'Recyclables',
    description: 'Plastiques, papiers, cartons et métaux',
    icon: 'recycling',
    color: '#2196f3',
    binColor: '#ffeb3b',
    frequency: 'bi-hebdomadaire',
    instructions: [
      'Placer dans le bac jaune',
      'Rincer les contenants avant tri',
      'Ne pas imbriquer les emballages',
      'Retirer les bouchons et couvercles'
    ],
    acceptedItems: [
      'Bouteilles plastiques', 'Flacons de shampoing', 'Boîtes de conserve',
      'Canettes', 'Journaux', 'Magazines', 'Cartons', 'Briques alimentaires'
    ],
    rejectedItems: [
      'Plastiques noirs', 'Papiers gras', 'Verre', 'Polystyrène',
      'Films plastiques', 'Papiers peints', 'Cartons souillés'
    ],
    tips: [
      'Vider complètement les contenants',
      'Plier les cartons pour gagner de la place',
      'Séparer les différents matériaux',
      'Consulter les symboles de recyclage'
    ]
  },
  {
    id: '3',
    name: 'Verre',
    description: 'Bouteilles, pots et bocaux en verre',
    icon: 'wine_bar',
    color: '#4caf50',
    binColor: '#4caf50',
    frequency: 'mensuelle',
    instructions: [
      'Déposer dans les conteneurs verts',
      'Retirer bouchons et couvercles',
      'Vider complètement les contenants',
      'Ne pas casser le verre'
    ],
    acceptedItems: [
      'Bouteilles de vin', 'Bouteilles de bière', 'Pots de confiture',
      'Bocaux de conserve', 'Flacons de parfum', 'Bouteilles d\'huile'
    ],
    rejectedItems: [
      'Miroirs', 'Vitres', 'Ampoules', 'Vaisselle en verre',
      'Verre à boire', 'Pyrex', 'Cristal'
    ],
    tips: [
      'Trier par couleur si demandé',
      'Attention aux éclats de verre',
      'Utiliser les points de collecte dédiés',
      'Le verre se recycle à l\'infini'
    ]
  },
  {
    id: '4',
    name: 'Déchets Organiques',
    description: 'Déchets de cuisine et de jardin compostables',
    icon: 'eco',
    color: '#8bc34a',
    binColor: '#8d6e63',
    frequency: 'bi-hebdomadaire',
    instructions: [
      'Utiliser le bac marron avec sacs compostables',
      'Éviter les liquides et graisses',
      'Mélanger déchets verts et bruns',
      'Aérer régulièrement le compost'
    ],
    acceptedItems: [
      'Épluchures de fruits', 'Marc de café', 'Coquilles d\'œufs',
      'Feuilles mortes', 'Tontes de gazon', 'Branches fines', 'Fleurs fanées'
    ],
    rejectedItems: [
      'Viande et poisson', 'Produits laitiers', 'Huiles de cuisson',
      'Excréments d\'animaux', 'Plantes malades', 'Mauvaises herbes montées en graines'
    ],
    tips: [
      'Alterner matières sèches et humides',
      'Broyer les déchets volumineux',
      'Maintenir une bonne humidité',
      'Retourner le compost régulièrement'
    ]
  },
  {
    id: '5',
    name: 'Déchets Dangereux',
    description: 'Produits chimiques et toxiques',
    icon: 'dangerous',
    color: '#f44336',
    binColor: '#f44336',
    frequency: 'sur rendez-vous',
    instructions: [
      'Apporter en déchetterie ou points de collecte',
      'Conserver dans emballage d\'origine',
      'Ne jamais mélanger les produits',
      'Porter des équipements de protection'
    ],
    acceptedItems: [
      'Peintures', 'Solvants', 'Pesticides', 'Batteries de voiture',
      'Huiles de vidange', 'Produits de nettoyage', 'Médicaments périmés'
    ],
    rejectedItems: [
      'Déchets radioactifs', 'Explosifs', 'Amiante',
      'Déchets hospitaliers infectieux'
    ],
    tips: [
      'Ne jamais jeter dans les égouts',
      'Utiliser les collectes spécialisées',
      'Privilégier les produits écologiques',
      'Respecter les doses d\'utilisation'
    ]
  },
  {
    id: '6',
    name: 'Électronique',
    description: 'Appareils électriques et électroniques',
    icon: 'devices',
    color: '#9c27b0',
    binColor: '#9c27b0',
    frequency: 'sur demande',
    instructions: [
      'Déposer en magasin ou déchetterie',
      'Effacer les données personnelles',
      'Retirer les piles et batteries',
      'Conserver les accessoires ensemble'
    ],
    acceptedItems: [
      'Smartphones', 'Ordinateurs', 'Télévisions', 'Électroménager',
      'Câbles électriques', 'Chargeurs', 'Consoles de jeux'
    ],
    rejectedItems: [
      'Appareils contenant de l\'amiante',
      'Équipements médicaux implantables'
    ],
    tips: [
      'Privilégier la réparation',
      'Donner si l\'appareil fonctionne',
      'Utiliser les reprises en magasin',
      'Séparer les différents matériaux'
    ]
  }
];
