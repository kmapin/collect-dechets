import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import {
  TerritoryAddressComponent,
  TerritoryAddressValue,
  primeTerritoryAddressCache,
  resetTerritoryAddressCache,
} from './territory-address';

/**
 * Découpage de test :
 * - Ouagadougou : ville → arrondissement → secteur → quartier (4 niveaux)
 * - Bobo-Dioulasso : ville → secteur → quartier (pas d'arrondissement)
 * - Koudougou : ville → quartiers directs
 */
const DATA: any = {
  pays: [{ id: 'bf', name: 'Burkina Faso' }],
  villes: [
    { id: 'ouaga', name: 'Ouagadougou', countryId: 'bf' },
    { id: 'bobo', name: 'Bobo-Dioulasso', countryId: 'bf' },
    { id: 'kdg', name: 'Koudougou', countryId: 'bf' },
  ],
  arrondissements: [{ id: 'a5', name: 'Arrondissement 5', cityId: 'ouaga' }],
  secteurs: [
    { id: 's22', name: 'Secteur 22', arrondissementId: 'a5', cityId: 'ouaga' },
    { id: 's3', name: 'Secteur 3', cityId: 'bobo' },
  ],
  quartiers: [
    { id: 'zog', name: 'Zogona', sectorId: 's22' },
    { id: 'dar', name: 'Dar-es-Salam', sectorId: 's3' },
    { id: 'pal', name: 'Palogo', cityId: 'kdg' },
  ],
};

describe('TerritoryAddressComponent', () => {
  let fixture: ComponentFixture<TerritoryAddressComponent>;
  let comp: TerritoryAddressComponent;
  let last: TerritoryAddressValue | undefined;

  function create(value?: TerritoryAddressValue) {
    fixture = TestBed.createComponent(TerritoryAddressComponent);
    comp = fixture.componentInstance;
    if (value) comp.value = value;
    comp.valueChange.subscribe((v) => (last = v));
    fixture.detectChanges();
  }

  beforeEach(() => {
    primeTerritoryAddressCache(DATA);
    last = undefined;
    TestBed.configureTestingModule({
      imports: [TerritoryAddressComponent],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
  });

  afterEach(() => resetTerritoryAddressCache());

  it('présélectionne le pays unique et propose ses villes', () => {
    create();
    expect(comp.paysId).toBe('bf');
    expect(comp.villesOptions.map((o) => o.label)).toEqual(['Bobo-Dioulasso', 'Koudougou', 'Ouagadougou']);
  });

  it('Ouagadougou : arrondissement → secteur → quartier', () => {
    create();
    comp.changerVille('ouaga');
    expect(comp.arrondissementsOptions.length).toBe(1);
    expect(comp.secteursOptions.length).toBe(0); // attend l'arrondissement
    comp.changerArrondissement('a5');
    expect(comp.secteursOptions.map((o) => o.label)).toEqual(['Secteur 22']);
    comp.changerSecteur('s22');
    comp.changerQuartier('zog');
    expect(last).toEqual(jasmine.objectContaining({
      countryId: 'bf', city: 'Ouagadougou', cityId: 'ouaga',
      arrondissement: 'Arrondissement 5', sector: 'Secteur 22', neighborhood: 'Zogona', neighborhoodId: 'zog',
    }));
    expect(comp.missingLevels).toEqual([]);
  });

  it('Bobo-Dioulasso : pas de champ arrondissement, secteur directement sous la ville', () => {
    create();
    comp.changerVille('bobo');
    expect(comp.arrondissementsOptions.length).toBe(0);
    expect(comp.secteursOptions.map((o) => o.label)).toEqual(['Secteur 3']);
    expect(comp.missingLevels).toEqual(['secteur']);
    comp.changerSecteur('s3');
    expect(comp.quartiersOptions.map((o) => o.label)).toEqual(['Dar-es-Salam']);
  });

  it('Koudougou : quartiers directement sous la ville', () => {
    create();
    comp.changerVille('kdg');
    expect(comp.secteursOptions.length).toBe(0);
    expect(comp.quartiersOptions.map((o) => o.label)).toEqual(['Palogo']);
  });

  it('changer de ville vide les niveaux inférieurs', () => {
    create();
    comp.changerVille('bobo');
    comp.changerSecteur('s3');
    comp.changerVille('kdg');
    expect(comp.secteurId).toBeNull();
    expect(last?.sector).toBe('');
  });

  it('restaure une adresse enregistrée par libellés (sans ids)', () => {
    create({ city: 'Ouagadougou', arrondissement: 'arrondissement 5', sector: 'Secteur 22', neighborhood: 'Zogona' });
    expect([comp.villeId, comp.arrondissementId, comp.secteurId, comp.quartierId]).toEqual(['ouaga', 'a5', 's22', 'zog']);
  });

  it("n'affiche que les champs des niveaux existants", () => {
    create();
    comp.changerVille('bobo');
    fixture.detectChanges();
    const labels = [...fixture.nativeElement.querySelectorAll('.ta-label')].map((l: any) => l.textContent.trim());
    expect(labels).toEqual(['Ville', 'Secteur']);
  });
});
