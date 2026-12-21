import { Component, Input, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { Router, RouterLink } from '@angular/router';
import {
  PersonalDataService,
  exportFileName,
} from '../../services/personal-data.service';
import { NotificationService } from '../../services/notification.service';

function errorMessage(err: unknown, fallback: string): string {
  if (err instanceof HttpErrorResponse) {
    return err.error?.error || err.error?.message || fallback;
  }
  return fallback;
}

/**
 * T87 — « Mes données personnelles » : export, consentement aux offres et
 * suppression du compte (anonymisation, pièces financières conservées).
 */
@Component({
  selector: 'app-personal-data-panel',
  standalone: true,
  imports: [FormsModule, RouterLink],
  templateUrl: './personal-data-panel.html',
  styleUrl: './personal-data-panel.css',
})
export class PersonalDataPanel {
  private readonly service = inject(PersonalDataService);
  private readonly notifications = inject(NotificationService);
  private readonly router = inject(Router);

  @Input() set receiveOffers(value: boolean | null | undefined) {
    this.offers.set(!!value);
  }
  @Input() termsAcceptedAt: string | Date | null = null;
  @Input() termsVersion: string | null = null;

  readonly offers = signal(false);
  readonly exporting = signal(false);
  readonly savingOffers = signal(false);
  readonly deletionOpen = signal(false);
  readonly checkingDeletion = signal(false);
  readonly deleting = signal(false);
  readonly blockers = signal<string[]>([]);
  readonly deletionError = signal('');

  password = '';
  confirmText = '';

  get canConfirmDeletion(): boolean {
    return !!this.password && this.confirmText.trim().toUpperCase() === 'SUPPRIMER'
      && this.blockers().length === 0 && !this.deleting();
  }

  exportData(): void {
    this.exporting.set(true);
    this.service.exportMyData().subscribe({
      next: (data) => {
        this.exporting.set(false);
        const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = exportFileName();
        a.click();
        URL.revokeObjectURL(url);
      },
      error: (err) => {
        this.exporting.set(false);
        this.notifications.showError('Export impossible', errorMessage(err, 'Réessayez plus tard.'));
      },
    });
  }

  toggleOffers(value: boolean): void {
    const previous = this.offers();
    this.offers.set(value);
    this.savingOffers.set(true);
    this.service.updateConsents(value).subscribe({
      next: (c) => {
        this.savingOffers.set(false);
        this.offers.set(c.receiveOffers);
      },
      error: (err) => {
        this.savingOffers.set(false);
        this.offers.set(previous);
        this.notifications.showError('Préférence non enregistrée', errorMessage(err, 'Réessayez plus tard.'));
      },
    });
  }

  openDeletion(): void {
    this.deletionOpen.set(true);
    this.password = '';
    this.confirmText = '';
    this.deletionError.set('');
    this.blockers.set([]);
    this.checkingDeletion.set(true);
    this.service.getDeletionStatus().subscribe({
      next: (s) => {
        this.checkingDeletion.set(false);
        this.blockers.set(s.blockers);
      },
      error: (err) => {
        this.checkingDeletion.set(false);
        this.deletionError.set(errorMessage(err, 'Impossible de vérifier votre compte.'));
      },
    });
  }

  closeDeletion(): void {
    this.deletionOpen.set(false);
    this.password = '';
    this.confirmText = '';
  }

  confirmDeletion(): void {
    if (!this.canConfirmDeletion) return;
    this.deleting.set(true);
    this.deletionError.set('');
    this.service.deleteMyAccount(this.password).subscribe({
      next: () => {
        this.deleting.set(false);
        this.notifications.showSuccess('Compte supprimé', 'Vos données personnelles ont été effacées.');
        // Le compte n'existe plus : session locale effacée sans appel serveur.
        localStorage.removeItem('currentUser');
        localStorage.removeItem('userRole');
        localStorage.removeItem('authWasteToken');
        this.router.navigateByUrl('/login');
      },
      error: (err) => {
        this.deleting.set(false);
        if (err instanceof HttpErrorResponse && Array.isArray(err.error?.blockers)) {
          this.blockers.set(err.error.blockers);
        }
        this.deletionError.set(errorMessage(err, 'La suppression a échoué.'));
      },
    });
  }
}
