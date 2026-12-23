import { Component, EventEmitter, Input, OnChanges, Output, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { EmployeeAdministrationService } from '../employee-administration.service';
import { Employee, EmployeeMission, EmployeeMissionsResult, MissionStatus } from '../employee.model';
import { ScrollLockDirective } from '../../../../../../../shared/scroll-lock.directive';

export const MISSION_STATUS_META: Record<MissionStatus, { label: string; color: string }> = {
  planifie: { label: 'Planifiée', color: '#3b82f6' },
  en_cours: { label: 'En cours', color: '#f59e0b' },
  termine:  { label: 'Terminée', color: '#16a34a' },
  annule:   { label: 'Annulée', color: '#94a3b8' },
};

type Periode = 'tout' | '30j' | '90j' | 'perso';

/** Date locale au format AAAA-MM-JJ (jamais toISOString : décalage UTC). */
export function toInputDate(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/**
 * Missions (plannings de collecte) auxquelles un employé a participé : celles de ses
 * équipes pendant qu'il en faisait partie, et celles où il a validé des collectes.
 */
@Component({
  selector: 'app-employee-missions',
  standalone: true,
  imports: [CommonModule, FormsModule, ScrollLockDirective],
  templateUrl: './employee-missions.html',
  styleUrl: './employee-missions.scss',
})
export class EmployeeMissions implements OnChanges {
  private readonly service = inject(EmployeeAdministrationService);
  private readonly router = inject(Router);

  @Input({ required: true }) employee!: Employee;
  @Output() fermer = new EventEmitter<void>();

  readonly statusMeta = MISSION_STATUS_META;
  readonly statusKeys = Object.keys(MISSION_STATUS_META) as MissionStatus[];

  readonly loading = signal(false);
  readonly error = signal<string | null>(null);
  readonly result = signal<EmployeeMissionsResult | null>(null);

  statut: MissionStatus | '' = '';
  periode: Periode = 'tout';
  from = '';
  to = '';
  page = 1;
  readonly limit = 10;

  ngOnChanges(): void {
    if (this.employee) this.charger(1);
  }

  get nomComplet(): string {
    return `${this.employee.firstName ?? ''} ${this.employee.lastName ?? ''}`.trim();
  }

  get initiales(): string {
    return ((this.employee.firstName?.[0] ?? '') + (this.employee.lastName?.[0] ?? '')).toUpperCase() || '?';
  }

  choisirStatut(s: MissionStatus | ''): void {
    this.statut = s;
    this.charger(1);
  }

  choisirPeriode(p: Periode): void {
    this.periode = p;
    if (p === 'tout') { this.from = ''; this.to = ''; }
    if (p === '30j' || p === '90j') {
      const fin = new Date();
      const debut = new Date();
      debut.setDate(debut.getDate() - (p === '30j' ? 30 : 90));
      this.from = toInputDate(debut);
      this.to = toInputDate(fin);
    }
    if (p !== 'perso') this.charger(1);
  }

  datesModifiees(): void {
    this.periode = 'perso';
    if (this.from && this.to && this.from > this.to) {
      this.error.set('La date de début doit précéder la date de fin.');
      return;
    }
    this.charger(1);
  }

  charger(page: number): void {
    this.page = page;
    this.loading.set(true);
    this.error.set(null);
    this.service.missions(this.employee._id, {
      from: this.from || undefined, to: this.to || undefined, status: this.statut, page, limit: this.limit,
    }).subscribe({
      next: (r) => { this.result.set(r); this.loading.set(false); },
      error: (err: unknown) => {
        this.loading.set(false);
        const message = err instanceof HttpErrorResponse ? (err.error?.error?.message || err.error?.message) : null;
        this.error.set(message || 'Impossible de charger les missions.');
      },
    });
  }

  progression(m: EmployeeMission): number {
    return m.collectes.total ? Math.round((m.collectes.collected / m.collectes.total) * 100) : 0;
  }

  horaires(m: EmployeeMission): string {
    if (m.startTime && m.endTime) return `${m.startTime} – ${m.endTime}`;
    return m.startTime ? `à partir de ${m.startTime}` : 'Journée';
  }

  ouvrir(m: EmployeeMission): void {
    this.fermer.emit();
    this.router.navigate(['/planning/detail', m.planningId]);
  }
}
