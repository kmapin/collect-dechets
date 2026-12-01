import { of } from "rxjs";
import { AuthService } from "../../services/auth.service";
import { NotificationService } from "../../services/notification.service";
import { SharedService } from "../../services/shared-service";
import { TerritoryHttpService } from "../../services/territory-http.service";
import { Profile } from "./profile";

describe("Profile - découpage territorial", () => {
  let authService: jasmine.SpyObj<AuthService>;
  let territoryService: jasmine.SpyObj<TerritoryHttpService>;
  let sharedService: jasmine.SpyObj<SharedService>;
  let notificationService: jasmine.SpyObj<NotificationService>;
  let profile: Profile;

  const arrondissements = [
    { id: "arr-1", name: "Arrondissement 1", cityId: "city-1" },
    { id: "arr-2", name: "Arrondissement 2", cityId: "city-1" },
  ];
  const secteurs = [
    { id: "sector-1", name: "Secteur 1", arrondissementId: "arr-1" },
    { id: "sector-2", name: "Secteur direct", cityId: "city-2" },
  ];
  const quartiers = [
    { id: "quarter-1", name: "Quartier 1", sectorId: "sector-1" },
    { id: "quarter-2", name: "Quartier direct", arrondissementId: "arr-2" },
    { id: "quarter-3", name: "Quartier ville", cityId: "city-3" },
    { id: "quarter-4", name: "Quartier secteur direct", sectorId: "sector-2" },
  ];

  beforeEach(() => {
    authService = jasmine.createSpyObj<AuthService>("AuthService", [
      "getCurrentUser",
      "getUserProfile",
      "prepareRegistrationData",
    ]);
    authService.getCurrentUser.and.returnValue({ _id: "user-1" } as any);
    authService.getUserProfile.and.returnValue(of({
      data: {
        _id: "user-1",
        firstName: "Awa",
        lastName: "Traoré",
        email: "awa@example.test",
        phone: "70000000",
        address: {
          countryId: "country-1",
          cityId: "city-1",
          city: "Ville 1",
          arrondissementId: "arr-1",
          arrondissement: "Arrondissement 1",
          sectorId: "sector-1",
          sector: "Secteur 1",
          neighborhoodId: "quarter-1",
          neighborhood: "Quartier 1",
        },
      },
    }));

    territoryService = jasmine.createSpyObj<TerritoryHttpService>("TerritoryHttpService", [
      "getCountries",
      "getAllCities",
      "getAllArrondissements",
      "getAllSectors",
      "getAllNeighborhoods",
    ]);
    territoryService.getCountries.and.returnValue(of([{ id: "country-1", name: "Pays 1" }, { id: "country-2", name: "Pays 2" }] as any));
    territoryService.getAllCities.and.returnValue(of([
      { id: "city-1", name: "Ville 1", countryId: "country-1" },
      { id: "city-2", name: "Ville 2", countryId: "country-2" },
      { id: "city-3", name: "Ville 3", countryId: "country-1" },
      { id: "city-4", name: "Ville sans subdivision", countryId: "country-1" },
    ] as any));
    territoryService.getAllArrondissements.and.returnValue(of(arrondissements as any));
    territoryService.getAllSectors.and.returnValue(of(secteurs as any));
    territoryService.getAllNeighborhoods.and.returnValue(of(quartiers as any));

    notificationService = jasmine.createSpyObj<NotificationService>("NotificationService", ["showInfo", "showSuccess", "showError"]);
    sharedService = jasmine.createSpyObj<SharedService>("SharedService", ["updateUser"]);
    profile = new Profile(authService, notificationService, territoryService, sharedService);
    profile.ngOnInit();
  });

  it("restaure pays, ville, arrondissement, secteur et quartier enregistrés", () => {
    expect(profile.selectedCountryId).toBe("country-1");
    expect(profile.citiesForSelectedCountry.map((city) => city.id)).toEqual(["city-1", "city-3", "city-4"]);
    expect(profile.arrondissementss.map((item) => item.name)).toEqual(["Arrondissement 1", "Arrondissement 2"]);
    expect(profile.secteurss.map((item) => item.name)).toEqual(["Secteur 1"]);
    expect(profile.quartierss.map((item) => item.name)).toEqual(["Quartier 1"]);
    expect(profile.userData.address).toEqual(jasmine.objectContaining({
      city: "Ville 1",
      arrondissement: "Arrondissement 1",
      sector: "Secteur 1",
      neighborhood: "Quartier 1",
    }));
  });

  it("filtre les niveaux directs et réinitialise tous les descendants à chaque parent", () => {
    profile.onCountryChange("country-2");
    expect(profile.userData.address.city).toBe("");
    expect(profile.userData.address.arrondissement).toBe("");
    expect(profile.userData.address.sector).toBe("");
    expect(profile.userData.address.neighborhood).toBe("");
    expect(profile.citiesForSelectedCountry.map((city) => city.id)).toEqual(["city-2"]);

    profile.onCityChange("Ville 2");
    expect(profile.arrondissementss).toEqual([]);
    expect(profile.secteurss.map((item) => item.name)).toEqual(["Secteur direct"]);
    profile.onSecteurChange("Secteur direct");
    expect(profile.quartierss.map((item) => item.name)).toEqual(["Quartier secteur direct"]);

    profile.onCountryChange("country-1");
    profile.onCityChange("Ville 1");
    profile.onArrondissementChange("Arrondissement 2");
    expect(profile.secteurss).toEqual([]);
    expect(profile.quartierss.map((item) => item.name)).toEqual(["Quartier direct"]);
    expect(profile.userData.address.sector).toBe("");

    profile.onCityChange("Ville 3");
    expect(profile.arrondissementss).toEqual([]);
    expect(profile.secteurss).toEqual([]);
    expect(profile.quartierss.map((item) => item.name)).toEqual(["Quartier ville"]);

    profile.onCityChange("Ville sans subdivision");
    expect(profile.arrondissementss).toEqual([]);
    expect(profile.secteurss).toEqual([]);
    expect(profile.quartierss).toEqual([]);
  });

  it("transmet les libellés et les identifiants territoriaux au contrat de mise à jour du profil", () => {
    profile.userData.address.street = "Rue du test";
    const registrationPayload = AuthService.prototype.prepareRegistrationData.call(authService, profile.userData);
    authService.prepareRegistrationData.and.returnValue(registrationPayload);
    sharedService.updateUser.and.returnValue(of({ success: true, message: "Profil modifié" }));

    profile.onUpdateUser();

    expect(sharedService.updateUser).toHaveBeenCalledWith(profile.userData._id, jasmine.objectContaining({
      address: jasmine.objectContaining({
        countryId: "country-1",
        cityId: "city-1",
        city: "Ville 1",
        arrondissement: "Arrondissement 1",
        arrondissementId: "arr-1",
        sector: "Secteur 1",
        sectorId: "sector-1",
        neighborhood: "Quartier 1",
        neighborhoodId: "quarter-1",
      }),
    }));
  });
});
