import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { AgencyAuditPanel } from './agency-audit-panel';
import { AgencyAuditRecord, AgencyAuditService } from '../../services/agency-audit.service';

const audit = (over: Partial<AgencyAuditRecord> = {}): AgencyAuditRecord => ({
  _id: 'a1', agencyId: 'ag1', periodStart: '2026-11-21T00:00:00.000Z', periodEnd: '2026-12-21T00:00:00.000Z',
  score: 45, comment: null, createdAt: '2026-12-21T10:00:00.000Z',
  checks: [
    { code: 'passages', label: 'Passages réalisés', status: 'warning', value: 80, target: '≥ 90 %', detail: '8 sur 10', weight: 3 },
    { code: 'licence', label: "Licence d'exploitation valide", status: 'fail', value: null, target: null, detail: 'Aucune licence', weight: 1 },
  ],
  ...over,
});

describe('AgencyAuditPanel (T73)', () => {
  let service: jasmine.SpyObj<AgencyAuditService>;

  function create(history: AgencyAuditRecord[] = []) {
    service = jasmine.createSpyObj('AgencyAuditService', ['run', 'history', 'latest']);
    service.history.and.returnValue(of(history));
    TestBed.configureTestingModule({ imports: [AgencyAuditPanel], providers: [{ provide: AgencyAuditService, useValue: service }] });
    const fixture = TestBed.createComponent(AgencyAuditPanel);
    fixture.componentInstance.agencyId = 'ag1';
    fixture.componentInstance.agencyName = 'Agence Test';
    fixture.detectChanges();
    return fixture;
  }

  it("affiche le dernier audit de l'historique avec le détail des contrôles", () => {
    const fixture = create([audit(), audit({ _id: 'a0', score: 90 })]);
    const text: string = fixture.nativeElement.textContent;
    expect(service.history).toHaveBeenCalledWith('ag1');
    expect(fixture.componentInstance.current()?._id).toBe('a1');
    expect(text).toContain('Passages réalisés');
    expect(text).toContain('Non conforme');
    expect(text).toContain('Historique');
    expect(fixture.componentInstance.scoreClass(45)).toBe('score-fail');
    expect(fixture.componentInstance.scoreClass(90)).toBe('score-ok');
  });

  it("lance un audit sur la période choisie et l'ajoute à l'historique", () => {
    const fixture = create();
    const c = fixture.componentInstance;
    const emitted: AgencyAuditRecord[] = [];
    c.audited.subscribe((a) => emitted.push(a));
    service.run.and.returnValue(of(audit({ _id: 'new', score: 72 })));
    c.from = '2026-11-01';
    c.to = '2026-11-30';
    c.comment = '  Visite ';
    c.run();
    expect(service.run).toHaveBeenCalledWith('ag1', { from: '2026-11-01', to: '2026-11-30', comment: 'Visite' });
    expect(c.current()?._id).toBe('new');
    expect(c.history().length).toBe(1);
    expect(emitted.length).toBe(1);
  });

  it("affiche l'erreur renvoyée par le serveur", () => {
    const fixture = create();
    service.run.and.returnValue(throwError(() => ({ error: { message: 'La période auditée ne peut pas dépasser 366 jours.' } })));
    fixture.componentInstance.run();
    expect(fixture.componentInstance.error()).toContain('366 jours');
  });
});
