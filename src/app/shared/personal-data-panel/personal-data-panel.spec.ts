import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { of, throwError } from 'rxjs';
import { HttpErrorResponse } from '@angular/common/http';
import { PersonalDataPanel } from './personal-data-panel';
import { PersonalDataService, exportFileName } from '../../services/personal-data.service';
import { NotificationService } from '../../services/notification.service';

describe('PersonalDataPanel (T87)', () => {
  let service: jasmine.SpyObj<PersonalDataService>;
  let notifications: jasmine.SpyObj<NotificationService>;

  beforeEach(() => {
    service = jasmine.createSpyObj('PersonalDataService', [
      'exportMyData', 'getDeletionStatus', 'deleteMyAccount', 'updateConsents', 'acceptCurrentTerms',
    ]);
    notifications = jasmine.createSpyObj('NotificationService', ['showError', 'showSuccess']);
    TestBed.configureTestingModule({
      imports: [PersonalDataPanel],
      providers: [
        provideRouter([]),
        { provide: PersonalDataService, useValue: service },
        { provide: NotificationService, useValue: notifications },
      ],
    });
  });

  function create() {
    const fixture = TestBed.createComponent(PersonalDataPanel);
    fixture.detectChanges();
    return fixture.componentInstance;
  }

  it('nomme le fichier d\'export avec la date du jour', () => {
    expect(exportFileName(new Date('2026-12-21T10:00:00Z'))).toBe('mes-donnees-2026-12-21.json');
  });

  it('affiche les blocages et interdit la confirmation', () => {
    service.getDeletionStatus.and.returnValue(of({ canDelete: false, blockers: ['1 contrat(s) en cours'] }));
    const c = create();
    c.openDeletion();
    c.password = 'x';
    c.confirmText = 'SUPPRIMER';
    expect(c.blockers()).toEqual(['1 contrat(s) en cours']);
    expect(c.canConfirmDeletion).toBeFalse();
  });

  it('exige le mot de passe et le mot SUPPRIMER', () => {
    service.getDeletionStatus.and.returnValue(of({ canDelete: true, blockers: [] }));
    const c = create();
    c.openDeletion();
    c.password = 'secret';
    c.confirmText = 'oui';
    expect(c.canConfirmDeletion).toBeFalse();
    c.confirmText = 'supprimer';
    expect(c.canConfirmDeletion).toBeTrue();
  });

  it('après suppression : session effacée et retour à la connexion', () => {
    service.getDeletionStatus.and.returnValue(of({ canDelete: true, blockers: [] }));
    service.deleteMyAccount.and.returnValue(of(undefined));
    const router = TestBed.inject(Router);
    spyOn(router, 'navigateByUrl').and.resolveTo(true);
    localStorage.setItem('authWasteToken', 'jeton');
    const c = create();
    c.openDeletion();
    c.password = 'secret';
    c.confirmText = 'SUPPRIMER';
    c.confirmDeletion();
    expect(service.deleteMyAccount).toHaveBeenCalledWith('secret');
    expect(localStorage.getItem('authWasteToken')).toBeNull();
    expect(router.navigateByUrl).toHaveBeenCalledWith('/login');
  });

  it('mot de passe faux : message affiché, session conservée', () => {
    service.getDeletionStatus.and.returnValue(of({ canDelete: true, blockers: [] }));
    service.deleteMyAccount.and.returnValue(throwError(() => new HttpErrorResponse({
      status: 401, error: { error: 'Mot de passe incorrect' },
    })));
    localStorage.setItem('authWasteToken', 'jeton');
    const c = create();
    c.openDeletion();
    c.password = 'faux';
    c.confirmText = 'SUPPRIMER';
    c.confirmDeletion();
    expect(c.deletionError()).toBe('Mot de passe incorrect');
    expect(localStorage.getItem('authWasteToken')).toBe('jeton');
    localStorage.removeItem('authWasteToken');
  });

  it('rétablit la préférence si l\'enregistrement échoue', () => {
    service.updateConsents.and.returnValue(throwError(() => new HttpErrorResponse({ status: 500 })));
    const c = create();
    c.receiveOffers = false;
    c.toggleOffers(true);
    expect(c.offers()).toBeFalse();
    expect(notifications.showError).toHaveBeenCalled();
  });
});
