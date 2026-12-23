import {
  ChangeDetectorRef,
  Component,
  ElementRef,
  EventEmitter,
  HostListener,
  Input,
  OnDestroy,
  Output,
  ViewChild,
  forwardRef,
  inject,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { ControlValueAccessor, FormsModule, NG_VALUE_ACCESSOR } from '@angular/forms';

export type SearchSelectValue = string | number | null;

export interface SearchSelectOption {
  value: string | number;
  label: string;
  /** Ligne secondaire (rôle, ville…), aussi prise en compte par la recherche. */
  sublabel?: string;
  /** Pastille de couleur devant le libellé (équipes…). */
  color?: string;
  disabled?: boolean;
}

/** Au-delà, seules les premières correspondances sont rendues : la recherche sert à affiner. */
const MAX_RENDERED = 200;

const OPTIONS_CACHE = new WeakMap<object, Map<string, SearchSelectOption[]>>();

/**
 * Convertit une liste d'objets en options, avec cache par référence de tableau : utilisable
 * directement dans un template (`[options]="toSearchOptions(villes)"`) sans recréer les
 * options à chaque détection de changements. Les valeurs sont converties en chaîne, comme
 * celles qu'émettait le <select> natif remplacé.
 */
export function toSearchOptions(
  items: readonly any[] | null | undefined,
  valueKey = 'id',
  labelKey = 'name',
  sublabelKey?: string,
): SearchSelectOption[] {
  if (!items) return [];
  const key = `${valueKey}|${labelKey}|${sublabelKey ?? ''}`;
  let byKey = OPTIONS_CACHE.get(items);
  const hit = byKey?.get(key);
  if (hit) return hit;
  // Chemins pointés acceptés (ex. 'address.neighborhood').
  const pick = (o: any, path: string) => path.split('.').reduce((v, k) => v?.[k], o);
  const opts = items.map((i) =>
    typeof i === 'string'
      ? { value: i, label: i }
      : {
          value: String(pick(i, valueKey) ?? ''),
          label: String(pick(i, labelKey) ?? ''),
          sublabel: sublabelKey ? pick(i, sublabelKey) || undefined : undefined,
        },
  );
  if (!byKey) OPTIONS_CACHE.set(items, (byKey = new Map()));
  byKey.set(key, opts);
  return opts;
}

/** Minuscules sans accents : « Équipe » est trouvée en tapant « equipe ». */
export function normalizeSearch(s: string | null | undefined): string {
  return (s ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

/**
 * Liste déroulante avec champ de recherche, pour les listes alimentées par des données
 * (agents, équipes, agences, quartiers, lieux…). Les listes fixes et courtes (statuts,
 * rôles, tailles de page) restent des <select> natifs.
 *
 * - Compatible ngModel et formControlName (ControlValueAccessor), ou [value]/(valueChange).
 * - Panneau en position fixe calculée depuis le déclencheur : non tronqué par les drawers
 *   et cartes en `overflow: auto` ; s'ouvre vers le haut s'il manque de place en bas.
 * - Clavier : ↓/↑ pour naviguer, Entrée pour choisir, Échap pour fermer.
 * - Hauteur / rayon ajustables par les variables CSS --ss-height et --ss-radius.
 */
@Component({
  selector: 'app-search-select',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './search-select.html',
  styleUrl: './search-select.scss',
  providers: [{ provide: NG_VALUE_ACCESSOR, useExisting: forwardRef(() => SearchSelectComponent), multi: true }],
  host: {
    '[class.ss-host--disabled]': 'disabled',
    '[class.ss-host--open]': 'open',
    '[class.ss-host--form]': "appearance === 'form'",
  },
})
export class SearchSelectComponent implements ControlValueAccessor, OnDestroy {
  private host = inject<ElementRef<HTMLElement>>(ElementRef);
  private cdr = inject(ChangeDetectorRef);

  @Input() options: SearchSelectOption[] = [];
  @Input() value: SearchSelectValue = null;
  /** Texte affiché sans sélection. */
  @Input() placeholder = 'Sélectionner…';
  @Input() searchPlaceholder = 'Rechercher…';
  /** Option « toutes / tous » (valeur vide) en tête de liste — pour les barres de filtre. */
  @Input() allLabel: string | null = null;
  /** Valeur émise par l'option allLabel ('' par défaut, comme les <select> remplacés). */
  @Input() allValue: SearchSelectValue = '';
  /** Icône Material à gauche du libellé. */
  @Input() icon: string | null = null;
  @Input() ariaLabel = '';
  @Input() inputId = '';
  @Input() disabled = false;
  @Input() emptyText = 'Aucun résultat';
  /** 'filter' : barres de filtre (42px). 'form' : champs de formulaire (bordure 2px, focus primaire). */
  @Input() appearance: 'filter' | 'form' = 'filter';
  /** false : sélecteur « d'action » (ex. ajouter une équipe) — émet le choix puis revient au placeholder. */
  @Input() keepSelection = true;

  @Output() valueChange = new EventEmitter<SearchSelectValue>();

  @ViewChild('trigger') triggerRef?: ElementRef<HTMLButtonElement>;
  @ViewChild('searchInput') searchRef?: ElementRef<HTMLInputElement>;
  @ViewChild('list') listRef?: ElementRef<HTMLUListElement>;

  open = false;
  search = '';
  activeIndex = -1;
  panelStyle: Record<string, string> = {};
  readonly listId = 'ss-list-' + Math.random().toString(36).slice(2, 9);

  private onChange: (v: SearchSelectValue) => void = () => {};
  private onTouched: () => void = () => {};
  private readonly reposition = () => {
    this.updatePosition();
    this.cdr.markForCheck();
  };

  // ── Affichage ─────────────────────────────────────────────

  get selected(): SearchSelectOption | null {
    if (this.isEmpty(this.value)) return null;
    return this.options.find((o) => this.same(o.value, this.value)) ?? null;
  }

  get displayLabel(): string {
    const s = this.selected;
    if (s) return s.label;
    if (this.allLabel && this.isAll(this.value)) return this.allLabel;
    return '';
  }

  /** Correspondances (libellé + ligne secondaire), sans tenir compte des accents. */
  get matches(): SearchSelectOption[] {
    const term = normalizeSearch(this.search);
    if (!term) return this.options;
    return this.options.filter(
      (o) => normalizeSearch(o.label).includes(term) || normalizeSearch(o.sublabel).includes(term),
    );
  }

  get rendered(): SearchSelectOption[] {
    return this.matches.slice(0, MAX_RENDERED);
  }

  get truncated(): number {
    return Math.max(0, this.matches.length - MAX_RENDERED);
  }

  /** L'option « tous » n'est proposée que sans recherche en cours. */
  get showAll(): boolean {
    return !!this.allLabel && !normalizeSearch(this.search);
  }

  /** Entrées navigables au clavier : [tous?, ...options rendues]. */
  private get entries(): Array<SearchSelectOption | null> {
    return [...(this.showAll ? [null] : []), ...this.rendered];
  }

  isActive(opt: SearchSelectOption | null): boolean {
    return this.entries[this.activeIndex] === opt;
  }

  isSelected(opt: SearchSelectOption | null): boolean {
    return opt ? this.same(opt.value, this.value) : this.isAll(this.value);
  }

  // ── Ouverture / fermeture ─────────────────────────────────

  toggle(): void {
    this.open ? this.close() : this.openPanel();
  }

  openPanel(): void {
    if (this.disabled || this.open) return;
    this.search = '';
    this.open = true;
    this.updatePosition();
    const entries = this.entries;
    const idx = entries.findIndex((e) => this.isSelected(e));
    this.activeIndex = idx >= 0 ? idx : entries.length ? 0 : -1;
    document.addEventListener('scroll', this.reposition, true);
    window.addEventListener('resize', this.reposition);
    setTimeout(() => {
      this.searchRef?.nativeElement.focus();
      this.scrollActiveIntoView();
    });
  }

  close(refocus = false): void {
    if (!this.open) return;
    this.open = false;
    this.search = '';
    this.detach();
    this.onTouched();
    if (refocus) this.triggerRef?.nativeElement.focus();
  }

  @HostListener('document:mousedown', ['$event'])
  onDocumentMouseDown(event: MouseEvent): void {
    if (this.open && !this.host.nativeElement.contains(event.target as Node)) this.close();
  }

  // ── Sélection ─────────────────────────────────────────────

  choose(opt: SearchSelectOption | null): void {
    if (opt?.disabled) return;
    const next = opt ? opt.value : this.allValue;
    if (!this.keepSelection) {
      this.close(true);
      if (opt) this.valueChange.emit(next);
      return;
    }
    const changed = !this.same(next, this.value) && !(this.isAll(next) && this.isAll(this.value));
    this.value = next;
    this.close(true);
    if (changed) {
      this.onChange(next);
      this.valueChange.emit(next);
    }
  }

  // ── Clavier ───────────────────────────────────────────────

  onTriggerKeydown(event: KeyboardEvent): void {
    if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(event.key)) {
      event.preventDefault();
      this.openPanel();
    }
  }

  onSearchKeydown(event: KeyboardEvent): void {
    const n = this.entries.length;
    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault();
        if (n) this.activeIndex = (this.activeIndex + 1) % n;
        this.scrollActiveIntoView();
        break;
      case 'ArrowUp':
        event.preventDefault();
        if (n) this.activeIndex = (this.activeIndex - 1 + n) % n;
        this.scrollActiveIntoView();
        break;
      case 'Enter':
        event.preventDefault();
        if (this.activeIndex >= 0 && this.activeIndex < n) this.choose(this.entries[this.activeIndex]);
        break;
      case 'Escape':
        event.preventDefault();
        event.stopPropagation(); // ne ferme pas le drawer parent
        this.close(true);
        break;
      case 'Tab':
        this.close();
        break;
    }
  }

  onSearchChange(term: string): void {
    this.search = term;
    this.activeIndex = this.entries.length ? 0 : -1;
    if (this.listRef) this.listRef.nativeElement.scrollTop = 0;
  }

  // ── ControlValueAccessor ──────────────────────────────────

  writeValue(v: SearchSelectValue): void {
    this.value = v ?? null;
    this.cdr.markForCheck();
  }
  registerOnChange(fn: (v: SearchSelectValue) => void): void {
    this.onChange = fn;
  }
  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }
  setDisabledState(disabled: boolean): void {
    this.disabled = disabled;
    if (disabled) this.close();
    this.cdr.markForCheck();
  }

  ngOnDestroy(): void {
    this.detach();
  }

  // ── Interne ───────────────────────────────────────────────

  private updatePosition(): void {
    const el = this.triggerRef?.nativeElement;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const width = Math.max(r.width, 240);
    const left = Math.max(8, Math.min(r.left, window.innerWidth - width - 8));
    const below = window.innerHeight - r.bottom;
    const panelMax = 340;
    const up = below < Math.min(panelMax, 260) && r.top > below;
    this.panelStyle = up
      ? { left: `${left}px`, width: `${width}px`, bottom: `${window.innerHeight - r.top + 6}px`, maxHeight: `${Math.min(panelMax, r.top - 16)}px` }
      : { left: `${left}px`, width: `${width}px`, top: `${r.bottom + 6}px`, maxHeight: `${Math.min(panelMax, below - 16)}px` };
  }

  private scrollActiveIntoView(): void {
    setTimeout(() => {
      const item = this.listRef?.nativeElement.querySelector<HTMLElement>('.ss-option--active');
      item?.scrollIntoView({ block: 'nearest' });
    });
  }

  private detach(): void {
    document.removeEventListener('scroll', this.reposition, true);
    window.removeEventListener('resize', this.reposition);
  }

  private isEmpty(v: SearchSelectValue | undefined): boolean {
    return v === null || v === undefined || v === '';
  }

  /** Aucune sélection, ou la valeur de l'option « tous » (ex. 'all'). */
  private isAll(v: SearchSelectValue | undefined): boolean {
    return this.isEmpty(v) || (!this.isEmpty(this.allValue) && String(v) === String(this.allValue));
  }

  /** Tolère string/number mélangés (ids numériques lus depuis un <select> natif, etc.). */
  private same(a: SearchSelectValue | undefined, b: SearchSelectValue | undefined): boolean {
    if (this.isEmpty(a) || this.isEmpty(b)) return false;
    return String(a) === String(b);
  }
}
