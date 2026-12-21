import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Subject } from 'rxjs';
import { TeamService } from './team.service';
import { Webstockets } from '../../../core/services/webstockets';
import { environment } from '../../../../environments/environment';

const API = environment.apiUrl;

const teamApi = (overrides: any = {}) => ({
  _id: 't1', code: 'EQ-001', name: 'Nord', status: 'active', createdAt: '2026-12-01', updatedAt: '2026-12-01',
  supervisor: 'Awa', phone: '70000001', vehicleId: null,
  zones: [{ zoneId: 'z1', name: 'Zogona', ville: 'Ouagadougou' }],
  members: [
    { _id: 'm1', userId: 'u1', name: 'Awa', phone: '70000001', role: 'manager', fonction: 'superviseur' },
    { _id: 'm2', userId: null, name: 'Issa', phone: '70000002', role: 'collector', fonction: null },
  ],
  ...overrides,
});

describe('TeamService - équipes (T15, T16, T18)', () => {
  let svc: TeamService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: Webstockets, useValue: { onNewNotification: () => new Subject() } },
      ],
    });
    svc = TestBed.inject(TeamService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  /** Met l'équipe en cache (createV2 l'ajoute à la liste ; getTeamV2 ne fait que la remplacer). */
  function loadTeam(): void {
    svc.createV2({ name: 'Nord' }).subscribe();
    http.expectOne(`${API}/teams`).flush({ team: teamApi() });
  }

  it('relit la fonction, le compte et la zone (zoneId) de chaque membre', () => {
    loadTeam();
    const team = svc.getById('t1')!;
    expect(team.members[0].userId).toBe('u1');
    expect(team.members[0].fonction).toBe('superviseur');
    expect(team.members[1].userId).toBe(null);
    expect(team.zones[0].id).toBe('z1');
  });

  it('en modification, envoie memberId et userId séparément (plus d\'identifiant de membre pris pour un compte)', () => {
    loadTeam();
    svc.updateV2('t1', { name: 'Nord' }).subscribe();
    const req = http.expectOne(`${API}/teams/t1`);
    expect(req.request.method).toBe('PUT');
    expect(req.request.body.zoneIds).toEqual(['z1']);
    expect(req.request.body.members).toEqual([
      { memberId: 'm1', userId: 'u1', name: 'Awa', phone: '70000001', role: 'manager', fonction: 'superviseur' },
      { memberId: 'm2', userId: undefined, name: 'Issa', phone: '70000002', role: 'collector', fonction: null },
    ]);
    req.flush({ team: teamApi() });
  });

  it('T16 : updateMember envoie un PATCH et reprend l\'équipe renvoyée (la fonction a pu changer chez un autre membre)', () => {
    loadTeam();
    let updatedName = '';
    svc.updateMember('t1', 'm2', { fonction: 'superviseur' }).subscribe(t => updatedName = t.members[1].fonction ?? '');
    const req = http.expectOne(`${API}/teams/t1/members/m2`);
    expect(req.request.method).toBe('PATCH');
    expect(req.request.body).toEqual({ fonction: 'superviseur' });
    req.flush({ team: teamApi({
      members: [
        { _id: 'm1', userId: 'u1', name: 'Awa', phone: '70000001', role: 'manager', fonction: null },
        { _id: 'm2', userId: null, name: 'Issa', phone: '70000002', role: 'collector', fonction: 'superviseur' },
      ],
    }) });
    expect(updatedName).toBe('superviseur');
    expect(svc.getById('t1')!.members[0].fonction).toBe(null);
  });

  it('T16 : en cas de refus, updateMember transmet le message du serveur', () => {
    let message = '';
    svc.updateMember('t1', 'm1', { fonction: null }).subscribe({ error: (e: Error) => message = e.message });
    http.expectOne(`${API}/teams/t1/members/m1`).flush(
      { message: "Le chef d'équipe est obligatoire" }, { status: 400, statusText: 'Bad Request' },
    );
    expect(message).toBe("Le chef d'équipe est obligatoire");
  });

  it('T15 : à la création, envoie la fonction et le compte de chaque membre', () => {
    svc.createV2({
      name: 'Sud',
      zones: [{ id: 'z1', name: 'Zogona', ville: '', householdsCount: 0 }],
      members: [
        { id: 'LOCAL-1', userId: 'u9', name: 'Chef', phone: '70000009', role: 'manager', fonction: 'superviseur', availability: 'disponible', joinedAt: '' },
      ],
    }).subscribe();
    const req = http.expectOne(`${API}/teams`);
    expect(req.request.body.members).toEqual([
      { userId: 'u9', name: 'Chef', phone: '70000009', role: 'manager', fonction: 'superviseur' },
    ]);
    req.flush({ team: teamApi({ _id: 't2', name: 'Sud' }) });
  });
});
