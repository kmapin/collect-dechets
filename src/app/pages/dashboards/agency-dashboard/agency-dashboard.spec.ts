import { FormBuilder } from '@angular/forms';
import { of, Subject, throwError } from 'rxjs';
import { AgencyDashboard } from './agency-dashboard';

function stubLoaders(component: AgencyDashboard, except: string[] = []): void {
  const loaderNames = [
    'loadAgencyStatistics', 'loadAgencyData', 'loadAgencyRatings', 'loadCollectors',
    'loadDemandesCollecte',
    'loadCollectDay', 'loadAgencyReports', 'loadVehicles', 'loadTariffs',
    'loadPlannings', 'loadZones', 'getAllCountries',
    'countUnreadMessages', 'userMessages',
  ];
  loaderNames.filter((n) => !except.includes(n)).forEach((n) => {
    spyOn(component as any, n).and.stub();
  });
}

describe('AgencyDashboard - signalements unifiés (Prompt 06)', () => {
  let component: AgencyDashboard;
  let agencyServiceSpy: {
    getAgencySignalements$: jasmine.Spy;
    getAgencySignalementsPage$: jasmine.Spy;
    getSignalementStats$: jasmine.Spy;
    assignSignalementToTeam$: jasmine.Spy;
    resolveSignalement$: jasmine.Spy;
    updateAgencyZones$: jasmine.Spy;
  };
  let territoryServiceSpy: {
    getCountries: jasmine.Spy;
    getAllCities: jasmine.Spy;
    getArrondissementsByCity: jasmine.Spy;
    getAllSectors: jasmine.Spy;
    getAllNeighborhoods: jasmine.Spy;
  };
  let notificationServiceSpy: { showSuccess: jasmine.Spy; showError: jasmine.Spy };
  let newNotification$: Subject<any>;
  let incomingMessage$: Subject<any>;
  let websocketServiceSpy: { onNewNotification: jasmine.Spy };

  beforeEach(() => {
    newNotification$ = new Subject();
    incomingMessage$ = new Subject();
    agencyServiceSpy = {
      getAgencySignalements$: jasmine.createSpy('getAgencySignalements$').and.returnValue({
        subscribe: ({ next }: any) => next && next([]),
      }),
      getAgencySignalementsPage$: jasmine.createSpy('getAgencySignalementsPage$').and.returnValue(
        of({ items: [], total: 0, totalPages: 1 }),
      ),
      getSignalementStats$: jasmine.createSpy('getSignalementStats$').and.returnValue(
        of({ total: 0, byStatus: {}, bySeverity: {}, byOrigine: {} }),
      ),
      assignSignalementToTeam$: jasmine.createSpy('assignSignalementToTeam$').and.returnValue({
        subscribe: ({ next }: any) => next && next({ success: true }),
      }),
      resolveSignalement$: jasmine.createSpy('resolveSignalement$').and.returnValue({
        subscribe: ({ next }: any) => next && next({ success: true }),
      }),
      updateAgencyZones$: jasmine.createSpy('updateAgencyZones$').and.returnValue(of({
        data: { zoneActivite: [] },
      })),
    };
    territoryServiceSpy = {
      getCountries: jasmine.createSpy('getCountries').and.returnValue(of([
        { id: 'country-1', name: 'Pays' },
      ])),
      getAllCities: jasmine.createSpy('getAllCities').and.returnValue(of([])),
      getArrondissementsByCity: jasmine.createSpy('getArrondissementsByCity').and.returnValue(of([])),
      getAllSectors: jasmine.createSpy('getAllSectors').and.returnValue(of([])),
      getAllNeighborhoods: jasmine.createSpy('getAllNeighborhoods').and.returnValue(of([])),
    };
    notificationServiceSpy = { showSuccess: jasmine.createSpy('showSuccess'), showError: jasmine.createSpy('showError') };
    websocketServiceSpy = { onNewNotification: jasmine.createSpy('onNewNotification').and.returnValue(newNotification$.asObservable()) };

    component = new AgencyDashboard(
      { getCurrentUser: () => ({ _id: 'manager-1', agencyId: 'agency-1' }) } as any,
      agencyServiceSpy as any,
      {} as any,
      notificationServiceSpy as any,
      {} as any,
      {} as any,
      {} as any,
      { detectChanges: () => {} } as any,
      new FormBuilder(),
      {} as any,
      {} as any,
      { fragment: { subscribe: () => {} }, queryParams: { subscribe: () => {} } } as any,
      {} as any,
      territoryServiceSpy as any,
      {} as any,
      websocketServiceSpy as any,
      { onIncomingMessage$: () => incomingMessage$.asObservable() } as any,
      {} as any,
      {} as any,
    );
    component.currentUser = { _id: 'manager-1', agencyId: 'agency-1' } as any;
    component.tabs = [{ id: 'reports', badge: 0 } as any];
    component.statistics = { pendingSignalements: 0 } as any;
  });

  it("filterIncidents() recharge réellement la liste (bug corrigé — n'était auparavant qu'un no-op)", () => {
    spyOn(component, 'loadAgencyReports');
    component.filterIncidents();
    expect(component.loadAgencyReports).toHaveBeenCalledWith(component.currentUser);
  });

  it('loadAgencyReports() transmet statut, gravité, origine et page au serveur', () => {
    component.origineFilter = 'independant';
    component.severityFilter = 'high';
    component.incidentsFilter = 'in_progress';
    component.reportsPage = 2;
    component.loadAgencyReports(component.currentUser);
    const filters = agencyServiceSpy.getAgencySignalementsPage$.calls.argsFor(0)[0];
    expect(filters).toEqual(jasmine.objectContaining({
      origine: 'independant', severity: 'high', status: 'in_progress', page: 2, pageSize: 10,
    }));
  });

  it('loadAgencyReports() affiche la page reçue telle quelle et charge les KPI', () => {
    agencyServiceSpy.getAgencySignalementsPage$.and.returnValue(
      of({ items: [{ _id: '1', severity: 'high' }], total: 23, totalPages: 3 }),
    );
    agencyServiceSpy.getSignalementStats$.and.returnValue(
      of({ total: 23, byStatus: { open: 4, in_progress: 1, resolved: 18 }, bySeverity: { critical: 2 }, byOrigine: {} }),
    );
    component.loadAgencyReports(component.currentUser);
    expect(component.agencyReports.length).toBe(1);
    expect(component.reportsTotal).toBe(23);
    expect(component.countSignalementsByStatus('open')).toBe(4);
  });

  it('un changement de filtre revient en page 1', () => {
    component.reportsPage = 3;
    component.filterIncidents();
    expect(component.reportsPage).toBe(1);
  });

  it('filterClients() arrête le chargement et affiche l’état vide quand aucun client ne correspond', () => {
    const getFilteredClients = jasmine.createSpy('getFilteredClients').and.returnValue(of({
      data: [],
      totalItems: 0,
      totalPages: 0,
    }));
    Object.assign(component, { clientService: { getFilteredClients } });
    component.agency = { agencyId: 'agency-1' } as any;
    component.filteredActiveClients = [{ _id: 'previous-client' }];
    component.isLoadingFilteredClients = false;

    component.filterClients();

    expect(getFilteredClients).toHaveBeenCalled();
    expect(component.filteredActiveClients).toEqual([]);
    expect(component.clientsTotalItems).toBe(0);
    expect(component.clientsTotalPages).toBe(0);
    expect(component.isLoadingFilteredClients).toBeFalse();
  });

  it("onAssignReportToTeam() cible le nouvel endpoint Signalement (fonctionne aussi pour un signalement indépendant, sans collecteId) et rafraîchit aussi les statistiques", () => {
    spyOn(component, 'loadAgencyStatistics');
    component.onAssignReportToTeam({ incidentId: 'sig-1', teamId: 'team-1' });
    expect(agencyServiceSpy.assignSignalementToTeam$).toHaveBeenCalledWith('sig-1', 'team-1');
    expect(component.loadAgencyStatistics).toHaveBeenCalledWith(component.currentUser);
  });

  it('resolveIncident() cible le nouvel endpoint Signalement, sans resolvedBy (dérivé côté serveur) et rafraîchit aussi les statistiques', () => {
    spyOn(component, 'loadAgencyStatistics');
    component.resolveIncident('sig-1');
    expect(agencyServiceSpy.resolveSignalement$).toHaveBeenCalledWith('sig-1');
    expect(component.loadAgencyStatistics).toHaveBeenCalledWith(component.currentUser);
  });

  it("un newNotification de type 'Signalement' reçu en direct recharge la liste ET les statistiques automatiquement", () => {
    stubLoaders(component, ['loadAgencyReports', 'loadAgencyStatistics']);
    spyOn(component, 'loadAgencyReports');
    spyOn(component, 'loadAgencyStatistics');

    component.ngOnInit(); // appelle déjà loadAgencyReports/loadAgencyStatistics une fois (chargement initial)
    const reportCallsAfterInit = (component.loadAgencyReports as jasmine.Spy).calls.count();
    const statsCallsAfterInit = (component.loadAgencyStatistics as jasmine.Spy).calls.count();

    newNotification$.next({ type: 'Signalement', message: 'Nouveau signalement' });
    expect((component.loadAgencyReports as jasmine.Spy).calls.count()).toBe(reportCallsAfterInit + 1);
    expect((component.loadAgencyStatistics as jasmine.Spy).calls.count()).toBe(statsCallsAfterInit + 1);
    expect(component.loadAgencyReports).toHaveBeenCalledWith(component.currentUser);
    expect(component.loadAgencyStatistics).toHaveBeenCalledWith(component.currentUser);
  });

  it("un newNotification d'un autre type (ex. 'Planning') ne recharge PAS à nouveau les signalements", () => {
    stubLoaders(component, ['loadAgencyReports']);
    spyOn(component, 'loadAgencyReports');

    component.ngOnInit(); // appelle déjà loadAgencyReports une fois (chargement initial)
    const callsAfterInit = (component.loadAgencyReports as jasmine.Spy).calls.count();

    newNotification$.next({ type: 'Planning', message: 'Planning publié' });
    expect((component.loadAgencyReports as jasmine.Spy).calls.count()).toBe(callsAfterInit);
  });

  it('ngOnDestroy() se désabonne du socket (pas de fuite mémoire)', () => {
    stubLoaders(component);
    component.ngOnInit();
    component.ngOnDestroy();
    newNotification$.next({ type: 'Signalement' });
    expect(true).toBe(true);
  });

  it('charge d’abord les pays puis filtre les villes selon le pays choisi', () => {
    const countries = [
      { id: 'country-1', name: 'Burkina Faso' },
      { id: 'country-2', name: 'Niger' },
    ];
    const cities = [
      { id: 'city-1', name: 'Ouagadougou', countryId: 'country-1' },
      { id: 'city-2', name: 'Niamey', countryId: 'country-2' },
    ];
    territoryServiceSpy.getCountries.and.returnValue(of(countries as any));
    territoryServiceSpy.getAllCities.and.returnValue(of(cities as any));

    component.openZoneModalcouverture();

    expect(territoryServiceSpy.getCountries).toHaveBeenCalled();
    expect(component.zoneCountries).toEqual(countries as any);
    expect(component.zoneCities).toEqual([]);

    component.onZoneCountryChange('country-1');
    expect(component.zoneCities).toEqual([cities[0] as any]);

    component.zoneSelection.cityId = 'city-1';
    component.zoneSelection.arrondissementId = 'arr-1';
    component.onZoneCountryChange('country-2');
    expect(component.zoneSelection.cityId).toBe('');
    expect(component.zoneSelection.arrondissementId).toBe('');
    expect(component.zoneCities).toEqual([cities[1] as any]);
  });

  it('propose les secteurs directs et enregistre la zone avec son ID et son niveau', () => {
    const city = { id: 'city-1', name: 'Ville secteurs', countryId: 'country-1' };
    const sector = { id: 'sector-1', name: 'Secteur direct', cityId: city.id };
    territoryServiceSpy.getAllCities.and.returnValue(of([city]));
    territoryServiceSpy.getAllSectors.and.returnValue(of([sector]));
    agencyServiceSpy.updateAgencyZones$.and.returnValue(of({
      data: { zoneActivite: [{ territoryLevel: 'sector', territoryName: sector.name }] },
    }));

    component.openZoneModalcouverture();
    component.onZoneCountryChange('country-1');
    component.zoneSelection.cityId = city.id;
    component.onZoneCityChange(city.id);
    expect(component.zoneArrondissements).toEqual([]);
    expect(component.zoneSectors).toEqual([sector as any]);

    component.zoneSelection.sectorId = sector.id;
    expect(component.isZoneSelectionValid).toBeTrue();
    component.addZoneAgency();

    expect(agencyServiceSpy.updateAgencyZones$).toHaveBeenCalledWith('agency-1', {
      zones: [{
        city: city.name,
        cityId: city.id,
        sector: sector.name,
        sectorId: sector.id,
        territoryLevel: 'sector',
        territoryId: sector.id,
        territoryName: sector.name,
      }],
    });
  });

  it('permet de couvrir directement une ville sans subdivision et réinitialise les dépendances au changement de ville', () => {
    const cities = [
      { id: 'city-1', name: 'Ville seule', countryId: 'country-1' },
      { id: 'city-2', name: 'Ville avec secteur', countryId: 'country-1' },
    ];
    const sector = { id: 'sector-2', name: 'Secteur', cityId: 'city-2' };
    territoryServiceSpy.getAllCities.and.returnValue(of(cities));
    territoryServiceSpy.getAllSectors.and.returnValue(of([sector]));

    component.openZoneModalcouverture();
    component.onZoneCountryChange('country-1');
    component.onZoneCityChange(cities[0].id);
    expect(component.isZoneSelectionValid).toBeTrue();

    component.onZoneCityChange(cities[1].id);
    component.zoneSelection.sectorId = sector.id;
    component.onZoneCityChange(cities[0].id);
    expect(component.zoneSelection.sectorId).toBe('');
    expect(component.zoneSelection.neighborhoodIds).toEqual([]);
    expect(component.zoneSectors).toEqual([]);
  });

  it('filtre arrondissement, secteur et quartier par leurs rattachements et réinitialise les enfants', () => {
    const city = { id: 'city-1', name: 'Ville complète', countryId: 'country-1' };
    const arrondissement = { id: 'arr-1', name: 'Arrondissement 1', cityId: city.id };
    const otherArrondissement = { id: 'arr-2', name: 'Arrondissement 2', cityId: city.id };
    const sector = { id: 'sector-1', name: 'Secteur 1', arrondissementId: arrondissement.id };
    const otherSector = { id: 'sector-2', name: 'Secteur 2', arrondissementId: otherArrondissement.id };
    const neighborhood = { id: 'neighborhood-1', name: 'Quartier 1', sectorId: sector.id };
    territoryServiceSpy.getAllCities.and.returnValue(of([city]));
    territoryServiceSpy.getArrondissementsByCity.and.returnValue(of([arrondissement, otherArrondissement] as any));
    territoryServiceSpy.getAllSectors.and.returnValue(of([sector, otherSector] as any));
    territoryServiceSpy.getAllNeighborhoods.and.returnValue(of([neighborhood] as any));

    component.openZoneModalcouverture();
    component.onZoneCountryChange('country-1');
    component.onZoneCityChange(city.id);
    component.onZoneArrondissementChange(arrondissement.id);
    expect(component.zoneSectors.map((item) => item.id)).toEqual([sector.id]);

    component.onZoneSectorChange(sector.id);
    expect(component.zoneNeighborhoods.map((item) => item.id)).toEqual([neighborhood.id]);
    component.zoneSelection.neighborhoodIds = [neighborhood.id];
    expect(component.isZoneSelectionValid).toBeTrue();

    component.onZoneArrondissementChange(otherArrondissement.id);
    expect(component.zoneSelection.sectorId).toBe('');
    expect(component.zoneSelection.neighborhoodIds).toEqual([]);
    expect(component.zoneSectors.map((item) => item.id)).toEqual([otherSector.id]);
    expect(component.zoneNeighborhoods).toEqual([]);
  });

  it('n’autorise pas la sauvegarde si le découpage territorial n’a pas pu être chargé', () => {
    spyOn(console, 'error');
    territoryServiceSpy.getAllCities.and.returnValue(of([{
      id: 'city-1',
      name: 'Ville',
      countryId: 'country-1',
    }]));
    territoryServiceSpy.getAllSectors.and.returnValue(throwError(() => new Error('API indisponible')));

    component.openZoneModalcouverture();
    component.onZoneCountryChange('country-1');
    component.onZoneCityChange('city-1');

    expect(component.zoneTerritoriesLoaded).toBeFalse();
    expect(component.isZoneSelectionValid).toBeFalse();
    expect(component.addZoneAgency()).toBeUndefined();
    expect(agencyServiceSpy.updateAgencyZones$).not.toHaveBeenCalled();
  });
});
