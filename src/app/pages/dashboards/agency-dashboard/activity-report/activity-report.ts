import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpClient, HttpParams } from '@angular/common/http';
import { environment } from '../../../../../environments/environment';

/** T76 — réponse de GET /api/agency-reports/activity. */
export interface AgencyActivityReport {
  agencyId: string;
  periode: { from: string; to: string; jours: number };
  collectes: {
    total: number; realisees: number; manquees: number; annulees: number; enAttente: number;
    tauxRealisation: number | null;
    motifsEchec: Record<string, number>;
    parTypeDechet: Record<string, number>;
    evolution: { date: string; prevues: number; realisees: number; manquees: number }[];
  };
  plannings: { total: number; parStatut: Record<string, number> };
  signalements: {
    recus: number; parStatut: Record<string, number>; parType: Record<string, number>;
    resolusSurPeriode: number; delaiMoyenResolutionHeures: number | null;
  };
  demandesExpress: { total: number; parStatut: Record<string, number> };
  avis: { nombre: number; noteMoyenne: number | null };
  contrats: { nouveaux: number; actifs: number };
}

export const REPORT_LABELS: Record<string, Record<string, string>> = {
  motifs: {
    CLIENT_ABSENT: 'Client absent', ACCESS_IMPOSSIBLE: 'Accès impossible', CONTAINER_ABSENT: 'Bac absent',
    VEHICLE_PROBLEM: 'Problème de véhicule', WEATHER: 'Météo', OTHER: 'Autre', non_renseigne: 'Non renseigné',
  },
  dechets: {
    menagers: 'Ménagers', recyclables: 'Recyclables', verts: 'Déchets verts', encombrants: 'Encombrants', speciaux: 'Spéciaux',
  },
  plannings: {
    brouillon: 'Brouillon', planifie: 'Planifié', en_cours: 'En cours', termine: 'Terminé', annule: 'Annulé',
  },
  signalements: { open: 'Ouvert', in_progress: 'En cours', resolved: 'Résolu' },
  typesSignalement: {
    missed_collection: 'Collecte manquée', compliance_issue: 'Non-conformité', complaint: 'Réclamation',
    technical_issue: 'Problème technique', other: 'Autre', non_renseigne: 'Non renseigné',
  },
  demandes: { pending: 'En attente', accepted: 'Acceptée', rejected: 'Refusée', cancelled: 'Annulée' },
};

type Periode = '7' | '30' | '90' | 'custom';

interface ChartBucket {
  key: string; from: string; to: string;
  prevues: number; realisees: number; manquees: number;
}

const isoDay = (d: Date) => d.toISOString().slice(0, 10);

/** Clé technique sans libellé connu → texte lisible (« non_renseigne » → « Non renseigne »). */
const humanize = (k: string) => {
  const s = k.replace(/_/g, ' ').trim();
  return s.charAt(0).toUpperCase() + s.slice(1);
};

@Component({
  selector: 'app-agency-activity-report',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './activity-report.html',
  styleUrl: './activity-report.scss',
})
export class AgencyActivityReportComponent implements OnInit {
  private http = inject(HttpClient);

  readonly labels = REPORT_LABELS;
  periode = signal<Periode>('30');
  from = signal('');
  to = signal('');
  report = signal<AgencyActivityReport | null>(null);
  loading = signal(false);
  error = signal<string | null>(null);

  /** Granularité du graphique selon la longueur de la période, pour garder un
   *  nombre de barres lisible (≤ ~45) : jour, puis semaine, puis mois. */
  chartGranularity = computed<'jour' | 'semaine' | 'mois'>(() => {
    const n = this.report()?.collectes.evolution.length ?? 0;
    return n <= 45 ? 'jour' : n <= 210 ? 'semaine' : 'mois';
  });

  /** Barres du graphique : l'évolution quotidienne regroupée selon la granularité. */
  chartBuckets = computed<ChartBucket[]>(() => {
    const evo = this.report()?.collectes.evolution ?? [];
    const gran = this.chartGranularity();
    const buckets: ChartBucket[] = [];
    evo.forEach((e, i) => {
      const key = gran === 'jour' ? e.date
        : gran === 'semaine' ? String(Math.floor(i / 7))
        : e.date.slice(0, 7);
      let b = buckets[buckets.length - 1];
      if (!b || b.key !== key) {
        b = { key, from: e.date, to: e.date, prevues: 0, realisees: 0, manquees: 0 };
        buckets.push(b);
      }
      b.to = e.date;
      b.prevues += e.prevues;
      b.realisees += e.realisees;
      b.manquees += e.manquees;
    });
    return buckets;
  });

  /** Hauteur maximale du graphique : la barre la plus chargée occupe toute la hauteur. */
  maxParJour = computed(() => Math.max(1, ...this.chartBuckets().map(b => b.prevues)));

  ngOnInit(): void {
    this.setPeriode('30');
  }

