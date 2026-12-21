import { Component, EventEmitter, Input, OnInit, Output, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import {
  AUDIT_STATUS_LABELS,
  AgencyAuditRecord,
  AgencyAuditService,
} from '../../services/agency-audit.service';

const isoDay = (d: Date) => d.toISOString().slice(0, 10);

/**
 * T73 — panneau d'audit d'une agence : lancement (période, commentaire), résultat
 * détaillé par contrôle et historique des audits précédents.
 */
@Component({
  selector: 'app-agency-audit-panel',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './agency-audit-panel.html',
  styleUrl: './agency-audit-panel.scss',
})
export class AgencyAuditPanel implements OnInit {
  private readonly service = inject(AgencyAuditService);

  @Input({ required: true }) agencyId!: string;
  @Input() agencyName = '';
  /** false : consultation seule (manager de l'agence). */
  @Input() canRun = true;
  @Output() closed = new EventEmitter<void>();
  @Output() audited = new EventEmitter<AgencyAuditRecord>();

  readonly statusLabels = AUDIT_STATUS_LABELS;

  from = isoDay(new Date(Date.now() - 30 * 86_400_000));
  to = isoDay(new Date(Date.now() - 86_400_000));
  comment = '';

  readonly running = signal(false);
  readonly error = signal<string | null>(null);
  readonly current = signal<AgencyAuditRecord | null>(null);
  readonly history = signal<AgencyAuditRecord[]>([]);
  readonly loadingHistory = signal(true);

  ngOnInit(): void {
    this.loadHistory();
  }

  loadHistory(): void {
    this.loadingHistory.set(true);
    this.service.history(this.agencyId).subscribe({
      next: (list) => {
        this.history.set(list);
        if (!this.current() && list.length) this.current.set(list[0]);
        this.loadingHistory.set(false);
      },
      error: () => this.loadingHistory.set(false),
    });
  }

  run(): void {
    if (this.running()) return;
    this.running.set(true);
    this.error.set(null);
    this.service.run(this.agencyId, { from: this.from || undefined, to: this.to || undefined, comment: this.comment.trim() || undefined }).subscribe({
      next: (audit) => {
        this.running.set(false);
        this.current.set(audit);
        this.history.update((list) => [audit, ...list]);
        this.comment = '';
        this.audited.emit(audit);
      },
      error: (err: HttpErrorResponse) => {
        this.running.set(false);
        this.error.set(err?.error?.message || "L'audit n'a pas pu être réalisé.");
      },
    });
  }

  select(audit: AgencyAuditRecord): void {
    this.current.set(audit);
  }

  scoreClass(score: number | null | undefined): string {
    if (score === null || score === undefined) return 'score-na';
    return score >= 80 ? 'score-ok' : score >= 50 ? 'score-warning' : 'score-fail';
  }

  auditorName(audit: AgencyAuditRecord): string {
    const a = audit.auditedBy;
    if (!a || typeof a === 'string') return '';
    return [a.firstName, a.lastName].filter(Boolean).join(' ');
  }

  /** La période est stockée [début, fin[ : on affiche le dernier jour inclus. */
  lastDay(audit: AgencyAuditRecord): Date {
    return new Date(new Date(audit.periodEnd).getTime() - 86_400_000);
  }
}
