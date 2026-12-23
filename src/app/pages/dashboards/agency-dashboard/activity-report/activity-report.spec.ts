import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { AgencyActivityReportComponent, AgencyActivityReport, buildActivityReportCsv } from './activity-report';
import { environment } from '../../../../../environments/environment';

const URL = `${environment.apiUrl}/agency-reports/activity`;

const rapport = (): AgencyActivityReport => ({
  agencyId: 'a1',
  periode: { from: '2026-12-01', to: '2026-12-03', jours: 3 },
  collectes: {
    total: 4, realisees: 2, manquees: 1, annulees: 1, enAttente: 0, tauxRealisation: 66.7,
    motifsEchec: { CLIENT_ABSENT: 1 }, parTypeDechet: { menagers: 2 },
    evolution: [
      { date: '2026-12-01', prevues: 2, realisees: 2, manquees: 0 },
      { date: '2026-12-02', prevues: 1, realisees: 0, manquees: 1 },
      { date: '2026-12-03', prevues: 0, realisees: 0, manquees: 0 },
    ],
  },
  plannings: { total: 1, parStatut: { termine: 1 } },
  signalements: { recus: 1, parStatut: { open: 1 }, parType: { complaint: 1 }, resolusSurPeriode: 0, delaiMoyenResolutionHeures: null },
  demandesExpress: { total: 0, parStatut: {} },
  avis: { nombre: 0, noteMoyenne: null },
  contrats: { nouveaux: 1, actifs: 12 },
});

describe('AgencyActivityReportComponent (T76)', () => {
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [AgencyActivityReportComponent],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('longue période : le graphique regroupe par semaine puis par mois', () => {
    const fixture = TestBed.createComponent(AgencyActivityReportComponent);
    const c = fixture.componentInstance;
    const jours = (n: number) => Array.from({ length: n }, (_, i) => ({
      date: new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10),
      prevues: 1, realisees: 1, manquees: 0,
    }));
    const avec = (n: number) => ({ ...rapport(), collectes: { ...rapport().collectes, evolution: jours(n) } });

    c.report.set(avec(30));
    expect(c.chartGranularity()).toBe('jour');
    expect(c.chartBuckets().length).toBe(30);

    c.report.set(avec(100));
    expect(c.chartGranularity()).toBe('semaine');
    expect(c.chartBuckets().length).toBe(15); // 14 semaines pleines + 2 jours
    expect(c.chartBuckets()[0].prevues).toBe(7);

    c.report.set(avec(341));
    expect(c.chartGranularity()).toBe('mois');
    expect(c.chartBuckets().length).toBe(12);
    expect(c.chartBuckets()[0].prevues).toBe(31); // janvier
  });

  it('charge les 30 derniers jours à l\'ouverture et affiche le rapport', () => {
    const fixture = TestBed.createComponent(AgencyActivityReportComponent);
    fixture.detectChanges();
    const req = http.expectOne(r => r.url === URL);
    const from = new Date(req.request.params.get('from')!);
    const to = new Date(req.request.params.get('to')!);
    expect(Math.round((to.getTime() - from.getTime()) / 86400000)).toBe(29);
    req.flush({ success: true, data: rapport() });
    fixture.detectChanges();

    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('66.7 %');
    expect(text).toContain('Client absent');
    expect(fixture.componentInstance.barHeight(1)).toBe(50);
  });

  it('période personnalisée inversée : pas d\'appel, message d\'erreur', () => {
    const fixture = TestBed.createComponent(AgencyActivityReportComponent);
    const cmp = fixture.componentInstance;
    cmp.setPeriode('custom');
    cmp.from.set('2026-12-10');
    cmp.to.set('2026-12-01');
    cmp.load();
    http.expectNone(r => r.url === URL);
    expect(cmp.error()).toContain('précéder');
  });

  it('affiche le message du serveur en cas d\'erreur', () => {
    const fixture = TestBed.createComponent(AgencyActivityReportComponent);
    fixture.detectChanges();
    http.expectOne(r => r.url === URL).flush({ message: 'La période ne peut pas dépasser 366 jours' }, { status: 400, statusText: 'Bad Request' });
    expect(fixture.componentInstance.error()).toBe('La période ne peut pas dépasser 366 jours');
  });

  it('le CSV reprend les indicateurs avec leurs libellés et la série journalière', () => {
    const csv = buildActivityReportCsv(rapport());
    expect(csv).toContain('"Taux de réalisation (%)";"66.7"');
    expect(csv).toContain('"Client absent";"1"');
    expect(csv).toContain('"Ménagers";"2"');
    expect(csv).toContain('"Note moyenne (sur 5)";""');
    expect(csv).toContain('"2026-12-02";"1";"0";"1"');
  });
});
