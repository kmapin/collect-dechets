import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { PlanningService } from './planning.service';
import { describeRecurrence } from '../models/planning.model';

const apiPlanning = (overrides: any = {}) => ({
  _id: 'p1', reference: 'PL-001', type: 'groupe', libelle: 'Tournée', planningStatus: 'planifie',
  frequency: 'hebdomadaire', recurrenceDays: [1, 4], recurrenceEndDate: '2027-01-31T00:00:00.000Z',
  date: '2027-01-04T00:00:00.000Z', startTime: '08:00', typeDechets: ['menagers'],
  equipeIds: [{ _id: 't1', name: 'Équipe A' }, { _id: 't2', name: 'Équipe B' }],
  createdAt: '', updatedAt: '',
  ...overrides,
});

describe('PlanningService — plusieurs équipes (T25) et récurrence (T26)', () => {
  let service: PlanningService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(PlanningService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  const expectGet = (data: any) =>
    http.expectOne(r => r.method === 'GET' && r.url.endsWith('/planning/p1')).flush({ success: true, data });

  it('garde toutes les équipes du planning et ses paramètres de récurrence', () => {
    let mapped: any;
    service.getPlanning('p1').subscribe(p => mapped = p);
    expectGet(apiPlanning());
    http.match(r => r.url.includes('team')).forEach(r => r.flush({ success: true, data: [] }));
    expect(mapped.equipeIds).toEqual(['t1', 't2']);
    expect(mapped.teamId).toBe('t1');
    expect(mapped.teams).toEqual(['Équipe A', 'Équipe B']);
    expect(mapped.recurrenceDays).toEqual([1, 4]);
  });

  it("ajoute une équipe à un planning de groupe sans retirer les autres", () => {
    service.addTeamToPlanning('p1', 't3').subscribe();
    expectGet(apiPlanning());
    const put = http.expectOne(r => r.method === 'PUT' && r.url.endsWith('/planning/p1'));
    expect(put.request.body.equipeIds).toEqual(['t1', 't2', 't3']);
    expect(put.request.body.recurrenceDays).toEqual([1, 4]);
    put.flush({ success: true, data: apiPlanning({ equipeIds: ['t1', 't2', 't3'] }) });
  });

  it("remplace l'équipe d'un planning individuel", () => {
    service.addTeamToPlanning('p1', 't3').subscribe();
    expectGet(apiPlanning({ type: 'individuel', equipeIds: ['t1'] }));
    const put = http.expectOne(r => r.method === 'PUT');
    expect(put.request.body.equipeIds).toEqual(['t3']);
    put.flush({ success: true, data: apiPlanning({ type: 'individuel', equipeIds: ['t3'] }) });
  });

  it('retire une seule équipe', () => {
    service.removeTeamFromPlanning('p1', 't1').subscribe();
    expectGet(apiPlanning());
    const put = http.expectOne(r => r.method === 'PUT');
    expect(put.request.body.equipeIds).toEqual(['t2']);
    put.flush({ success: true, data: apiPlanning({ equipeIds: ['t2'] }) });
  });

  it("n'envoie rien si l'équipe est déjà sur le planning", () => {
    service.addTeamToPlanning('p1', 't2').subscribe();
    expectGet(apiPlanning());
    http.expectNone(r => r.method === 'PUT');
  });

  it('lit la répartition et réaffecte des collectes', () => {
    let shares: any[] = [];
    service.getPlanningRepartition('p1').subscribe(s => shares = s);
    http.expectOne(r => r.url.endsWith('/planning/p1/repartition')).flush({
      success: true, data: { teams: [{ teamId: 't1', name: 'Équipe A', total: 3, byStatus: { Scheduled: 3 } }] },
    });
    expect(shares[0].total).toBe(3);

    service.reassignCollectes('p1', ['c1'], 't2').subscribe();
    const patch = http.expectOne(r => r.method === 'PATCH' && r.url.endsWith('/planning/p1/collectes/reassign'));
    expect(patch.request.body).toEqual({ collecteIds: ['c1'], teamId: 't2' });
    patch.flush({ success: true, data: { updated: 1, teamId: 't2' } });
  });
});

describe('describeRecurrence (T26)', () => {
  const label = (f: string) => ({ unique: 'Collecte unique', hebdomadaire: 'Hebdomadaire', mensuel: 'Mensuel' } as any)[f] ?? f;

  it('décrit les fréquences simples', () => {
    expect(describeRecurrence('unique', {}, label)).toBe('Collecte unique');
    expect(describeRecurrence('mensuel', { recurrenceDays: [1] }, label)).toBe('Mensuel');
  });

  it('décrit les jours, l\'intervalle et la date de fin', () => {
    expect(describeRecurrence('hebdomadaire', { recurrenceDays: [4, 1], recurrenceEndDate: '2027-01-31' }, label))
      .toBe("Hebdomadaire : lun., jeu. — jusqu'au 31/01/2027");
    expect(describeRecurrence('personnalise', { recurrenceInterval: 3 }, label)).toBe('Tous les 3 jour(s)');
  });
});
