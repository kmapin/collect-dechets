import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { environment } from '../../environments/environment';

/** T87 — état de suppression du compte renvoyé par GET /me/account-deletion. */
export interface AccountDeletionStatus {
  canDelete: boolean;
  blockers: string[];
}

export interface ConsentState {
  receiveOffers: boolean;
  acceptTerms: boolean;
  termsAcceptedAt: string | null;
  termsVersion: string | null;
}

/** Nom du fichier d'export, daté du jour. */
export function exportFileName(date = new Date()): string {
  return `mes-donnees-${date.toISOString().slice(0, 10)}.json`;
}

/**
 * T87 — données personnelles du titulaire connecté : export, consentements et
 * suppression du compte (anonymisation côté serveur).
 */
@Injectable({ providedIn: 'root' })
export class PersonalDataService {
  private readonly http = inject(HttpClient);
  private readonly base = environment.apiUrl;

  exportMyData(): Observable<unknown> {
    return this.http.get<{ data: unknown }>(`${this.base}/me/data-export`).pipe(map((r) => r.data));
  }

  getDeletionStatus(): Observable<AccountDeletionStatus> {
    return this.http
      .get<AccountDeletionStatus & { success: boolean }>(`${this.base}/me/account-deletion`)
      .pipe(map((r) => ({ canDelete: !!r.canDelete, blockers: r.blockers ?? [] })));
  }

  deleteMyAccount(password: string): Observable<void> {
    return this.http
      .request<unknown>('DELETE', `${this.base}/me`, { body: { password } })
      .pipe(map(() => undefined));
  }

  updateConsents(receiveOffers: boolean): Observable<ConsentState> {
    return this.http
      .put<{ consents: ConsentState }>(`${this.base}/me/consents`, { receiveOffers })
      .pipe(map((r) => r.consents));
  }

  acceptCurrentTerms(): Observable<ConsentState> {
    return this.http
      .post<{ terms: ConsentState }>(`${this.base}/me/terms/accept`, {})
      .pipe(map((r) => r.terms));
  }
}
