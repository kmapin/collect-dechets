import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable, map } from 'rxjs';
import { environment } from '../../environments/environment';

/** Statuts identiques au backend (models/NewsletterSubscriber.js). */
export type NewsletterStatus = 'actif' | 'desinscrit';

/**
 * Texte de consentement affiché sous le champ d'inscription.
 * Le backend conserve sa propre copie (services/newsletter.js) : les garder identiques.
 */
export const NEWSLETTER_CONSENT_TEXT =
  "J'accepte de recevoir la lettre d'information ZéroDéchet+. Je peux me désinscrire à tout moment.";

export interface NewsletterSubscriber {
  _id: string;
  email: string;
  status: NewsletterStatus;
  source: string;
  consentAt: string;
  unsubscribedAt?: string | null;
  createdAt: string;
}

export interface NewsletterPage {
  items: NewsletterSubscriber[];
  total: number;
  page: number;
  limit: number;
  actifs: number;
  desinscrits: number;
}

@Injectable({ providedIn: 'root' })
export class NewsletterService {
  private readonly http = inject(HttpClient);
  private readonly base = `${environment.apiUrl}/newsletter`;

  /** `website` est un champ piège invisible : il doit rester vide. */
  subscribe(email: string, consent: boolean, website = ''): Observable<{ success: boolean; message: string }> {
    return this.http.post<{ success: boolean; message: string }>(this.base, { email, consent, website });
  }

  unsubscribe(token: string): Observable<{ success: boolean; message: string }> {
    return this.http.post<{ success: boolean; message: string }>(`${this.base}/unsubscribe`, { token });
  }

  list(params: { status?: NewsletterStatus | ''; q?: string; page?: number; limit?: number } = {}): Observable<NewsletterPage> {
    let p = new HttpParams();
    if (params.status) p = p.set('status', params.status);
    if (params.q) p = p.set('q', params.q);
    if (params.page) p = p.set('page', params.page);
    if (params.limit) p = p.set('limit', params.limit);
    return this.http.get<{ success: boolean; data: NewsletterPage }>(this.base, { params: p }).pipe(map((r) => r.data));
  }

  exportCsv(): Observable<Blob> {
    return this.http.get(`${this.base}/export`, { responseType: 'blob' });
  }

  remove(id: string): Observable<void> {
    return this.http.delete<unknown>(`${this.base}/${id}`).pipe(map(() => undefined));
  }
}
