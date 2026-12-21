import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable, map } from 'rxjs';
import { environment } from '../../environments/environment';

/** T80 — sujets du formulaire de contact (identiques au backend, models/ContactMessage.js). */
export type ContactSubject = 'general' | 'technical' | 'billing' | 'partnership';
export type ContactStatus = 'nouveau' | 'traite';

export const CONTACT_SUBJECT_LABELS: Record<ContactSubject, string> = {
  general: 'Question générale',
  technical: 'Support technique',
  billing: 'Facturation',
  partnership: 'Partenariat',
};

export interface ContactMessageInput {
  firstName: string;
  lastName: string;
  email: string;
  subject: ContactSubject | '';
  message: string;
  /** Champ piège invisible : doit rester vide. */
  website?: string;
}

export interface ContactMessage {
  _id: string;
  firstName: string;
  lastName: string;
  email: string;
  subject: ContactSubject;
  message: string;
  status: ContactStatus;
  handledBy?: { firstName?: string; lastName?: string } | null;
  handledAt?: string | null;
  createdAt: string;
}

export interface ContactMessagePage {
  items: ContactMessage[];
  total: number;
  page: number;
  limit: number;
  nouveaux: number;
}

@Injectable({ providedIn: 'root' })
export class ContactMessageService {
  private readonly http = inject(HttpClient);
  private readonly base = `${environment.apiUrl}/contact`;

  send(data: ContactMessageInput): Observable<{ success: boolean; message: string }> {
    return this.http.post<{ success: boolean; message: string }>(this.base, data);
  }

  list(params: { status?: ContactStatus | ''; page?: number; limit?: number } = {}): Observable<ContactMessagePage> {
    let p = new HttpParams();
    if (params.status) p = p.set('status', params.status);
    if (params.page) p = p.set('page', params.page);
    if (params.limit) p = p.set('limit', params.limit);
    return this.http.get<{ success: boolean; data: ContactMessagePage }>(this.base, { params: p }).pipe(map((r) => r.data));
  }

  setStatus(id: string, status: ContactStatus): Observable<ContactMessage> {
    return this.http.patch<{ success: boolean; data: ContactMessage }>(`${this.base}/${id}/status`, { status }).pipe(map((r) => r.data));
  }
}
