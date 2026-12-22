import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { MessageService } from 'primeng/api';
import { of, throwError } from 'rxjs';
import { PlanningCreate } from './planning-create';
import { PlanningService } from '../services/planning.service';
import { ClientImportPreview } from '../models/planning.model';

const preview = (): ClientImportPreview => ({
  totalLines: 4,
  matched: [
    { line: 2, value: '70112233', client: { _id: 'c1', firstName: 'Awa', lastName: 'Ouédraogo', phone: '+22670112233', address: { neighborhood: 'Q1', city: 'Ouagadougou', arrondissement: 'A1' } } },
    { line: 3, value: 'b@example.test', client: { _id: 'c2', firstName: 'Breima', lastName: 'Kaboré' } },
  ],
  unmatched: [{ line: 4, value: '71000000', reason: 'Aucun client actif' }],
  duplicates: [],
});

describe('PlanningCreate — import CSV de clients (T41)', () => {
  beforeEach(() => {
    localStorage.setItem('currentUser', JSON.stringify({ user: { _id: 'm1', agencyId: 'ag1', role: 'manager' } }));
    TestBed.configureTestingModule({
      imports: [PlanningCreate],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([]), provideNoopAnimations(), MessageService],
    });
  });

  afterEach(() => localStorage.removeItem('currentUser'));

  function fileEvent(content: string, name = 'clients.csv'): Event {
    const file = new File([content], name, { type: 'text/csv' });
    const input = document.createElement('input');
    input.type = 'file';
    Object.defineProperty(input, 'files', { value: [file] });
    return { target: input } as unknown as Event;
  }

  it('le service envoie le CSV à la route d\'aperçu de l\'agence', () => {
    const service = TestBed.inject(PlanningService);
    const http = TestBed.inject(HttpTestingController);
    let result: ClientImportPreview | undefined;
    service.previewClientImport('telephone\n70112233').subscribe(r => result = r);
    const req = http.expectOne(r => r.url.endsWith('/client-groups/agency/ag1/import-preview'));
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ csv: 'telephone\n70112233' });
    req.flush({ success: true, data: preview() });
    expect(result?.matched.length).toBe(2);
  });

  it('ajoute à la sélection les clients retrouvés, sans doublon', async () => {
    const service = TestBed.inject(PlanningService);
    spyOn(service, 'previewClientImport').and.returnValue(of(preview()));
    const c = TestBed.createComponent(PlanningCreate).componentInstance;
    c.selectedClients.set([{ id: 'c1', name: 'Awa Ouédraogo', address: '', zone: '' }]);

    await c.onClientCsvSelected(fileEvent('telephone\n70112233\nb@example.test\n71000000'));
    expect(service.previewClientImport).toHaveBeenCalled();
    expect(c.csvImportNewCount()).toBe(1);

    c.applyClientCsvImport();
    expect(c.selectedClients().map(s => s.id)).toEqual(['c1', 'c2']);
    expect(c.csvImportPreview()).toBeNull();
  });

  it('refuse un fichier trop volumineux sans appeler le serveur', async () => {
    const service = TestBed.inject(PlanningService);
    spyOn(service, 'previewClientImport');
    const c = TestBed.createComponent(PlanningCreate).componentInstance;
    await c.onClientCsvSelected(fileEvent('x'.repeat(91 * 1024)));
    expect(service.previewClientImport).not.toHaveBeenCalled();
    expect(c.csvImportError()).toContain('volumineux');
  });

  it('affiche le message d\'erreur du serveur', async () => {
    const service = TestBed.inject(PlanningService);
    spyOn(service, 'previewClientImport').and.returnValue(throwError(() => ({ error: { error: 'Le fichier est vide' } })));
    const c = TestBed.createComponent(PlanningCreate).componentInstance;
    await c.onClientCsvSelected(fileEvent(' '));
    expect(c.csvImportError()).toBe('Le fichier est vide');
    expect(c.csvImportLoading()).toBeFalse();
  });
});