  setPeriode(p: Periode): void {
    this.periode.set(p);
    if (p === 'custom') return;
    const to = new Date();
    const from = new Date(to.getTime() - (Number(p) - 1) * 86400000);
    this.from.set(isoDay(from));
    this.to.set(isoDay(to));
    this.load();
  }

  load(): void {
    if (!this.from() || !this.to()) return;
    if (this.from() > this.to()) {
      this.error.set('La date de début doit précéder la date de fin.');
      return;
    }
    this.loading.set(true);
    this.error.set(null);
    const params = new HttpParams().set('from', this.from()).set('to', this.to());
    this.http.get<{ success: boolean; data: AgencyActivityReport }>(
      `${environment.apiUrl}/agency-reports/activity`, { params }
    ).subscribe({
      next: res => {
        this.report.set(res.data);
        this.loading.set(false);
      },
      error: err => {
        this.loading.set(false);
        this.error.set(err?.error?.message ?? 'Impossible de charger le rapport d\'activité.');
      },
    });
  }

  /** Graduations de l'axe Y : max, moitié, 0. */
  yTicks = computed(() => {
    const max = this.maxParJour();
    const mid = Math.round(max / 2);
    return mid > 0 && mid < max ? [max, mid, 0] : [max, 0];
  });

  /** N'affiche qu'environ 8 dates sous le graphique (toujours la dernière). */
  showXLabel(index: number, total: number): boolean {
    const step = Math.max(1, Math.ceil(total / 8));
    return index % step === 0 || index === total - 1;
  }

  /** Lignes triées (plus grand nombre d'abord) d'un comptage, avec libellés
   *  et part du total (pour la barre de proportion). */
  entries(counts: Record<string, number> | undefined, dict: Record<string, string>): { label: string; count: number; pct: number }[] {
    const rows = Object.entries(counts ?? {}).map(([k, count]) => ({ label: dict[k] ?? humanize(k), count }));
    const total = rows.reduce((s, r) => s + r.count, 0) || 1;
    return rows
      .map(r => ({ ...r, pct: Math.round((r.count / total) * 100) }))
      .sort((a, b) => b.count - a.count);
  }

  barHeight(value: number): number {
    return Math.round((value / this.maxParJour()) * 100);
  }

  /** Export CSV (séparateur « ; », lisible directement dans Excel). */
  exportCsv(): void {
    const r = this.report();
    if (!r) return;
    const csv = buildActivityReportCsv(r);
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `rapport-activite-${r.periode.from}_${r.periode.to}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  }
}

/** Contenu CSV du rapport (fonction pure, testée). */
export function buildActivityReportCsv(r: AgencyActivityReport): string {
  const L = REPORT_LABELS;
  const cell = (v: string | number | null) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const lines: string[] = [];
  const section = (title: string, headers: string[], rows: (string | number | null)[][]) => {
    lines.push(cell(title));
    lines.push(headers.map(cell).join(';'));
    rows.forEach(row => lines.push(row.map(cell).join(';')));
    lines.push('');
  };
  const pairs = (counts: Record<string, number>, dict: Record<string, string>) =>
    Object.entries(counts).map(([k, n]) => [dict[k] ?? k, n]);

  section(`Rapport d'activité du ${r.periode.from} au ${r.periode.to}`, ['Indicateur', 'Valeur'], [
    ['Collectes prévues', r.collectes.total],
    ['Collectes réalisées', r.collectes.realisees],
    ['Collectes manquées', r.collectes.manquees],
    ['Collectes annulées', r.collectes.annulees],
    ['Collectes encore prévues', r.collectes.enAttente],
    ['Taux de réalisation (%)', r.collectes.tauxRealisation],
    ['Plannings', r.plannings.total],
    ['Signalements reçus', r.signalements.recus],
    ['Signalements résolus', r.signalements.resolusSurPeriode],
    ['Délai moyen de résolution (h)', r.signalements.delaiMoyenResolutionHeures],
    ['Demandes express', r.demandesExpress.total],
    ['Avis clients', r.avis.nombre],
    ['Note moyenne (sur 5)', r.avis.noteMoyenne],
    ['Nouveaux contrats', r.contrats.nouveaux],
    ['Contrats actifs (à ce jour)', r.contrats.actifs],
  ]);
  section('Motifs des collectes manquées', ['Motif', 'Nombre'], pairs(r.collectes.motifsEchec, L['motifs']));
  section('Collectes réalisées par type de déchets', ['Type', 'Nombre'], pairs(r.collectes.parTypeDechet, L['dechets']));
  section('Plannings par statut', ['Statut', 'Nombre'], pairs(r.plannings.parStatut, L['plannings']));
  section('Signalements par type', ['Type', 'Nombre'], pairs(r.signalements.parType, L['typesSignalement']));
  section('Demandes express par statut', ['Statut', 'Nombre'], pairs(r.demandesExpress.parStatut, L['demandes']));
  section('Collectes par jour', ['Date', 'Prévues', 'Réalisées', 'Manquées'],
    r.collectes.evolution.map(e => [e.date, e.prevues, e.realisees, e.manquees]));
  return lines.join('\n');
}
