import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { CollecteHistory } from './collecte-history';
import { AgencyService } from '../../../../services/agency.service';
import { AuthService } from '../../../../services/auth.service';
import { NotificationService } from '../../../../services/notification.service';

describe('CollecteHistory (page Historique des collectes)', () => {
  let agency: jasmine.SpyObj<AgencyService>;
  let notifications: jasmine.SpyObj<NotificationService>;
  let queryParams: Record<string, string>;

  const reponse = (items: any[] = [], total = items.length, totalPages = 1) => of({
    items, total, totalPages,
    stats: { total, collected: 3, missed: 1, cancelled: 0, scheduled: 0, reported: 0, completionRate: 75 },
  });

  function creer(): CollecteHistory {
    TestBed.configureTestingModule({
      imports: [CollecteHistory],
      providers: [
        provideRouter([]),
        { provide: AgencyService, useValue: agency },
        { provide: NotificationService, useValue: notifications },
        { provide: AuthService, useValue: { getCurrentUser: () => ({ role: 'manager', agencyId: 'agency-1' }) } },
        { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: convertToParamMap(queryParams) } } },
      ],
    });
    spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
    const fixture = TestBed.createComponent(CollecteHistory);
    fixture.detectChanges();
    return fixture.componentInstance;
  }

  beforeEach(() => {
    queryParams = {};
    agency = jasmine.createSpyObj('AgencyService', [
      'getAgencyCollecteHistory$', 'exportAgencyCollecteHistory$', 'setCollecteObservation$', 'getTeamsV2$',
    ]);
    agency.getAgencyCollecteHistory$.and.returnValue(reponse());
    agency.getTeamsV2$.and.returnValue(of([{ _id: 't1', name: 'Equipe A' }]));
    notifications = jasmine.createSpyObj('NotificationService', ['showSuccess', 'showError', 'showWarning']);
  });

  it('charge les 30 derniers jours par défaut, page 1, tri décroissant', () => {
    const c = creer();
    const filtres = agency.getAgencyCollecteHistory$.calls.mostRecent().args[0];
    expect(filtres.page).toBe(1);
    expect(filtres.sort).toBe('desc');
    const jours = Math.round((new Date(filtres.to!).getTime() - new Date(filtres.from!).getTime()) / 86400000);
    expect(jours).toBe(29);
    expect(c.stats()?.completionRate).toBe(75);
    expect(c.teams().length).toBe(1);
  });

  it('reprend les filtres depuis l’URL', () => {
    queryParams = { status: 'missed', search: 'Awa', page: '3', periode: 'all' };
    creer();
    const filtres = agency.getAgencyCollecteHistory$.calls.mostRecent().args[0];
    expect(filtres).toEqual(jasmine.objectContaining({ status: 'missed', search: 'Awa', page: 3 }));
    expect(filtres.from).toBeUndefined();
  });

  it('un clic sur une carte KPI filtre par statut et revient en page 1 ; re-clic retire le filtre', () => {
    const c = creer();
    c.page.set(4);
    c.toggleStatus('collected');
    expect(agency.getAgencyCollecteHistory$.calls.mostRecent().args[0]).toEqual(
      jasmine.objectContaining({ status: 'collected', page: 1 }));
    c.toggleStatus('collected');
    expect(c.status()).toBe('all');
  });

  it('page hors limites après filtrage → recharge la dernière page existante', () => {
    agency.getAgencyCollecteHistory$.and.returnValues(reponse([], 12, 2), reponse([{ _id: 'x' }], 12, 2));
    queryParams = { page: '5' };
    const c = creer();
    expect(c.page()).toBe(2);
    expect(c.items().length).toBe(1);
  });

  it("enregistre une observation et met à jour la ligne sans recharger", () => {
    agency.getAgencyCollecteHistory$.and.returnValue(reponse([{ _id: 'c1', status: 'Missed' }]));
    agency.setCollecteObservation$.and.returnValue(of({}));
    const c = creer();
    c.startObservation(c.items()[0]);
    c.obsReason.set('CLIENT_ABSENT');
    c.obsComment.set('  portail fermé ');
    c.saveObservation();
    expect(agency.setCollecteObservation$).toHaveBeenCalledWith('c1', { failureReason: 'CLIENT_ABSENT', comment: 'portail fermé' });
    expect(c.items()[0].failureReason).toBe('CLIENT_ABSENT');
    expect(c.obsEditing()).toBeFalse();
  });

  it("n'autorise pas l'observation sur une collecte déjà collectée", () => {
    const c = creer();
    expect(c.canEditObservation({ status: 'Collected' })).toBeFalse();
    expect(c.canEditObservation({ status: 'Missed' })).toBeTrue();
  });

  it("affiche l'erreur serveur sans planter", () => {
    agency.getAgencyCollecteHistory$.and.returnValue(throwError(() => ({ error: { message: 'Agence invalide' } })));
    const c = creer();
    expect(c.error()).toBe('Agence invalide');
    expect(c.loading()).toBeFalse();
  });
});
