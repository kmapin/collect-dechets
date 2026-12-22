import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, map } from 'rxjs';
import { environment } from '../../environments/environment';

export interface LatLngPoint { lat: number; lng: number; }

/** T12 — zone de couverture dessinée sur la carte. */
export interface DrawnZone {
  name: string;
  points: LatLngPoint[];
}

@Injectable({ providedIn: 'root' })
export class AgencyDrawnZonesService {
  private readonly http = inject(HttpClient);
  private readonly api = environment.apiUrl;

  list(agencyId: string): Observable<DrawnZone[]> {
    return this.http
      .get<{ success: boolean; data: DrawnZone[] }>(`${this.api}/agencies/${agencyId}/drawn-zones`)
      .pipe(map(r => (r?.data ?? []).map(z => ({ name: z.name, points: z.points ?? [] }))));
  }

  /** Remplace toute la liste ; renvoie les zones enregistrées et le nombre de lieux recalculés. */
  save(agencyId: string, zones: DrawnZone[]): Observable<{ zones: DrawnZone[]; coverageRecomputed: number }> {
    return this.http
      .put<{ success: boolean; data: { zones: DrawnZone[]; coverageRecomputed: number } }>(
        `${this.api}/agencies/${agencyId}/drawn-zones`, { zones })
      .pipe(map(r => ({
        zones: (r?.data?.zones ?? []).map(z => ({ name: z.name, points: z.points ?? [] })),
        coverageRecomputed: r?.data?.coverageRecomputed ?? 0,
      })));
  }
}
