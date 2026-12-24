import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Subject, of, throwError } from 'rxjs';
import { WasteTypes, buildCategories, toWasteType } from './waste-types';
import { WasteReference, WasteReferenceService } from '../../services/waste-reference.service';

const ref = (over: Partial<WasteReference> = {}): WasteReference => ({
  _id: 'a1', name: 'Recyclables', code: 'recyclables', description: 'Plastiques', icon: '♻️',
  color: '#10B981', binColor: 'Vert', frequency: 'Hebdomadaire', tips: ['Rincer'], instructions: [],
  acceptedItems: ['Canettes'], rejectedItems: [], order: 1, active: true, ...over,
});

describe('WasteTypes (T78)', () => {
  function setup(response: any) {
    TestBed.configureTestingModule({
      imports: [WasteTypes],
      providers: [provideRouter([]), { provide: WasteReferenceService, useValue: { listPublic: () => response } }],
    });
    const fixture = TestBed.createComponent(WasteTypes);
    fixture.detectChanges();
    return fixture;
  }

  it('affiche les fiches du référentiel quand il est renseigné', () => {
    const fixture = setup(of([ref(), ref({ _id: 'b2', name: 'Verts', code: 'verts', icon: 'eco' })]));
    const c = fixture.componentInstance;
    expect(c.fromApi).toBe(true);
    expect(c.wasteTypes.map((w) => w.name)).toEqual(['Recyclables', 'Verts']);
    expect(c.categories.map((k) => k.id)).toEqual(['all', 'recyclables', 'verts']);
    c.selectCategory('verts');
    expect(c.getFilteredWasteTypes().map((w) => w.name)).toEqual(['Verts']);
    expect(fixture.nativeElement.textContent).toContain('Recyclables');
  });

  it('garde le contenu par défaut si le référentiel est vide ou injoignable', () => {
    const vide = setup(of([])).componentInstance;
    expect(vide.fromApi).toBe(false);
    expect(vide.wasteTypes.length).toBe(6);
    TestBed.resetTestingModule();
    const ko = setup(throwError(() => new Error('réseau'))).componentInstance;
    expect(ko.fromApi).toBe(false);
    expect(ko.wasteTypes.length).toBe(6);
  });

  it('recherche « Où jeter… ? » : objets, sans accents ni majuscules, avec compteurs', () => {
    const c = setup(of([])).componentInstance;
    expect(c.loading).toBe(false);
    c.query = 'BOITES de conserve';
    expect(c.getFilteredWasteTypes().map((w) => w.name)).toEqual(['Recyclables']);
    expect(c.isMatch('Boîtes de conserve')).toBe(true);
    expect(c.isMatch('Canettes')).toBe(false);
    expect(c.countFor('all')).toBe(1);
    expect(c.countFor('hazardous')).toBe(0);
    c.query = 'introuvable';
    expect(c.getFilteredWasteTypes().length).toBe(0);
    c.clearFilters();
    expect(c.getFilteredWasteTypes().length).toBe(6);
  });

  it('affiche un chargement tant que le référentiel n’a pas répondu', () => {
    const c = setup(new Subject<WasteReference[]>()).componentInstance;
    expect(c.loading).toBe(true);
  });

  it('convertit une fiche : couleur invalide remplacée, libellé de bac libre conservé', () => {
    const w = toWasteType(ref({ color: 'vert', binColor: 'Gris' }));
    expect(w.color).toBe('#4caf50');
    expect(w.binColor).toBe('Gris');
    expect(buildCategories([ref({ code: null })]).length).toBe(1);
  });
});
