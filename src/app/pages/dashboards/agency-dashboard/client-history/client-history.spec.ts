import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { ClientHistory } from './client-history';
import { ClientService } from '../../../../services/client.service';
import { Admin } from '../../../../services/admin';
import { AuthService } from '../../../../services/auth.service';

const DAY = 86400000;
const iso = (offsetDays: number) => new Date(Date.now() + offsetDays * DAY).toISOString();

describe('ClientHistory', () => {
  let fixture: ComponentFixture<ClientHistory>;
  let component: ClientHistory;
  let navigate: jasmine.Spy;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ClientHistory],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: convertToParamMap({ id: 'client-1' }) } } },
        { provide: Admin, useValue: { getUserById: () => of({ user: { firstName: 'Salif', lastName: 'Ourno', phone: '02231717' } }) } },
        { provide: AuthService, useValue: { getCurrentUser: () => ({ role: 'manager', agencyId: 'agency-1' }) } },
        {
          provide: ClientService,
          useValue: {
            getClientUpcomingPlannings: () => of([{ _id: 'p-next', date: iso(3), agencyId: 'agency-1' }]),
            getClientPlanning: () => of([]),
            getClientPlanningHistory: () =>
              of([
                { _id: 'h1', status: 'Completed', date: iso(-2), code: 'plan-1', agencyId: { _id: 'agency-1' }, rating: { stars: 4, comment: 'Ponctuel' }, collectedBy: { firstName: 'Ali', lastName: 'Sana' } },
                { _id: 'h2', status: 'Missed', date: iso(-9), failureReason: 'CLIENT_ABSENT', agencyId: { _id: 'agency-1' } },
                { _id: 'h3', status: 'Cancelled', date: iso(-10), agencyId: { _id: 'agency-1' } },
                { _id: 'h4', status: 'Completed', date: iso(-12), agencyId: { _id: 'autre-agence' } },
              ]),
          },
        },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(ClientHistory);
    component = fixture.componentInstance;
    navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
    fixture.detectChanges();
  });

  it("ne garde que les collectes de l'agence connectée et sépare les annulées", () => {
    expect(component.rows().map((r) => r.id)).toEqual(['p-next', 'h1', 'h2', 'h3']);
    expect(component.counts()).toEqual(jasmine.objectContaining({ all: 4, a_venir: 1, terminee: 1, manquee: 1, annulee: 1 }));
  });

  it('calcule la réussite, la prochaine collecte et la note moyenne', () => {
    const s = component.stats();
    expect(s.successRate).toBe(50);
    expect(s.next?.id).toBe('p-next');
    expect(s.last?.id).toBe('h1');
    expect(s.avgRating).toBe(4);
  });

  it('affiche le motif d’échec et le collecteur, et ouvre le planning au clic sur la ligne', () => {
    const text = fixture.nativeElement.textContent;
    expect(text).toContain('Client absent');
    expect(text).toContain('Validée par Ali Sana');
    const rows: HTMLElement[] = [...fixture.nativeElement.querySelectorAll('.ch-row')];
    rows[1].click();
    expect(navigate).toHaveBeenCalledWith(['/planning/detail', 'plan-1'], jasmine.anything());
  });

  it('regroupe les lignes par mois', () => {
    const months = component.items().filter((i) => i.kind === 'month');
    expect(months.length).toBeGreaterThanOrEqual(1);
    expect(component.items().filter((i) => i.kind === 'row').length).toBe(4);
  });
});
