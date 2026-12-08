import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { Arrondissement, City, Quartier, Sector } from '../../models/countries-org.model';
import { ServiceLocation } from '../../models/service-location.model';
import { ServiceLocationService } from '../../services/service-location.service';
import { TerritoryHttpService } from '../../services/territory-http.service';
import { AuthService } from '../../services/auth.service';
import { NotificationService } from '../../services/notification.service';
import { ConfirmDialogService } from '../../services/confirm-dialog.service';
import { ServiceLocationsComponent } from './service-locations';

describe('ServiceLocationsComponent - découpage dynamique', () => {
  let fixture: ComponentFixture<ServiceLocationsComponent>;
  let component: ServiceLocationsComponent;
  let territoryService: jasmine.SpyObj<TerritoryHttpService>;
  let serviceLocationService: jasmine.SpyObj<ServiceLocationService>;

  const city = { id: 'city-1', name: 'Ville A' } as City;
  const cityWithoutSubdivisions = { id: 'city-2', name: 'Ville B' } as City;
  const arrondissement = { id: 'arr-1', name: 'Arrondissement A', cityId: city.id } as Arrondissement;
  const sectorInArrondissement = {
    id: 'sector-1',
    name: 'Secteur A',
    arrondissementId: arrondissement.id,
    cityId: city.id,
  } as Sector;
  const directCitySector = {
    id: 'sector-2',
    name: 'Secteur direct',
    cityId: city.id,
  } as Sector;
  const neighborhood = {
    id: 'neighborhood-1',
    name: 'Quartier A',
    sectorId: sectorInArrondissement.id,
  } as Quartier;
  const directCityNeighborhood = {
    id: 'neighborhood-2',
    name: 'Quartier direct',
    cityId: city.id,
  } as Quartier;
  const neighborhoodInDirectSector = {
    id: 'neighborhood-3',
    name: 'Quartier du secteur direct',
    sectorId: directCitySector.id,
  } as Quartier;

  beforeEach(async () => {
    territoryService = jasmine.createSpyObj<TerritoryHttpService>('TerritoryHttpService', [
      'getAllCities',
      'getArrondissementsByCity',
      'getAllSectors',
      'getSectorsByArrondissement',
      'getNeighborhoodsBySector',
      'getAllNeighborhoods',
    ]);
    territoryService.getAllCities.and.returnValue(of([city, cityWithoutSubdivisions]));
    territoryService.getArrondissementsByCity.and.returnValue(of([arrondissement]));
    territoryService.getAllSectors.and.returnValue(of([directCitySector]));
    territoryService.getSectorsByArrondissement.and.returnValue(of([sectorInArrondissement]));
    territoryService.getNeighborhoodsBySector.and.returnValue(of([neighborhood]));
    territoryService.getAllNeighborhoods.and.returnValue(of([directCityNeighborhood]));

    serviceLocationService = jasmine.createSpyObj<ServiceLocationService>('ServiceLocationService', [
      'listMine$',
      'create$',
      'update$',
      'delete$',
      'getById$',
      'listByClient$',
      'getQrCode$',
    ]);
    serviceLocationService.listMine$.and.returnValue(of({ success: true, data: [] }));
    serviceLocationService.create$.and.returnValue(of({
      success: true,
      data: {
        _id: 'location-1',
        userId: 'client-1',
        name: 'Maison',
        type: 'maison',
        address: { city: cityWithoutSubdivisions.name },
        coverageStatus: 'pending',
        status: 'active',
        createdAt: '',
        updatedAt: '',
      } as ServiceLocation,
    }));

    await TestBed.configureTestingModule({
      imports: [ServiceLocationsComponent],
      providers: [
        { provide: AuthService, useValue: { getCurrentUser: () => ({ role: 'client' }) } },
        { provide: ServiceLocationService, useValue: serviceLocationService },
        { provide: TerritoryHttpService, useValue: territoryService },
        { provide: NotificationService, useValue: { showError: jasmine.createSpy('showError'), showSuccess: jasmine.createSpy('showSuccess') } },
        { provide: ConfirmDialogService, useValue: { confirm: jasmine.createSpy('confirm') } },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(ServiceLocationsComponent);
    component = fixture.componentInstance;
    component.cities = [city, cityWithoutSubdivisions];
  });

  it('affiche seulement les niveaux réellement présents pour une ville à secteurs directs', () => {
    territoryService.getArrondissementsByCity.and.returnValue(of([]));
    territoryService.getAllSectors.and.returnValue(of([directCitySector]));
    territoryService.getNeighborhoodsBySector.and.returnValue(of([neighborhoodInDirectSector]));

    component.onCityChange(city.id);

    expect(component.showArrondissementField).toBeFalse();
    expect(component.showSectorField).toBeTrue();
    expect(component.showNeighborhoodField).toBeFalse();

    component.onSectorChange(directCitySector.id);

    expect(component.showNeighborhoodField).toBeTrue();
  });

  it('affiche un quartier rattaché directement à la ville quand elle ne possède pas de secteurs', () => {
    territoryService.getArrondissementsByCity.and.returnValue(of([]));
    territoryService.getAllSectors.and.returnValue(of([]));
    territoryService.getAllNeighborhoods.and.returnValue(of([directCityNeighborhood]));

    component.onCityChange(city.id);

    expect(component.showArrondissementField).toBeFalse();
    expect(component.showSectorField).toBeFalse();
    expect(component.showNeighborhoodField).toBeTrue();
  });

  it('charge la hiérarchie arrondissement, secteur et quartier par leurs relations', () => {
    component.onCityChange(city.id);

    expect(component.showArrondissementField).toBeTrue();
    expect(component.showSectorField).toBeFalse();

    component.onArrondissementChange(arrondissement.id);

    expect(component.showSectorField).toBeTrue();
    expect(component.showNeighborhoodField).toBeFalse();

    component.onSectorChange(sectorInArrondissement.id);

    expect(component.showNeighborhoodField).toBeTrue();
    expect(component.form.neighborhoodId).toBe('');
  });

  it('préremplit la position depuis l’unité géographique la plus précise disponible', () => {
    const cityWithCoordinates = { ...city, latitude: 12.1, longitude: -1.6 };
    const arrondissementWithCoordinates = { ...arrondissement, latitude: 12.2, longitude: -1.5 };
    const sectorWithCoordinates = { ...sectorInArrondissement, latitude: 12.3, longitude: -1.4 };
    const neighborhoodWithoutCoordinates = {
      ...neighborhood,
      id: 'neighborhood-without-coordinates',
      latitude: null,
      longitude: null,
    };
    const neighborhoodWithCoordinates = {
      ...neighborhood,
      id: 'neighborhood-with-coordinates',
      latitude: 12.4,
      longitude: -1.3,
    };
    component.cities = [cityWithCoordinates, cityWithoutSubdivisions];
    territoryService.getArrondissementsByCity.and.returnValue(of([arrondissementWithCoordinates]));
    territoryService.getSectorsByArrondissement.and.returnValue(of([sectorWithCoordinates]));
    territoryService.getNeighborhoodsBySector.and.returnValue(of([
      neighborhoodWithoutCoordinates,
      neighborhoodWithCoordinates,
    ]));

    component.onCityChange(city.id);
    expect(component.form.latitude).toBe(12.1);
    expect(component.form.longitude).toBe(-1.6);

    component.onArrondissementChange(arrondissement.id);
    expect(component.form.latitude).toBe(12.2);
    expect(component.form.longitude).toBe(-1.5);

    component.onSectorChange(sectorInArrondissement.id);
    expect(component.form.latitude).toBe(12.3);
    expect(component.form.longitude).toBe(-1.4);

    component.onNeighborhoodChange(neighborhoodWithoutCoordinates.id);
    expect(component.form.latitude).toBe(12.3);
    expect(component.form.longitude).toBe(-1.4);

    component.onNeighborhoodChange(neighborhoodWithCoordinates.id);
    expect(component.form.latitude).toBe(12.4);
    expect(component.form.longitude).toBe(-1.3);
  });

  it('restaure les choix territoriaux existants à l’édition', () => {
    component.editingId = 'location-1';
    component.form = {
      ...component.form,
      city: city.name,
      cityId: city.id,
      arrondissement: arrondissement.name,
      arrondissementId: arrondissement.id,
      sector: sectorInArrondissement.name,
      sectorId: sectorInArrondissement.id,
      neighborhood: neighborhood.name,
      neighborhoodId: neighborhood.id,
      latitude: 12.40484,
      longitude: -1.50766,
    };

    component.onCityChange(city.id, true);

    expect(component.form.arrondissementId).toBe(arrondissement.id);
    expect(component.form.sectorId).toBe(sectorInArrondissement.id);
    expect(component.form.neighborhoodId).toBe(neighborhood.id);
    expect(component.form.latitude).toBe(12.40484);
    expect(component.form.longitude).toBe(-1.50766);
    expect(component.hasFormChanged()).toBeFalse();
  });

  it('utilise les coordonnées du secteur lorsqu’il est changé pendant l’édition', () => {
    const sectorWithCoordinates = {
      ...sectorInArrondissement,
      latitude: 11.1650481983104,
      longitude: -4.30524003415437,
    };
    component.editingId = 'location-1';
    component.sectors = [sectorWithCoordinates];
    component.form = {
      ...component.form,
      latitude: 12.40484,
      longitude: -1.50766,
    };
    territoryService.getNeighborhoodsBySector.and.returnValue(of([]));

    component.onSectorChange(sectorWithCoordinates.id);

    expect(component.form.latitude).toBe(11.1650481983104);
    expect(component.form.longitude).toBe(-4.30524003415437);
  });

  it('réinitialise les niveaux enfants quand l’arrondissement ou le secteur change', () => {
    component.onCityChange(city.id);
    component.form = {
      ...component.form,
      sector: sectorInArrondissement.name,
      sectorId: sectorInArrondissement.id,
      neighborhood: neighborhood.name,
      neighborhoodId: neighborhood.id,
    };

    component.onArrondissementChange(arrondissement.id);

    expect(component.form.sectorId).toBe('');
    expect(component.form.neighborhoodId).toBe('');

    component.form = {
      ...component.form,
      sector: sectorInArrondissement.name,
      sectorId: sectorInArrondissement.id,
      neighborhood: neighborhood.name,
      neighborhoodId: neighborhood.id,
    };
    component.onSectorChange(sectorInArrondissement.id);

    expect(component.form.neighborhoodId).toBe('');
  });

  it('gère une ville sans subdivision et réinitialise les valeurs dépendantes au changement de ville', () => {
    territoryService.getArrondissementsByCity.and.returnValue(of([]));
    territoryService.getAllSectors.and.returnValue(of([]));
    territoryService.getAllNeighborhoods.and.returnValue(of([]));

    component.form = {
      ...component.form,
      arrondissement: arrondissement.name,
      arrondissementId: arrondissement.id,
      sector: sectorInArrondissement.name,
      sectorId: sectorInArrondissement.id,
      neighborhood: neighborhood.name,
      neighborhoodId: neighborhood.id,
    };

    component.onCityChange(cityWithoutSubdivisions.id);

    expect(component.form.arrondissementId).toBe('');
    expect(component.form.sectorId).toBe('');
    expect(component.form.neighborhoodId).toBe('');
    expect(component.showArrondissementField).toBeFalse();
    expect(component.showSectorField).toBeFalse();
    expect(component.showNeighborhoodField).toBeFalse();
  });

  it('transmet au backend une adresse de ville sans IDs de subdivisions obsolètes', () => {
    territoryService.getArrondissementsByCity.and.returnValue(of([]));
    territoryService.getAllSectors.and.returnValue(of([]));
    territoryService.getAllNeighborhoods.and.returnValue(of([]));
    component.onCityChange(cityWithoutSubdivisions.id);
    component.form = {
      ...component.form,
      name: 'Maison',
      type: 'maison',
      latitude: 12,
      longitude: -1,
    };

    component.enregistrer();

    const address = serviceLocationService.create$.calls.mostRecent().args[0].address;
    expect(address.cityId).toBe(cityWithoutSubdivisions.id);
    expect(address.arrondissementId).toBeUndefined();
    expect(address.sectorId).toBeUndefined();
    expect(address.neighborhoodId).toBeUndefined();
  });
});
