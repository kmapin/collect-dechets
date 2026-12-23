import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { registerLocaleData } from '@angular/common';
import localeFr from '@angular/common/locales/fr';
import { of } from 'rxjs';
import { ContractsComponent } from './contracts.component';
import { AuthService } from '../../../../../services/auth.service';
import { AgencyService } from '../../../../../services/agency.service';
import { ContratService, PageContrats } from '../../../../../services/contrat.service';
import { ServiceLocationService } from '../../../../../services/service-location.service';
import { NotificationService } from '../../../../../services/notification.service';
import { CLIENT_DATA_SERVICE } from '../../data-access/tokens/client-data.token';
import { SESSION_SERVICE } from '../../data-access/tokens/session.token';
import { ContractChangeRequest, Contrat } from '../../../../../models/contrat.model';

const contrat = (over: Partial<Contrat> = {}): Contrat => ({
  _id: 'c00000000000abc123',
  clientId: { _id: 'u1', firstName: 'Awa', lastName: 'Traoré', phone: '70000001' },
  agencyId: 'a1',
  pricingId: { _id: 'p1', price: 2500, numberOfPasses: 4, planType: 'Standard' },
  startDate: '2026-11-01T00:00:00.000Z',
  endDate: null,
  frequenceCollecte: 'monthly',
  passagesParPeriode: 4,
  prixParPeriode: 2500,
  status: 'actif',
  dateResiliation: null,
  raisonResiliation: null,
  documentUrl: null,
  documentPublicId: null,
  createdAt: '2026-11-01T00:00:00.000Z',
  updatedAt: '2026-11-01T00:00:00.000Z',
  ...over,
});

const demande = (over: Partial<ContractChangeRequest> = {}): ContractChangeRequest => ({
  _id: 'd1',
  contractId: 'c00000000000abc123',
  clientId: { _id: 'u1', firstName: 'Awa', lastName: 'Traoré' },
  agencyId: 'a1',
  type: 'SUSPENSION',
  reason: 'Voyage',
  status: 'PENDING',
  requestedAt: '2026-12-16T10:00:00.000Z',
  reviewedAt: null,
  rejectionReason: null,
  ...over,
});

// Locale déclarée dans main.ts pour l'application, absente des tests.
registerLocaleData(localeFr, 'fr-FR');

describe('ContractsComponent (liste des contrats du module financier)', () => {
  let fixture: ComponentFixture<ContractsComponent>;
  let contratService: jasmine.SpyObj<ContratService>;

  function creer(page: PageContrats, enAttente: ContractChangeRequest[] = [], historique: ContractChangeRequest[] = []) {
    contratService = jasmine.createSpyObj('ContratService', ['getContratsByAgence$', 'getDemandesContratAgence$']);
    contratService.getContratsByAgence$.and.returnValue(of(page));
    contratService.getDemandesContratAgence$.and.callFake((avecHistorique?: boolean) => of(avecHistorique ? historique : enAttente));
    const utilisateur = { droitsFinance: true, permissions: ['contracts.view', 'contracts.manage', 'contracts.create'] };

    TestBed.configureTestingModule({
      imports: [ContractsComponent],
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: { getCurrentUser: () => ({ agencyId: 'a1' }) } },
        { provide: AgencyService, useValue: {} },
        { provide: ContratService, useValue: contratService },
        { provide: ServiceLocationService, useValue: {} },
        { provide: NotificationService, useValue: jasmine.createSpyObj('N', ['showSuccess', 'showError']) },
        { provide: CLIENT_DATA_SERVICE, useValue: {} },
        { provide: SESSION_SERVICE, useValue: { currentUser$: of(utilisateur), getCurrentUser: () => utilisateur } },
      ],
    });
    fixture = TestBed.createComponent(ContractsComponent);
    fixture.detectChanges();
  }

  beforeEach(() => sessionStorage.clear());

  it('affiche les compteurs dans les onglets et le revenu mensuel des contrats actifs', () => {
    creer({
      items: [contrat()], total: 1, page: 1, pageSize: 10,
      compteurs: { actif: 3, suspendu: 1, resilie: 2, expire: 0, tous: 6 }, revenuActif: 7500,
    });
    const onglets = Array.from(fixture.nativeElement.querySelectorAll('.fin-contracts__tabs button')).map((b: any) => b.textContent.replace(/\s+/g, ' ').trim());
    expect(onglets).toEqual(['Tous 6', 'Actifs 3', 'Suspendus 1', 'Résiliés 2', 'Expirés 0']);
    expect(fixture.nativeElement.querySelector('.fin-kpi--primary strong').textContent.replace(/\s/g, '')).toBe('7500FCFA');
  });

  it('cliquer sur un indicateur filtre la liste par statut', () => {
    creer({ items: [contrat()], total: 1, page: 1, pageSize: 10, compteurs: { actif: 1, suspendu: 0, resilie: 0, expire: 0, tous: 1 }, revenuActif: 2500 });
    (fixture.nativeElement.querySelector('.fin-kpi--warning') as HTMLButtonElement).click();
    expect(contratService.getContratsByAgence$.calls.mostRecent().args[1]?.statut).toBe('suspendu');
  });

  it('affiche le client, son téléphone, la formule, et signale une demande en attente sur le contrat', () => {
    creer({ items: [contrat()], total: 1, page: 1, pageSize: 10 }, [demande()]);
    const ligne: HTMLElement = fixture.nativeElement.querySelector('tbody tr');
    expect(ligne.textContent).toContain('Awa Traoré');
    expect(ligne.textContent).toContain('70000001');
    expect(ligne.textContent).toContain('Standard');
    expect(ligne.textContent).toContain('Demande en attente');
    expect(fixture.nativeElement.querySelector('.fin-requests').textContent).toContain('1 en attente');
  });

  it("l'historique sépare le nom du client et le statut de la demande (puce colorée)", () => {
    creer({ items: [], total: 0, page: 1, pageSize: 10 }, [], [demande({ status: 'REJECTED', rejectionReason: 'Non', reviewedAt: '2026-12-17T10:00:00.000Z' })]);
    fixture.componentInstance.toggleHistoriqueDemandes();
    fixture.detectChanges();
    const puce: HTMLElement = fixture.nativeElement.querySelector('.fin-history .fin-pill');
    expect(puce.textContent?.trim()).toBe('Refusée');
    expect(puce.classList).toContain('fin-pill--danger');
    expect(fixture.nativeElement.querySelector('.fin-history').textContent).toContain('Motif du refus');
  });

  it('sans contrat ni filtre : état vide avec un bouton de création', () => {
    creer({ items: [], total: 0, page: 1, pageSize: 10 });
    const vide: HTMLElement = fixture.nativeElement.querySelector('.fin-list__empty');
    expect(vide.textContent).toContain('Aucun contrat pour le moment');
    expect(vide.querySelector('button')?.textContent).toContain('Nouveau contrat');
  });
});
