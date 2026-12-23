import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AgencyCoverageZones } from './coverage-zones';

const ZONES = [
  { territoryLevel: 'neighborhood', territoryId: 'n1', territoryName: 'Zogona', city: 'Ouagadougou', arrondissement: 'Arrondissement 5', sector: 'Secteur 22' },
  { territoryLevel: 'neighborhood', territoryId: 'n2', territoryName: 'Wemtenga', city: 'Ouagadougou', arrondissement: 'Arrondissement 5', sector: 'Secteur 23' },
  { territoryLevel: 'sector', territoryId: 's1', territoryName: 'Secteur 4', city: 'Bobo-Dioulasso' },
  // Ancienne zone sans niveau : traitée comme un quartier.
  { neighborhood: 'Patte d’Oie', city: 'Ouagadougou', sector: 'Secteur 52' },
];

describe('AgencyCoverageZones', () => {
  let fixture: ComponentFixture<AgencyCoverageZones>;
  let component: AgencyCoverageZones;

  beforeEach(async () => {
    localStorage.removeItem('agency.coverageZones.view');
    await TestBed.configureTestingModule({ imports: [AgencyCoverageZones] }).compileComponents();
    fixture = TestBed.createComponent(AgencyCoverageZones);
    component = fixture.componentInstance;
    component.zones = ZONES;
    fixture.detectChanges();
  });

  it('affiche le tableau par défaut, trié par ville puis par nom', () => {
    expect(component.view()).toBe('table');
    const names = [...fixture.nativeElement.querySelectorAll('.cz-table tbody .cz-name strong')].map((el: any) => el.textContent.trim());
    expect(names).toEqual(['Secteur 4', 'Patte d’Oie', 'Wemtenga', 'Zogona']);
  });

  it('compte les territoires, les villes et les niveaux', () => {
    expect(component.counts()).toEqual({
      total: 4,
      cities: 2,
      byLevel: { city: 0, arrondissement: 0, sector: 1, neighborhood: 3 },
    });
  });

  it('filtre par niveau et par recherche sans tenir compte des accents', () => {
    component.setLevel('sector');
    expect(component.visible().map((z) => component.name(z))).toEqual(['Secteur 4']);
    component.setLevel('sector'); // second clic : retour à « Tous »
    component.search.set('ZOGONA');
    expect(component.visible().length).toBe(1);
  });

  it('montre le rattachement sans répéter le territoire lui-même', () => {
    expect(component.parents(ZONES[0])).toEqual(['Ouagadougou', 'Arrondissement 5', 'Secteur 22']);
    expect(component.parents(ZONES[2])).toEqual(['Bobo-Dioulasso']);
  });

  it('regroupe par ville en vue cartes et émet la zone à retirer', () => {
    component.setView('cards');
    fixture.detectChanges();
    expect(localStorage.getItem('agency.coverageZones.view')).toBe('cards');
    expect(fixture.nativeElement.querySelectorAll('.cz-group').length).toBe(2);
    let removed: any = null;
    component.remove.subscribe((z) => (removed = z));
    fixture.nativeElement.querySelector('.cz-card .cz-icon-btn').click();
    expect(removed).toBe(ZONES[2]);
  });
});
