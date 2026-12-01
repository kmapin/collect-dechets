import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { AgencyImportService } from '../../services/agency-import.service';
import { NotificationService } from '../../services/notification.service';
import { ExcelImportComponent } from './excel-import.component';

describe('ExcelImportComponent', () => {
  let fixture: ComponentFixture<ExcelImportComponent>;
  let importService: jasmine.SpyObj<AgencyImportService>;
  let notificationService: jasmine.SpyObj<NotificationService>;

  beforeEach(async () => {
    importService = jasmine.createSpyObj<AgencyImportService>('AgencyImportService', ['preview$']);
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
});
