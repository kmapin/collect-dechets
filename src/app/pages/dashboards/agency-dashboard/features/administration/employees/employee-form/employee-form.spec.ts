import { FormBuilder } from '@angular/forms';
import { of, throwError } from 'rxjs';
import { EmployeeForm } from './employee-form';
import { EmployeeAdministrationService } from '../employee-administration.service';
import { NotificationService } from '../../../../../../../services/notification.service';
import { TerritoryHttpService } from '../../../../../../../services/territory-http.service';
import { Employee } from '../employee.model';

describe('EmployeeForm', () => {
  let employeeServiceSpy: jasmine.SpyObj<EmployeeAdministrationService>;
  let notificationSpy: jasmine.SpyObj<NotificationService>;
  let territoryServiceSpy: jasmine.SpyObj<TerritoryHttpService>;

  const PAYS = [{ id: 'country-1', name: 'Pays 1' }, { id: 'country-2', name: 'Pays 2' }];
  const VILLES = [
    { id: 'city-1', name: 'Ouagadougou', countryId: 'country-1' },
    { id: 'city-2', name: 'Ville avec secteurs', countryId: 'country-2' },
    { id: 'city-3', name: 'Ville sans subdivision', countryId: 'country-1' },
  ];
  const ARRONDISSEMENTS = [
    { id: 'arr-1', name: 'Arrondissement 1', cityId: 'city-1' },
    { id: 'arr-2', name: 'Arrondissement 2', cityId: 'city-1' },
  ];
  const SECTEURS = [
    { id: 'sec-1', name: 'Secteur 1', arrondissementId: 'arr-1' },
    { id: 'sec-2', name: 'Secteur 2', arrondissementId: 'arr-1' },
    { id: 'sec-3', name: 'Secteur direct', cityId: 'city-2' },
  ];
  const QUARTIERS = [
    { id: 'qua-1', name: 'Quartier A', sectorId: 'sec-1' },
    { id: 'qua-2', name: 'Quartier B', sectorId: 'sec-1' },
    { id: 'qua-3', name: 'Quartier direct', sectorId: 'sec-3' },
  ];

  function creerComposant(employee: Employee | null): EmployeeForm {
    employeeServiceSpy = jasmine.createSpyObj<EmployeeAdministrationService>('EmployeeAdministrationService', ['create', 'update']);
    notificationSpy = jasmine.createSpyObj<NotificationService>('NotificationService', ['showSuccess', 'showError']);
    territoryServiceSpy = jasmine.createSpyObj<TerritoryHttpService>('TerritoryHttpService', [
      'getCountries', 'getAllCities', 'getAllArrondissements', 'getAllSectors', 'getAllNeighborhoods',
    ]);
    territoryServiceSpy.getCountries.and.returnValue(of(PAYS as any));
    territoryServiceSpy.getAllCities.and.returnValue(of(VILLES as any));
    territoryServiceSpy.getAllArrondissements.and.returnValue(of(ARRONDISSEMENTS as any));
    territoryServiceSpy.getAllSectors.and.returnValue(of(SECTEURS as any));
    territoryServiceSpy.getAllNeighborhoods.and.returnValue(of(QUARTIERS as any));

    const composant = new EmployeeForm(new FormBuilder(), employeeServiceSpy, notificationSpy, territoryServiceSpy);
    composant.employee = employee;
    composant.ngOnChanges({ employee: {} as any });
    composant.ngOnInit();
    return composant;
  }

  it('création : charge les villes au démarrage, aucune sélection géographique présélectionnée', () => {
    const composant = creerComposant(null);

    expect(territoryServiceSpy.getAllCities).toHaveBeenCalled();
    expect(territoryServiceSpy.getCountries).toHaveBeenCalled();
    expect(composant.villesOptions).toEqual([]);
    expect(composant.selectedVilleId).toBeNull();
    expect(composant.arrondissementsOptions).toEqual([]);
  });

  it('le pays filtre les villes et la sélection charge les arrondissements de cette ville', () => {
    const composant = creerComposant(null);

    composant.changerPays('country-1');
    expect(composant.villesOptions).toEqual([
      { value: 'city-1', label: 'Ouagadougou' },
      { value: 'city-3', label: 'Ville sans subdivision' },
    ]);
    composant.changerVille('city-1');

    expect(composant.form.get('address')?.get('city')?.value).toBe('Ouagadougou');
    expect(composant.arrondissementsOptions).toEqual([
      { value: 'arr-1', label: 'Arrondissement 1' },
      { value: 'arr-2', label: 'Arrondissement 2' },
    ]);
  });

  it('changerVille() réinitialise les niveaux enfants (id + nom + options)', () => {
    const composant = creerComposant(null);
    composant.changerPays('country-1');
    composant.changerVille('city-1');
    composant.changerArrondissement('arr-1');
    composant.changerSecteur('sec-1');

    composant.changerVille('city-1');

    expect(composant.selectedArrondissementId).toBeNull();
    expect(composant.selectedSecteurId).toBeNull();
    expect(composant.selectedQuartierId).toBeNull();
    expect(composant.form.get('address')?.get('arrondissement')?.value).toBe('');
    expect(composant.form.get('address')?.get('sector')?.value).toBe('');
    expect(composant.form.get('address')?.get('neighborhood')?.value).toBe('');
  });

  it('changerPays() efface ville et subdivisions et filtre la nouvelle liste de villes', () => {
    const composant = creerComposant(null);
    composant.changerPays('country-1');
    composant.changerVille('city-1');
    composant.changerArrondissement('arr-1');
    composant.changerSecteur('sec-1');
    composant.changerQuartier('qua-1');

    composant.changerPays('country-2');

    expect(composant.villesOptions).toEqual([{ value: 'city-2', label: 'Ville avec secteurs' }]);
    expect(composant.selectedVilleId).toBeNull();
    expect(composant.selectedArrondissementId).toBeNull();
    expect(composant.selectedSecteurId).toBeNull();
    expect(composant.selectedQuartierId).toBeNull();
    expect(composant.form.get('address')?.value).toEqual(jasmine.objectContaining({
      city: '',
      arrondissement: '',
      sector: '',
      neighborhood: '',
    }));
  });

  it('cascade complète Ville -> Arrondissement -> Secteur -> Quartier renseigne les 4 noms', () => {
    const composant = creerComposant(null);

    composant.changerPays('country-1');
    composant.changerVille('city-1');
    composant.changerArrondissement('arr-1');
    composant.changerSecteur('sec-1');
    composant.changerQuartier('qua-1');

    const adresse = composant.form.get('address')?.value;
    expect(adresse.city).toBe('Ouagadougou');
    expect(adresse.arrondissement).toBe('Arrondissement 1');
    expect(adresse.sector).toBe('Secteur 1');
    expect(adresse.neighborhood).toBe('Quartier A');
  });

  it('ville avec secteurs directs : masque arrondissement et filtre le quartier par secteur', () => {
    const composant = creerComposant(null);
    composant.changerPays('country-2');
    composant.changerVille('city-2');

    expect(composant.arrondissementsOptions).toEqual([]);
    expect(composant.secteursOptions).toEqual([{ value: 'sec-3', label: 'Secteur direct' }]);
    composant.changerSecteur('sec-3');
    expect(composant.quartiersOptions).toEqual([{ value: 'qua-3', label: 'Quartier direct' }]);
  });

  it('ville sans subdivision : aucun champ territorial supplémentaire n’est requis', () => {
    const composant = creerComposant(null);
    composant.changerPays('country-1');
    composant.changerVille('city-3');

    expect(composant.arrondissementsOptions).toEqual([]);
    expect(composant.secteursOptions).toEqual([]);
    expect(composant.quartiersOptions).toEqual([]);
    expect(composant.form.get('address')?.get('arrondissement')?.valid).toBeTrue();
    expect(composant.form.get('address')?.get('sector')?.valid).toBeTrue();
    expect(composant.form.get('address')?.get('neighborhood')?.valid).toBeTrue();
  });

  it("édition : restaure les références territoriales existantes pour présélectionner les selects", () => {
    const employe = {
      _id: 'e1',
      firstName: 'Awa',
      lastName: 'Traoré',
      phone: '70000000',
      role: 'collector',
      status: 'active',
      agencyId: 'ag1',
      address: {
        countryId: 'country-1',
        cityId: 'city-1',
        city: 'Ouagadougou',
        arrondissementId: 'arr-1',
        arrondissement: 'Arrondissement 1',
        sectorId: 'sec-1',
        sector: 'Secteur 1',
        neighborhoodId: 'qua-1',
        neighborhood: 'Quartier A',
      },
    } as any as Employee;

    const composant = creerComposant(employe);

    expect(composant.selectedPaysId).toBe('country-1');
    expect(composant.selectedVilleId).toBe('city-1');
    expect(composant.selectedArrondissementId).toBe('arr-1');
    expect(composant.selectedSecteurId).toBe('sec-1');
    expect(composant.selectedQuartierId).toBe('qua-1');
    expect(composant.arrondissementsOptions.length).toBe(2);
    expect(composant.secteursOptions.length).toBe(2);
    expect(composant.quartiersOptions.length).toBe(2);
  });

  it("édition : nom d'adresse inconnu des territoires chargés -> aucune présélection, pas d'erreur", () => {
    const employe = {
      _id: 'e2',
      firstName: 'B',
      lastName: 'C',
      phone: '70000001',
      role: 'collector',
      status: 'active',
      agencyId: 'ag1',
      address: { city: 'Ville Inconnue', arrondissement: 'X', sector: 'Y', neighborhood: 'Z' },
    } as any as Employee;

    const composant = creerComposant(employe);

    expect(composant.selectedVilleId).toBeNull();
    expect(composant.selectedArrondissementId).toBeNull();
    expect(composant.selectedSecteurId).toBeNull();
    expect(composant.selectedQuartierId).toBeNull();
  });

  it('soumettre() (création) envoie les libellés et les références territoriales résolues', () => {
    const composant = creerComposant(null);
    employeeServiceSpy.create.and.returnValue(of({ _id: 'e1', firstName: 'A', lastName: 'B' } as any));

    composant.form.patchValue({ firstName: 'Awa', lastName: 'Traoré', phone: '70000000', role: 'collector', password: 'secret1', confirmPassword: 'secret1' });
    composant.changerPays('country-1');
    composant.changerVille('city-1');
    composant.changerArrondissement('arr-1');
    composant.changerSecteur('sec-1');
    composant.changerQuartier('qua-1');

    composant.soumettre();

    expect(employeeServiceSpy.create).toHaveBeenCalledWith(
      jasmine.objectContaining({
        address: jasmine.objectContaining({
          countryId: 'country-1',
          cityId: 'city-1',
          city: 'Ouagadougou',
          arrondissementId: 'arr-1',
          arrondissement: 'Arrondissement 1',
          sectorId: 'sec-1',
          sector: 'Secteur 1',
          neighborhoodId: 'qua-1',
          neighborhood: 'Quartier A',
        }),
      }),
    );
  });

  it('soumettre() (modification) conserve les libellés et met à jour les références territoriales', () => {
    const employe = {
      _id: 'e1',
      firstName: 'Awa',
      lastName: 'Traoré',
      phone: '70000000',
      role: 'collector',
      status: 'active',
      agencyId: 'ag1',
      address: {
        countryId: 'country-1',
        cityId: 'city-1',
        city: 'Ouagadougou',
        arrondissementId: 'arr-1',
        arrondissement: 'Arrondissement 1',
        sectorId: 'sec-1',
        sector: 'Secteur 1',
        neighborhoodId: 'qua-1',
        neighborhood: 'Quartier A',
      },
    } as any as Employee;
    const composant = creerComposant(employe);
    employeeServiceSpy.update.and.returnValue(of(employe));

    composant.form.get('firstName')?.setValue('Aïcha');
    composant.soumettre();

    expect(employeeServiceSpy.update).toHaveBeenCalledWith('e1', jasmine.objectContaining({
      address: jasmine.objectContaining({
        countryId: 'country-1',
        cityId: 'city-1',
        city: 'Ouagadougou',
        arrondissementId: 'arr-1',
        arrondissement: 'Arrondissement 1',
        sectorId: 'sec-1',
        sector: 'Secteur 1',
        neighborhoodId: 'qua-1',
        neighborhood: 'Quartier A',
      }),
    }));
  });

  it('une panne du service territoire laisse le formulaire utilisable (aucune option, pas de crash)', () => {
    employeeServiceSpy = jasmine.createSpyObj<EmployeeAdministrationService>('EmployeeAdministrationService', ['create', 'update']);
    notificationSpy = jasmine.createSpyObj<NotificationService>('NotificationService', ['showSuccess', 'showError']);
    territoryServiceSpy = jasmine.createSpyObj<TerritoryHttpService>('TerritoryHttpService', [
      'getCountries', 'getAllCities', 'getAllArrondissements', 'getAllSectors', 'getAllNeighborhoods',
    ]);
    territoryServiceSpy.getCountries.and.returnValue(of(PAYS as any));
    territoryServiceSpy.getAllCities.and.returnValue(throwError(() => new Error('boom')));
    territoryServiceSpy.getAllArrondissements.and.returnValue(of([]));
    territoryServiceSpy.getAllSectors.and.returnValue(of([]));
    territoryServiceSpy.getAllNeighborhoods.and.returnValue(of([]));

    const composant = new EmployeeForm(new FormBuilder(), employeeServiceSpy, notificationSpy, territoryServiceSpy);
    expect(() => composant.ngOnInit()).not.toThrow();
    expect(composant.villesOptions).toEqual([]);
  });
});
