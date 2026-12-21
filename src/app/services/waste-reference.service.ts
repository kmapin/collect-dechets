import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';

/** T78 — codes des types de collecte (identiques au backend, models/Dechet.js). */
export type WasteCode = 'menagers' | 'recyclables' | 'verts' | 'encombrants' | 'speciaux';

export const WASTE_CODES: { value: WasteCode; label: string }[] = [
  { value: 'menagers', label: 'Ménagers' },
  { value: 'recyclables', label: 'Recyclables' },
  { value: 'verts', label: 'Verts' },
  { value: 'encombrants', label: 'Encombrants' },
  { value: 'speciaux', label: 'Spéciaux' },
];

export function wasteCodeLabel(code: WasteCode | null | undefined): string {
  return WASTE_CODES.find((c) => c.value === code)?.label ?? '';
}

/** Fiche de consignes de tri, telle que renvoyée par /api/dechets. */
export interface WasteReference {
  _id: string;
  name: string;
  code: WasteCode | null;
  description?: string;
  icon?: string;
  color?: string;
  binColor?: string;
  frequency?: string;
  tips: string[];
  instructions: string[];
  acceptedItems: string[];
  rejectedItems: string[];
  order: number;
  active: boolean;
}

export type WasteReferenceInput = Omit<WasteReference, '_id'>;

@Injectable({ providedIn: 'root' })
export class WasteReferenceService {
  private readonly http = inject(HttpClient);
  private readonly base = `${environment.apiUrl}/dechets`;

  /** Page publique : fiches actives, triées par ordre. */
  listPublic(): Observable<WasteReference[]> {
    return this.http.get<WasteReference[]>(this.base);
  }

  /** Écran d'administration (super_admin) : toutes les fiches. */
  listAll(): Observable<WasteReference[]> {
    return this.http.get<WasteReference[]>(`${this.base}/admin/all`);
  }

  create(data: WasteReferenceInput): Observable<WasteReference> {
    return this.http.post<WasteReference>(`${this.base}/create`, data);
  }

  update(id: string, data: Partial<WasteReferenceInput>): Observable<WasteReference> {
    return this.http.put<WasteReference>(`${this.base}/update/${id}`, data);
  }

  remove(id: string): Observable<{ message: string }> {
    return this.http.delete<{ message: string }>(`${this.base}/delete/${id}`);
  }
}
