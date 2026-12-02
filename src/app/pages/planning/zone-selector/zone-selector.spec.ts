import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { environment } from '../../../../environments/environment';
import { TerritoryItem } from '../models/planning.model';
import { ZoneSelectorComponent } from './zone-selector';

describe('ZoneSelectorComponent', () => {
  let fixture: ComponentFixture<ZoneSelectorComponent>;
  let component: ZoneSelectorComponent;
  let httpTestingController: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [ZoneSelectorComponent],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });

    fixture = TestBed.createComponent(ZoneSelectorComponent);
    component = fixture.componentInstance;
    httpTestingController = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpTestingController.verify();
    fixture.destroy();
  });

  it('inclut les subdivisions rattachées directement à une ville et conserve les cascades complètes', () => {
    component.ngOnInit();

    const countries: TerritoryItem[] = [
      { _id: 'country-bf', name: 'Burkina Faso' },
      { _id: 'country-ne', name: 'Niger' },
    ];
    const cities: TerritoryItem[] = [
      { _id: 'city-koudougou', name: 'Koudougou', countryId: 'country-bf' },
      { _id: 'city-with-arrondissement', name: 'Ville avec arrondissement', countryId: 'country-ne' },
      { _id: 'city-without-country', name: 'Ville sans pays' },
    ];
    const arrondissements: TerritoryItem[] = [
      { _id: 'arr-koudougou', name: 'Arrondissement 1', cityId: 'city-koudougou' },
      { _id: 'arr-1', name: 'Arrondissement 1', cityId: 'city-with-arrondissement' },
    ];
    const sectors: TerritoryItem[] = [
      { _id: 'sector-koudougou', name: 'Secteur 1', cityId: 'city-koudougou' },
      { _id: 'sector-1', name: 'Secteur 1', arrondissementId: 'arr-1' },
    ];
    const neighborhoods: TerritoryItem[] = [
      { _id: 'neighborhood-koudougou', name: 'Quartier 1', sectorId: 'sector-koudougou' },
      { _id: 'neighborhood-city', name: 'Quartier central', cityId: 'city-koudougou' },
      { _id: 'neighborhood-arrondissement', name: 'Quartier 2', arrondissementId: 'arr-1' },
      { _id: 'neighborhood-sector', name: 'Quartier 3', sectorId: 'sector-1' },
    ];

    httpTestingController.expectOne(`${environment.apiUrl}/territories/countries`).flush(countries);
    httpTestingController.expectOne(`${environment.apiUrl}/territories/cities`).flush(cities);
    httpTestingController.expectOne(`${environment.apiUrl}/territories/arrondissements`).flush(arrondissements);
    httpTestingController.expectOne(`${environment.apiUrl}/territories/sectors`).flush(sectors);
    httpTestingController.expectOne(`${environment.apiUrl}/territories/neighborhoods`).flush(neighborhoods);

    const [burkinaFaso, niger, countryUnassigned] = component.rawTree();
    expect(burkinaFaso.label).toBe('Burkina Faso');
    expect(burkinaFaso.selectable).toBe(false);
    expect(burkinaFaso.children?.map(node => node.key)).toEqual(['city-city-koudougou']);
    expect(niger.children?.map(node => node.key)).toEqual(['city-city-with-arrondissement']);
    expect(countryUnassigned.label).toBe('Pays non renseigné');

    const koudougou = burkinaFaso.children?.[0];
    expect(koudougou?.children?.map(node => node.key)).toEqual([
      'arr-arr-koudougou',
      'sec-sector-koudougou',
      'nbh-neighborhood-city',
    ]);
    expect(koudougou?.children?.[0].children).toBeUndefined();
    expect(koudougou?.children?.[1].children?.map(node => node.key)).toEqual([
      'nbh-neighborhood-koudougou',
    ]);

    const cityWithArrondissement = niger.children?.[0];
    const arrondissement = cityWithArrondissement?.children?.[0];
    expect(arrondissement?.children?.map(node => node.key)).toEqual([
      'sec-sector-1',
      'nbh-neighborhood-arrondissement',
    ]);
    expect(arrondissement?.children?.[0].children?.map(node => node.key)).toEqual([
      'nbh-neighborhood-sector',
    ]);
  });
});
