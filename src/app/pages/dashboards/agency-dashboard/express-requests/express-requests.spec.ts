import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { of } from 'rxjs';
import { AgencyExpressRequests } from './express-requests';
import { DemandeCollecte, DemandeCollecteService } from '../../../../services/demande-collecte.service';
import { AgencyService } from '../../../../services/agency.service';
import { NotificationService } from '../../../../services/notification.service';
import { ConfirmDialogService } from '../../../../services/confirm-dialog.service';

function demande(partial: Partial<DemandeCollecte>): DemandeCollecte {
  return {
    _id: Math.random().toString(36).slice(2),
    clientId: { firstName: 'Awa', lastName: 'Traoré', phone: '70000000' },
    agencyId: 'agency-1',
    wasteTypes: ['menagers'],
    notes: '',
    requestedDate: null,
    status: 'pending',
    collecteId: null,
    scheduledDate: null,
    rejectionReason: '',
    createdAt: new Date().toISOString(),
    ...partial,
  };
}

describe('AgencyExpressRequests', () => {
  let fixture: ComponentFixture<AgencyExpressRequests>;
  let component: AgencyExpressRequests;
  let router: jasmine.SpyObj<Router>;
  const data: DemandeCollecte[] = [
    demande({ _id: 'p1' }),
    demande({ _id: 'p2', clientId: { firstName: 'Moussa', lastName: 'Kaboré', phone: '71111111' } }),
    demande({ _id: 'a1', status: 'accepted', collecteId: { _id: 'c1', date: '', executedByTeamId: null, code: null } }),
    demande({
      _id: 'a2',
      status: 'accepted',
      collecteId: { _id: 'c2', date: '', executedByTeamId: { _id: 't1', name: 'Équipe Nord' }, code: 'plan-9' },
    }),
    demande({ _id: 'r1', status: 'rejected', rejectionReason: 'Hors zone' }),
  ];

  beforeEach(async () => {
    localStorage.removeItem('agency.expressRequests.view');
    router = jasmine.createSpyObj('Router', ['navigate']);
    await TestBed.configureTestingModule({
      imports: [AgencyExpressRequests],
      providers: [
        { provide: DemandeCollecteService, useValue: { listForAgency: () => of({ success: true, data }) } },
        { provide: AgencyService, useValue: { getTeamsV2$: () => of([]) } },
        { provide: NotificationService, useValue: { showSuccess: () => {}, showError: () => {} } },
        { provide: ConfirmDialogService, useValue: {} },
        { provide: Router, useValue: router },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(AgencyExpressRequests);
    component = fixture.componentInstance;
    component.agencyId = 'agency-1';
  });

  it('affiche la vue tableau par défaut et émet le nombre de demandes en attente', () => {
    let emitted = -1;
    component.pendingCount.subscribe((n) => (emitted = n));
    fixture.detectChanges();
    expect(component.view()).toBe('table');
    expect(emitted).toBe(2);
    expect(fixture.nativeElement.querySelectorAll('.xp-table tbody tr').length).toBe(2);
  });

  it('mémorise le passage en vue cartes', () => {
    fixture.detectChanges();
    component.setView('cards');
    fixture.detectChanges();
    expect(localStorage.getItem('agency.expressRequests.view')).toBe('cards');
    expect(fixture.nativeElement.querySelectorAll('.xp-card').length).toBe(2);
  });

  it('compte les étapes du suivi et filtre par statut et par recherche', () => {
    fixture.detectChanges();
    expect(component.counts()).toEqual(jasmine.objectContaining({ pending: 2, accepted: 2, rejected: 1, to_assign: 1, done: 1 }));
    component.setFilter('all');
    component.search.set('kabore');
    expect(component.visible().map((d) => d._id)).toEqual(['p2']);
  });

  it('ouvre le détail du planning rattaché', () => {
    fixture.detectChanges();
    const done = data.find((d) => d._id === 'a2')!;
    component.openPlanning(done);
    expect(router.navigate).toHaveBeenCalledWith(['/planning/detail', 'plan-9'], jasmine.anything());
    router.navigate.calls.reset();
    component.openPlanning(data[0]);
    expect(router.navigate).not.toHaveBeenCalled();
  });
});
