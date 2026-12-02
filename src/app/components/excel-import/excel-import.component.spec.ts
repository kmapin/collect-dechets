import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { AgencyImportService } from '../../services/agency-import.service';
import { NotificationService } from '../../services/notification.service';
import { ExcelImportComponent } from './excel-import.component';

describe('ExcelImportComponent', () => {
  let fixture: ComponentFixture<ExcelImportComponent>;
  let importService: jasmine.SpyObj<AgencyImportService>;
  let notificationService: jasmine.SpyObj<NotificationService>;

  beforeEach(async () => {
    importService = jasmine.createSpyObj<AgencyImportService>('AgencyImportService', ['preview$', 'confirm$']);
    notificationService = jasmine.createSpyObj<NotificationService>('NotificationService', ['showError', 'showSuccess']);
    importService.preview$.and.returnValue(of({
      success: true,
      resume: { total: 0, valides: 0, doublons: 0, erreurs: 0 },
      colonnesInconnues: [],
      lignes: [],
    }));

    await TestBed.configureTestingModule({
      imports: [ExcelImportComponent],
      providers: [
        { provide: AgencyImportService, useValue: importService },
        { provide: NotificationService, useValue: notificationService },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(ExcelImportComponent);
    fixture.componentInstance.type = 'clients';
    fixture.detectChanges();
  });

  it('accepts and previews a CSV file', () => {
    const input = fixture.nativeElement.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File(['Pays *,Ville *'], 'clients.csv', { type: 'text/csv' });
    Object.defineProperty(input, 'files', { value: [file] });

    input.dispatchEvent(new Event('change'));

    expect(importService.preview$).toHaveBeenCalledWith('clients', file);
    expect(fixture.componentInstance.etape).toBe('apercu');
  });

  it('rejects files that are not Excel or CSV', () => {
    const input = fixture.nativeElement.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File(['data'], 'clients.txt', { type: 'text/plain' });
    Object.defineProperty(input, 'files', { value: [file] });

    input.dispatchEvent(new Event('change'));

    expect(importService.preview$).not.toHaveBeenCalled();
    expect(notificationService.showError).toHaveBeenCalledWith(
      'Fichier invalide',
      'Sélectionnez un fichier Excel (.xlsx, .xls) ou CSV (.csv).',
    );
  });

  it('displays row errors instead of reporting a successful import when none were imported', () => {
    const importReussiEmit = spyOn(fixture.componentInstance.importReussi, 'emit');
    importService.confirm$.and.returnValue(of({
      success: true,
      total: 1,
      importes: 0,
      doublons: 0,
      erreurs: 1,
      lignes: [{
        ligne: 2,
        donnees: { firstName: 'Awa', lastName: 'Traoré', phone: '70000000' },
        statut: 'erreur',
        erreurs: [{ champ: 'Ville', valeur: 'Inconnue', message: 'Ville inconnue' }],
      }],
    }));
    fixture.componentInstance.apercu = {
      success: true,
      resume: { total: 1, valides: 1, doublons: 0, erreurs: 0 },
      colonnesInconnues: [],
      lignes: [{
        ligne: 2,
        donnees: { firstName: 'Awa', lastName: 'Traoré', phone: '70000000' },
        statut: 'valide',
        erreurs: [],
      }],
    };
    fixture.componentInstance.etape = 'apercu';

    fixture.componentInstance.confirmer();
    fixture.detectChanges();

    expect(notificationService.showSuccess).not.toHaveBeenCalled();
    expect(notificationService.showError).toHaveBeenCalledWith(
      'Erreur pendant l’import',
      'Ligne 2 — Ville : Ville inconnue',
    );
    expect(fixture.nativeElement.querySelector('[role="alert"]')?.textContent).toContain(
      'Ligne 2 — Ville : Ville inconnue',
    );
    expect(importReussiEmit).not.toHaveBeenCalled();
  });

  it('shows the server message when confirmation returns success=false', () => {
    importService.confirm$.and.returnValue(of({
      success: false,
      message: 'Aucune ligne à importer.',
      total: 0,
      importes: 0,
      doublons: 0,
      erreurs: 0,
      lignes: [],
    }));
    fixture.componentInstance.apercu = {
      success: true,
      resume: { total: 1, valides: 1, doublons: 0, erreurs: 0 },
      colonnesInconnues: [],
      lignes: [{
        ligne: 2,
        donnees: { firstName: 'Awa', lastName: 'Traoré', phone: '70000000' },
        statut: 'valide',
        erreurs: [],
      }],
    };
    fixture.componentInstance.etape = 'apercu';

    fixture.componentInstance.confirmer();

    expect(fixture.componentInstance.erreurGenerale).toBe('Aucune ligne à importer.');
    expect(fixture.componentInstance.etape).toBe('apercu');
    expect(notificationService.showError).toHaveBeenCalledWith('Erreur', 'Aucune ligne à importer.');
    expect(notificationService.showSuccess).not.toHaveBeenCalled();
  });

  it('displays the backend HTTP error in the drawer instead of showing an empty import result', () => {
    importService.confirm$.and.returnValue(throwError(() => ({
      error: { message: 'Ville inconnue.' },
    })));
    fixture.componentInstance.apercu = {
      success: true,
      resume: { total: 1, valides: 1, doublons: 0, erreurs: 0 },
      colonnesInconnues: [],
      lignes: [{
        ligne: 2,
        donnees: { firstName: 'Awa', lastName: 'Traoré', phone: '70000000' },
        statut: 'valide',
        erreurs: [],
      }],
    };
    fixture.componentInstance.etape = 'apercu';

    fixture.componentInstance.confirmer();
    fixture.detectChanges();

    expect(fixture.componentInstance.resultat).toBeNull();
    expect(fixture.componentInstance.erreurGenerale).toBe('Ville inconnue.');
    expect(fixture.nativeElement.querySelector('[role="alert"]')?.textContent).toContain('Ville inconnue.');
    expect(notificationService.showError).toHaveBeenCalledWith('Erreur', 'Ville inconnue.');
    expect(notificationService.showSuccess).not.toHaveBeenCalled();
  });
});
