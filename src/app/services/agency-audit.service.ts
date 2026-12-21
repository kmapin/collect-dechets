import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable, map } from 'rxjs';
import { environment } from '../../environments/environment';

/** T73 — audit de conformité d'une agence (voir backend services/agencyAudit.js). */
export type AuditCheckStatus = 'ok' | 'warning' | 'fail' | 'na';

export interface AuditCheck {
  code: string;
  label: string;
  status: AuditCheckStatus;
  value: number | string | boolean | null;
  target: string | null;
  detail: string | null;
  weight: number;
}

export interface AgencyAuditRecord {
  _id: string;
  agencyId: string;
  auditedBy?: { firstName?: string; lastName?: string; role?: string } | string;
  periodStart: string;
  periodEnd: string;
  score: number | null;
  checks: AuditCheck[];
  comment: string | null;
  createdAt: string;
}

export interface LatestAudit {
  auditId: string;
  score: number | null;
  createdAt: string;
}

export const AUDIT_STATUS_LABELS: Record<AuditCheckStatus, string> = {
  ok: 'Conforme',
  warning: 'À surveiller',
  fail: 'Non conforme',
  na: 'Sans objet',
};

@Injectable({ providedIn: 'root' })
export class AgencyAuditService {
  private readonly http = inject(HttpClient);
  private readonly base = `${environment.apiUrl}/agency-audits`;

  run(agencyId: string, body: { from?: string; to?: string; comment?: string }): Observable<AgencyAuditRecord> {
    return this.http.post<{ success: boolean; data: AgencyAuditRecord }>(`${this.base}/${agencyId}`, body).pipe(map((r) => r.data));
  }

  history(agencyId: string, limit = 10): Observable<AgencyAuditRecord[]> {
    return this.http
      .get<{ success: boolean; data: AgencyAuditRecord[] }>(`${this.base}/${agencyId}`, { params: new HttpParams().set('limit', limit) })
      .pipe(map((r) => r.data ?? []));
  }

  latest(): Observable<Record<string, LatestAudit>> {
    return this.http.get<{ success: boolean; data: Record<string, LatestAudit> }>(`${this.base}/latest`).pipe(map((r) => r.data ?? {}));
  }
}
