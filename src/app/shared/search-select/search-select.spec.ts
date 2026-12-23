import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { SearchSelectComponent, normalizeSearch, toSearchOptions } from './search-select';

describe('SearchSelectComponent', () => {
  let fixture: ComponentFixture<SearchSelectComponent>;
  let comp: SearchSelectComponent;

  const OPTIONS = [
    { value: 'a', label: 'Équipe Nord', sublabel: 'Wemtenga' },
    { value: 'b', label: 'Equipe Sud', sublabel: 'Zogona' },
    { value: 'c', label: 'Brigade Est' },
  ];

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [SearchSelectComponent] });
    fixture = TestBed.createComponent(SearchSelectComponent);
    comp = fixture.componentInstance;
    comp.options = OPTIONS;
    fixture.detectChanges();
  });

  it('normalise sans accents ni casse', () => {
    expect(normalizeSearch('  ÉQUIPE ')).toBe('equipe');
  });

  it('filtre sur le libellé et la ligne secondaire, sans tenir compte des accents', () => {
    comp.onSearchChange('equipe');
    expect(comp.matches.map((o) => o.value)).toEqual(['a', 'b']);
    comp.onSearchChange('zogona');
    expect(comp.matches.map((o) => o.value)).toEqual(['b']);
  });

  it('émet la valeur choisie et la reflète dans le libellé', () => {
    const emitted: any[] = [];
    comp.valueChange.subscribe((v) => emitted.push(v));
    comp.openPanel();
    comp.choose(OPTIONS[2]);
    expect(emitted).toEqual(['c']);
    expect(comp.displayLabel).toBe('Brigade Est');
    expect(comp.open).toBeFalse();
  });

  it("l'option « tous » émet allValue et s'affiche quand la valeur vaut allValue", () => {
    comp.allLabel = 'Toutes les agences';
    comp.allValue = 'all';
    comp.value = 'a';
    const emitted: any[] = [];
    comp.valueChange.subscribe((v) => emitted.push(v));
    comp.choose(null);
    expect(emitted).toEqual(['all']);
    expect(comp.displayLabel).toBe('Toutes les agences');
    expect(comp.isSelected(null)).toBeTrue();
  });

  it("n'émet pas quand on re-choisit la même valeur", () => {
    comp.value = 'a';
    const spy = jasmine.createSpy('change');
    comp.valueChange.subscribe(spy);
    comp.choose(OPTIONS[0]);
    expect(spy).not.toHaveBeenCalled();
  });

  it('keepSelection=false : émet puis revient au placeholder', () => {
    comp.keepSelection = false;
    comp.placeholder = 'Ajouter une équipe';
    const spy = jasmine.createSpy('change');
    comp.valueChange.subscribe(spy);
    comp.choose(OPTIONS[1]);
    expect(spy).toHaveBeenCalledWith('b');
    expect(comp.displayLabel).toBe('');
  });

  it('navigation clavier : ↓ puis Entrée choisit la correspondance active', fakeAsync(() => {
    comp.openPanel();
    tick();
    comp.onSearchChange('equipe'); // active = 0 (Équipe Nord)
    comp.onSearchKeydown(new KeyboardEvent('keydown', { key: 'ArrowDown' }));
    comp.onSearchKeydown(new KeyboardEvent('keydown', { key: 'Enter' }));
    tick();
    expect(comp.value).toBe('b');
  }));

  it('Échap ferme sans changer la valeur', fakeAsync(() => {
    comp.value = 'a';
    comp.openPanel();
    tick();
    comp.onSearchKeydown(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(comp.open).toBeFalse();
    expect(comp.value).toBe('a');
  }));

  it('ControlValueAccessor : writeValue / onChange / désactivation', () => {
    const onChange = jasmine.createSpy('onChange');
    comp.registerOnChange(onChange);
    comp.writeValue('c');
    expect(comp.displayLabel).toBe('Brigade Est');
    comp.choose(OPTIONS[0]);
    expect(onChange).toHaveBeenCalledWith('a');
    comp.setDisabledState(true);
    comp.openPanel();
    expect(comp.open).toBeFalse();
  });

  it('tolère les valeurs numériques face à des options en chaîne', () => {
    comp.options = [{ value: '12', label: 'Burkina Faso' }];
    comp.value = 12;
    expect(comp.displayLabel).toBe('Burkina Faso');
  });
});

describe('toSearchOptions', () => {
  it('convertit en chaînes, lit les chemins pointés et met en cache par référence', () => {
    const items = [{ _id: 1, name: 'Maison', address: { neighborhood: 'Wemtenga' } }];
    const a = toSearchOptions(items, '_id', 'name', 'address.neighborhood');
    expect(a).toEqual([{ value: '1', label: 'Maison', sublabel: 'Wemtenga' }]);
    expect(toSearchOptions(items, '_id', 'name', 'address.neighborhood')).toBe(a);
    expect(toSearchOptions(null)).toEqual([]);
  });
});
