import { TestBed, fakeAsync, tick } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';
import { BehaviorSubject, of, throwError } from 'rxjs';
import { EmployeeMissionsPage } from './employee-missions-page';
import { EmployeeAdministrationService } from '../employee-administration.service';
import { AuthService } from '../../../../../../../services/auth.service';
import { NotificationService } from '../../../../../../../services/notification.service';
import { SharedService } from '../../../../../../../services/shared-service';

describe('EmployeeMissionsPage', () => {
  const RESULTAT = {
    missions: [
      {
        planningId: 'p1', reference: 'PL-001', libelle: 'Tournée nord', type: 'standard', date: '2026-12-01',
        startTime: '07:00', endTime: '12:00', status: 'termine' as const,
        teams: [{ _id: 't1', name: 'Alpha', code: null, color: '#ff0000' }], myTeams: ['Alpha'],
        collectes: { total: 4, collected: 3, byMe: 2 },
      },
    ],
    summary: {
      total: 5,
      byStatus: { planifie: 1, en_cours: 1, termine: 2, annule: 1 },
      collectes: { total: 20, collected: 15, byMe: 6 },
      teams: [{ _id: 't1', name: 'Alpha', color: '#ff0000' }],
    },
    pagination: { page: 1, limit: 20, total: 1, pages: 1 },
  };

  let service: jasmine.SpyObj<EmployeeAdministrationService>;
  let router: jasmine.SpyObj<Router>;
  let notifications: jasmine.SpyObj<NotificationService>;
  let params$: BehaviorSubject<any>;

  function creer(query: Record<string, string> = {}): EmployeeMissionsPage {
    service = jasmine.createSpyObj('EmployeeAdministrationService', ['missions', 'getById', 'list', 'exportMissions']);
    service.missions.and.returnValue(of(RESULTAT as any));
    service.getById.and.returnValue(of({ _id: 'e1', firstName: 'Awa', lastName: 'Traoré', role: 'collector', status: 'active', phone: '70000000' } as any));
    service.list.and.returnValue(of({ data: [], total: 0, page: 1, limit: 100, totalPages: 1 }));
    router = jasmine.createSpyObj('Router', ['navigate']);
    notifications = jasmine.createSpyObj('NotificationService', ['showSuccess', 'showError', 'showWarning']);
    params$ = new BehaviorSubject(convertToParamMap({ id: 'e1' }));

    TestBed.configureTestingModule({
      providers: [
        { provide: EmployeeAdministrationService, useValue: service },
        { provide: AuthService, useValue: { getCurrentUser: () => ({ role: 'manager', administrationPermissions: ['employees.view'] }) } },
        { provide: NotificationService, useValue: notifications },
        { provide: SharedService, useValue: { getInitials: () => 'AT', getRandomColor: () => '#000' } },
        { provide: Router, useValue: router },
        { provide: ActivatedRoute, useValue: { paramMap: params$, snapshot: { queryParamMap: convertToParamMap(query) } } },
      ],
    });
    const page = TestBed.runInInjectionContext(() => new EmployeeMissionsPage());
    page.ngOnInit();
    return page;
  }

  afterEach(() => TestBed.resetTestingModule());

  it("charge l'agent et ses missions dès l'ouverture, toutes périodes par défaut", () => {
    const page = creer();
    expect(service.getById).toHaveBeenCalledWith('e1');
    expect(service.missions).toHaveBeenCalledWith('e1', jasmine.objectContaining({ page: 1, limit: 20, sort: 'recent', from: undefined }));
    expect(page.nomComplet()).toBe('Awa Traoré');
    expect(page.total()).toBe(1);
    expect(page.tauxRealisation()).toBe(75);
    expect(page.pourcentageStatut('termine')).toBe(40);
  });

  it("restaure les filtres depuis l'URL", () => {
    creer({ status: 'en_cours', search: 'PL-0', teamId: 't1', sort: 'oldest', page: '2', pageSize: '50' });
    expect(service.missions).toHaveBeenCalledWith('e1', jasmine.objectContaining({
      status: 'en_cours', search: 'PL-0', teamId: 't1', sort: 'oldest', page: 2, limit: 50,
    }));
  });

  it('toggleStatus() filtre puis retire le filtre, en revenant à la page 1', () => {
    const page = creer();
    page.page.set(3);
    service.missions.calls.reset();

    page.toggleStatus('termine');
    expect(service.missions).toHaveBeenCalledWith('e1', jasmine.objectContaining({ status: 'termine', page: 1 }));
    page.toggleStatus('termine');
    expect(page.status()).toBe('');
  });

  it('setPeriode("30") envoie une période de 30 jours se terminant aujourd\'hui', () => {
    const page = creer();
    page.setPeriode('30');
    const args = service.missions.calls.mostRecent().args[1]!;
    expect(args.from).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(args.to).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    const ecartJours = (new Date(args.to!).getTime() - new Date(args.from!).getTime()) / 86400000;
    expect(Math.round(ecartJours)).toBe(29);
  });

  it('une période personnalisée inversée affiche une erreur sans appeler le serveur', () => {
    const page = creer();
    page.setPeriode('custom');
    page.from.set('2026-12-10');
    page.to.set('2026-12-01');
    service.missions.calls.reset();

    page.applyFilters();

    expect(service.missions).not.toHaveBeenCalled();
    expect(page.error()).toContain('date de début');
  });

  it('la recherche attend 350 ms avant de recharger', fakeAsync(() => {
    const page = creer();
    service.missions.calls.reset();
    page.onSearchInput('PL');
    page.onSearchInput('PL-001');
    tick(349);
    expect(service.missions).not.toHaveBeenCalled();
    tick(1);
    expect(service.missions).toHaveBeenCalledTimes(1);
    expect(service.missions).toHaveBeenCalledWith('e1', jasmine.objectContaining({ search: 'PL-001' }));
  }));

  it("voirCollectesMission() ouvre l'historique filtré sur la mission (et l'agent si demandé)", () => {
    const page = creer();
    page.voirCollectesMission(RESULTAT.missions[0] as any, true);
    expect(router.navigate).toHaveBeenCalledWith(['/dashboard/agency/collectes/historique'], {
      queryParams: jasmine.objectContaining({ planningId: 'p1', planningRef: 'PL-001', collectorId: 'e1', collectorName: 'Awa Traoré' }),
    });
  });

  it("changer d'agent recharge la fiche et les missions du nouvel agent", () => {
    creer();
    service.missions.calls.reset();
    params$.next(convertToParamMap({ id: 'e2' }));
    expect(service.getById).toHaveBeenCalledWith('e2');
    expect(service.missions).toHaveBeenCalledWith('e2', jasmine.anything());
  });

  it('affiche un message si la fiche est introuvable (autre agence)', () => {
    const page = creer();
    service.getById.and.returnValue(throwError(() => ({ status: 404 })));
    params$.next(convertToParamMap({ id: 'e9' }));
    expect(page.employee()).toBeNull();
    expect(page.employeeError()).toContain('introuvable');
  });

  it("exportCsv() avertit quand l'export est tronqué", () => {
    const page = creer();
    service.exportMissions.and.returnValue(of(new Blob(['x'])));
    page.result.set({ ...RESULTAT, pagination: { ...RESULTAT.pagination, total: 6000 } } as any);
    spyOn(URL, 'createObjectURL').and.returnValue('blob:x');
    spyOn(URL, 'revokeObjectURL');
    spyOn(HTMLAnchorElement.prototype, 'click');

    page.exportCsv();

    expect(service.exportMissions).toHaveBeenCalledWith('e1', jasmine.objectContaining({ sort: 'recent' }));
    expect(notifications.showWarning).toHaveBeenCalled();
  });
});
