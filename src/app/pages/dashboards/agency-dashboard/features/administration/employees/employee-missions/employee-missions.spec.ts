import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { provideRouter } from '@angular/router';
import { EmployeeMissions, toInputDate } from './employee-missions';
import { EmployeeAdministrationService } from '../employee-administration.service';
import { Employee, EmployeeMissionsResult } from '../employee.model';

const employe: Employee = { _id: 'u1', firstName: 'Awa', lastName: 'Traoré', phone: '70000001', role: 'collector', status: 'active', agencyId: 'a1' };
const resultat: EmployeeMissionsResult = {
  missions: [{
    planningId: 'p1', reference: 'PL-1', libelle: 'Tournée Nord', type: 'zone', date: '2026-03-10T08:00:00.000Z',
    startTime: '07:00', endTime: '12:00', status: 'termine', teams: [{ _id: 't1', name: 'Équipe A', code: 'EQA', color: null }],
    myTeams: ['Équipe A'], collectes: { total: 4, collected: 3, byMe: 2 },
  }],
  summary: { total: 1, byStatus: { planifie: 0, en_cours: 0, termine: 1, annule: 0 } },
  pagination: { page: 1, limit: 10, total: 1, pages: 1 },
};

describe('EmployeeMissions', () => {
  let appels: any[];
  function create() {
    appels = [];
    TestBed.configureTestingModule({
      imports: [EmployeeMissions],
      providers: [provideRouter([]), { provide: EmployeeAdministrationService, useValue: { missions: (id: string, p: any) => { appels.push({ id, ...p }); return of(resultat); } } }],
    });
    const fixture = TestBed.createComponent(EmployeeMissions);
    fixture.componentInstance.employee = employe;
    fixture.componentInstance.ngOnChanges();
    fixture.detectChanges();
    return fixture;
  }

  it('charge et affiche les missions de l\'employé', () => {
    const fixture = create();
    expect(appels[0].id).toBe('u1');
    const texte = fixture.nativeElement.textContent as string;
    expect(texte).toContain('PL-1');
    expect(texte).toContain('Tournée Nord');
    expect(texte).toContain('3/4 collectées');
    expect(texte).toContain('2 par lui');
    expect(fixture.componentInstance.progression(resultat.missions[0])).toBe(75);
    expect(fixture.componentInstance.horaires(resultat.missions[0])).toBe('07:00 – 12:00');
  });

  it('filtre par statut et par période', () => {
    const fixture = create();
    const cmp = fixture.componentInstance;
    cmp.choisirStatut('termine');
    expect(appels.at(-1).status).toBe('termine');
    cmp.choisirPeriode('30j');
    expect(appels.at(-1).from).toBeTruthy();
    expect(appels.at(-1).to).toBe(toInputDate(new Date()));
    cmp.choisirPeriode('tout');
    expect(appels.at(-1).from).toBeUndefined();
  });
});
