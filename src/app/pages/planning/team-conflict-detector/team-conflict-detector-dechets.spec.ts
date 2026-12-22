import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { PlanningService } from '../services/planning.service';
import { VehicleService } from '../../../services/vehicle.service';

describe('T30 — véhicules adaptés aux déchets', () => {
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('le contrôle des conflits transmet les déchets du planning', () => {
    TestBed.inject(PlanningService)
      .checkConflicts('2027-01-04', ['t1'], undefined, { typeDechets: ['verts'] })
      .subscribe();
    const req = http.expectOne(r => r.url.endsWith('/planning/check-conflicts'));
    expect(req.request.body.typeDechets).toEqual(['verts']);
    req.flush({ success: true, data: { conflicts: [], suggestions: [], hasBlockingConflict: false } });
  });

  it('T29 — le contrôle des conflits transmet le créneau horaire', () => {
    TestBed.inject(PlanningService)
      .checkConflicts('2027-01-04', ['t1'], undefined, { startTime: '14:00', endTime: '17:00' })
      .subscribe();
    const req = http.expectOne(r => r.url.endsWith('/planning/check-conflicts'));
    expect(req.request.body.startTime).toBe('14:00');
    expect(req.request.body.endTime).toBe('17:00');
    req.flush({ success: true, data: { conflicts: [], suggestions: [], hasBlockingConflict: false } });
  });

  it('le véhicule enregistre les déchets choisis par l\'agence', () => {
    TestBed.inject(VehicleService)
      .update('v1', { wasteTypes: ['menagers', 'recyclables'] })
      .subscribe();
    const req = http.expectOne(r => r.method === 'PUT' && r.url.endsWith('/v2/vehicles/v1'));
    expect(req.request.body).toEqual({ wasteTypes: ['menagers', 'recyclables'] });
    req.flush({ message: 'ok', vehicule: { _id: 'v1', wasteTypes: ['menagers', 'recyclables'] } });
  });
});
