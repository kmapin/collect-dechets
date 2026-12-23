import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { AgencyClients } from './agency-clients';

const CLIENTS = [
  {
    _id: 'c1', firstName: 'Awa', lastName: 'Traoré', email: 'awa@example.com', phone: '70123456',
    address: { neighborhood: 'Wemtenga', city: 'Ouagadougou' },
    historyAbonnement: [
      { status: 'resilie', startDate: '2026-11-01', frequenceCollecte: 'weekly' },
      { status: 'actif', startDate: '2026-01-10', frequenceCollecte: 'monthly' },
    ],
  },
  {
    _id: 'c2', firstName: 'Issa', lastName: 'Konaté', phone: '',
    address: { city: 'Ouagadougou' },
    historyAbonnement: [{ status: 'suspendu', startDate: '2026-05-01' }],
  },
  { _id: 'c3', firstName: 'Fatou', lastName: 'Compaoré', historyAbonnement: [] },
];

describe('AgencyClients', () => {
  let fixture: ComponentFixture<AgencyClients>;
  let component: AgencyClients;

  beforeEach(async () => {
    localStorage.removeItem('agency.clients.view');
    await TestBed.configureTestingModule({ imports: [AgencyClients] }).compileComponents();
    fixture = TestBed.createComponent(AgencyClients);
    component = fixture.componentInstance;
    component.clients = CLIENTS;
    component.totalItems = 23;
    component.totalPages = 3;
    component.page = 1;
    fixture.detectChanges();
  });

  it('affiche le tableau par défaut', () => {
    expect(component.view()).toBe('table');
    expect(fixture.nativeElement.querySelectorAll('.cl-table tbody tr').length).toBe(3);
  });

  it("donne l'état réel de l'abonnement, un contrat actif primant sur un plus récent terminé", () => {
    expect(component.subscriptionState(CLIENTS[0])).toBe('actif');
    expect(component.shownContract(CLIENTS[0]).frequenceCollecte).toBe('monthly');
    expect(component.stateLabel(CLIENTS[1])).toBe('Suspendu');
    expect(component.stateLabel(CLIENTS[2])).toBe('Sans abonnement');
  });

  it('envoie la recherche après une pause de frappe', fakeAsync(() => {
    const emitted: string[] = [];
    component.searchChange.subscribe((v) => emitted.push(v));
    component.onSearchInput('aw');
    tick(100);
    component.onSearchInput('awa ');
    tick(300);
    expect(emitted).toEqual(['awa']);
  }));

  it('calcule les pages avec des points de suspension', () => {
    component.totalPages = 10;
    component.page = 5;
    expect(component.pages).toEqual([1, null, 4, 5, 6, null, 10]);
  });

  it('ouvre la fiche au clic sur une ligne, mais pas au clic sur le téléphone', () => {
    const opened: string[] = [];
    component.openClient.subscribe((id) => opened.push(id));
    const phone: HTMLAnchorElement = fixture.nativeElement.querySelector('.cl-table tbody tr .cl-phone');
    phone.addEventListener('click', (e) => e.preventDefault()); // pas de navigation tel: dans Karma
    phone.click();
    expect(opened).toEqual([]);
    fixture.nativeElement.querySelector('.cl-table tbody tr').click();
    expect(opened).toEqual(['c1']);
  });
});
