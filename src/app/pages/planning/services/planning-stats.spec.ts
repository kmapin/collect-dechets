import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { PlanningService } from './planning.service';

describe('PlanningService — indicateurs des plannings actifs (T75)', () => {
  let service: PlanningService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(PlanningService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  const flushStats = (data: any) => {
    service.loadStats();
    http.expectOne((r) => r.url.endsWith('/planning/stats')).flush({ success: true, data });
  };

  it('expose la répartition serveur et les zones sans planning actif', () => {
    flushStats({
      totalPlannings: 9, todayPlannings: 1, inProgress: 1, completedToday: 0, executionRate: 0,
      activePlannings: 3,
      activeByType: { individuel: 1, groupe: 0, zone: 2, secteur: 0 },
      activeByWasteType: { menagers: 3, recyclables: 1, verts: 0, encombrants: 0, speciaux: 0 },
      zonesCount: 4,
      uncoveredZones: [{ quartierId: 'q1', quartierNom: 'Tanghin' }],
    });
    const ind = service.activeIndicators();
    expect(ind).not.toBeNull();
    expect(ind!.active).toBe(3);
    expect(ind!.byType['zone']).toBe(2);
    expect(ind!.byWasteType.find((w) => w.code === 'menagers')?.count).toBe(3);
    expect(ind!.maxWaste).toBe(3);
    expect(ind!.uncoveredZones?.map((z) => z.quartierNom)).toEqual(['Tanghin']);
  });

  it("reste null si le serveur ne fournit pas encore ces indicateurs", () => {
    expect(service.activeIndicators()).toBeNull();
    flushStats({ totalPlannings: 1, todayPlannings: 0, inProgress: 0, completedToday: 0, executionRate: 0 });
    expect(service.activeIndicators()).toBeNull();
  });
});
