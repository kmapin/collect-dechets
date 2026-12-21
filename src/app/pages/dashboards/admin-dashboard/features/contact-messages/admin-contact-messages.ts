import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { AuthService } from '../../../../../services/auth.service';
import { NotificationService } from '../../../../../services/notification.service';
import { Breadcrumb, BreadcrumbItem } from '../../../../../shared/breadcrumb/breadcrumb';
import { dashboardLabelForRole, dashboardRouteForRole } from '../../../../../shared/notification-route.util';
import {
  CONTACT_SUBJECT_LABELS,
  ContactMessage,
  ContactMessageService,
  ContactStatus,
} from '../../../../../services/contact-message.service';

const PAGE_SIZE = 20;

/** T80 — messages reçus par le formulaire de contact public (/dashboard/admin/contact-messages). */
@Component({
  selector: 'app-admin-contact-messages',
  standalone: true,
  imports: [CommonModule, Breadcrumb],
  templateUrl: './admin-contact-messages.html',
  styleUrl: './admin-contact-messages.scss',
})
export class AdminContactMessages implements OnInit {
  private readonly service = inject(ContactMessageService);
  private readonly notifications = inject(NotificationService);
  private readonly authService = inject(AuthService);

  readonly subjectLabels = CONTACT_SUBJECT_LABELS;
  readonly filters: { value: ContactStatus | ''; label: string }[] = [
    { value: 'nouveau', label: 'À traiter' },
    { value: 'traite', label: 'Traités' },
    { value: '', label: 'Tous' },
  ];

  readonly items = signal<ContactMessage[]>([]);
  readonly total = signal(0);
  readonly nouveaux = signal(0);
  readonly page = signal(1);
  readonly status = signal<ContactStatus | ''>('nouveau');
  readonly loading = signal(true);
  readonly loadError = signal<string | null>(null);
  readonly expandedId = signal<string | null>(null);
  readonly updatingId = signal<string | null>(null);

  readonly breadcrumbItems: BreadcrumbItem[] = [
    { label: dashboardLabelForRole(this.authService.getCurrentUser()?.role), route: dashboardRouteForRole(this.authService.getCurrentUser()?.role), icon: 'home' },
    { label: 'Messages de contact' },
  ];

  ngOnInit(): void {
    this.load();
  }

  get pageCount(): number {
    return Math.max(1, Math.ceil(this.total() / PAGE_SIZE));
  }

  load(): void {
    this.loading.set(true);
    this.loadError.set(null);
    this.service.list({ status: this.status(), page: this.page(), limit: PAGE_SIZE }).subscribe({
      next: (data) => {
        this.items.set(data.items);
        this.total.set(data.total);
        this.nouveaux.set(data.nouveaux);
        this.loading.set(false);
      },
      error: (err: HttpErrorResponse) => {
        this.loadError.set(err?.error?.message || 'Impossible de charger les messages.');
        this.loading.set(false);
      },
    });
  }

  setFilter(status: ContactStatus | ''): void {
    this.status.set(status);
    this.page.set(1);
    this.load();
  }

  goTo(page: number): void {
    if (page < 1 || page > this.pageCount) return;
    this.page.set(page);
    this.load();
  }

  toggle(id: string): void {
    this.expandedId.set(this.expandedId() === id ? null : id);
  }

  setStatus(item: ContactMessage, status: ContactStatus): void {
    this.updatingId.set(item._id);
    this.service.setStatus(item._id, status).subscribe({
      next: () => {
        this.updatingId.set(null);
        this.notifications.showSuccess('Messages', status === 'traite' ? 'Message marqué comme traité.' : 'Message remis à traiter.');
        this.load();
      },
      error: (err: HttpErrorResponse) => {
        this.updatingId.set(null);
        this.notifications.showError('Messages', err?.error?.message || 'Modification impossible.');
      },
    });
  }

  replyLink(item: ContactMessage): string {
    const subject = encodeURIComponent(`Re : ${this.subjectLabels[item.subject] ?? 'votre message'}`);
    return `mailto:${item.email}?subject=${subject}`;
  }
}
