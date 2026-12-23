import { Component, DestroyRef, OnInit, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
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
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);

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
  /** Message ouvert depuis une notification (?message=<id>) : déplié et mis en évidence. */
  readonly highlightId = signal<string | null>(null);

  readonly breadcrumbItems: BreadcrumbItem[] = [
    { label: dashboardLabelForRole(this.authService.getCurrentUser()?.role), route: dashboardRouteForRole(this.authService.getCurrentUser()?.role), icon: 'home' },
    { label: 'Messages de contact' },
  ];

  ngOnInit(): void {
    // Relu à chaque changement : un clic sur une autre notification alors que la page
    // est déjà ouverte doit aussi ouvrir le bon message.
    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      const id = params.get('message');
      if (id) {
        // « Tous » : le message peut déjà avoir été traité par un autre administrateur.
        this.status.set('');
        this.page.set(1);
        this.expandedId.set(id);
      }
      this.highlightId.set(id);
      this.load();
    });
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
        this.scrollToHighlight();
      },
      error: (err: HttpErrorResponse) => {
        this.loadError.set(err?.error?.message || 'Impossible de charger les messages.');
        this.loading.set(false);
      },
    });
  }

  private scrollToHighlight(): void {
    const id = this.highlightId();
    if (!id || !this.items().some((m) => m._id === id)) return;
    setTimeout(() => document.getElementById('contact-msg-' + id)?.scrollIntoView({ behavior: 'smooth', block: 'center' }));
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
