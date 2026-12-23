import { of } from 'rxjs';
import { AdminDashboard } from './admin-dashboard';

/**
 * Drawer « Modifier l'utilisateur » : adresse en découpage dynamique (app-territory-address).
 * Méthodes testées sur le prototype, sans instancier le tableau de bord.
 */
describe('AdminDashboard — adresse du drawer d’édition utilisateur', () => {
  const proto = AdminDashboard.prototype as any;

  function makeCtx(address: any) {
    const ctx: any = {
      selectedUser: { _id: 'u1', firstName: 'Awa', lastName: 'Ouédraogo', phone: '70000000', address },
      adminService: { updateUserProfile: jasmine.createSpy('updateUserProfile').and.returnValue(of({ success: true })) },
      notificationService: { showSuccess: () => {}, showError: () => {} },
      showAdminUsers: () => {},
      usersFilterParams: {},
    };
    for (const m of ['territoryOfUser', 'prepareEditUserTerritory', 'onEditUserTerritoryChange',
      'snapshotEditableUserFields', 'hasUserEditChanges', 'saveUserChanges']) {
      ctx[m] = proto[m].bind(ctx);
    }
    ctx.prepareEditUserTerritory();
    ctx.originalEditUserSnapshot = ctx.snapshotEditableUserFields(ctx.selectedUser);
    return ctx;
  }

  const ADDRESS = {
    street: 'Rue 12', city: 'Ouagadougou', cityId: 'c1',
    arrondissement: 'Arr. 1', arrondissementId: 'a1',
    sector: 'Secteur 4', sectorId: 's4',
    neighborhood: 'Wemtenga', neighborhoodId: 'n1',
  };

  it('initialise le composant avec l’adresse enregistrée (libellés + ids)', () => {
    const ctx = makeCtx(ADDRESS);
    expect(ctx.editUserTerritoryInitial).toEqual(jasmine.objectContaining({
      city: 'Ouagadougou', cityId: 'c1', sectorId: 's4', neighborhood: 'Wemtenga',
    }));
    expect(ctx.hasUserEditChanges()).toBeFalse();
  });

  it('détecte un changement de quartier et vide les niveaux absents à l’enregistrement', () => {
    const ctx = makeCtx(ADDRESS);
    // Nouvelle ville sans arrondissement ni secteur : quartier directement sous la ville.
    ctx.onEditUserTerritoryChange({
      countryId: 'bf', city: 'Koudougou', cityId: 'c9',
      arrondissement: '', sector: '', neighborhood: 'Palogo', neighborhoodId: 'n9',
    });
    expect(ctx.hasUserEditChanges()).toBeTrue();

    ctx.saveUserChanges();
    const [, updates] = ctx.adminService.updateUserProfile.calls.mostRecent().args;
    expect(updates.address).toEqual(jasmine.objectContaining({
      street: 'Rue 12', city: 'Koudougou', cityId: 'c9',
      arrondissement: '', arrondissementId: null, sector: '', sectorId: null,
      neighborhood: 'Palogo', neighborhoodId: 'n9',
    }));
  });

  it('conserve l’adresse telle quelle si le découpage n’a pas été touché', () => {
    const ctx = makeCtx(ADDRESS);
    ctx.saveUserChanges();
    const [, updates] = ctx.adminService.updateUserProfile.calls.mostRecent().args;
    expect(updates.address).toEqual(jasmine.objectContaining({ sector: 'Secteur 4', sectorId: 's4' }));
  });
});
