import { Component, DestroyRef, OnInit, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Subject, debounceTime, distinctUntilChanged } from 'rxjs';
import { AuthService } from '../../../../../services/auth.service';
import { NotificationService } from '../../../../../services/notification.service';
import { ConfirmDialogService } from '../../../../../services/confirm-dialog.service';
import { Breadcrumb, BreadcrumbItem } from '../../../../../shared/breadcrumb/breadcrumb';
import { PageHeroComponent } from '../../../../../shared/page-hero/page-hero';
import { dashboardLabelForRole, dashboardRouteForRole } from '../../../../../shared/notification-route.util';
import { NewsletterService, NewsletterStatus, NewsletterSubscriber } from '../../../../../services/newsletter.service';

const PAGE_SIZE = 20;

/** Inscrits à la lettre d'information (/dashboard/admin/newsletter). L'envoi se fait hors de l'application, par export CSV. */
@Component({
  selector: 'app-admin-newsletter',
  standalone: true,
  imports: [DatePipe, Breadcrumb, PageHeroComponent],
  templateUrl: './admin-newsletter.html',
  styleUrl: './admin-newsletter.scss',
})
export class AdminNewsletter implements OnInit {
  private readonly service = inject(NewsletterService);
  private readonly notifications = inject(NotificationService);
  private readonly confirmDialog = inject(ConfirmDialogService);
  private readonly authService = inject(AuthService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly search$ = new Subject<string>();

  readonly filters: { value: NewsletterStatus | ''; label: string }[] = [
    { value: 'actif', label: 'Abonnés' },
    { value: 'desinscrit', label: 'Désinscrits' },
    { value: '', label: 'Tous' },
  ];

  readonly items = signal<NewsletterSubscriber[]>([]);
  readonly total = signal(0);
  readonly actifs = signal(0);
  readonly desinscrits = signal(0);
  readonly page = signal(1);
  readonly status = signal<NewsletterStatus | ''>('actif');
  readonly query = signal('');
  readonly loading = signal(true);
  readonly loadError = signal<string | null>(null);
  readonly exporting = signal(false);
  readonly deletingId = signal<string | null>(null);

  readonly breadcrumbItems: BreadcrumbItem[] = [
    { label: dashboardLabelForRole(this.authService.getCurrentUser()?.role), route: dashboardRouteForRole(this.authService.getCurrentUser()?.role), icon: 'home' },
    { label: 'Newsletter' },
  ];

  ngOnInit(): void {
    this.search$.pipe(debounceTime(300), distinctUntilChanged(), takeUntilDestroyed(this.destroyRef)).subscribe((q) => {
      this.query.set(q);
      this.page.set(1);
      this.load();
    });
    this.load();
  }

  get pageCount(): number {
    return Math.max(1, Math.ceil(this.total() / PAGE_SIZE));
  }

  get rangeStart(): number {
    return this.total() ? (this.page() - 1) * PAGE_SIZE + 1 : 0;
  }

  get rangeEnd(): number {
    return Math.min(this.page() * PAGE_SIZE, this.total());
  }

  load(): void {
    this.loading.set(true);
    this.loadError.set(null);
    this.service.list({ status: this.status(), q: this.query(), page: this.page(), limit: PAGE_SIZE }).subscribe({
      next: (data) => {
        this.items.set(data.items);
        this.total.set(data.total);
        this.actifs.set(data.actifs);
        this.desinscrits.set(data.desinscrits);
        this.loading.set(false);
      },
      error: (err: HttpErrorResponse) => {
        this.loadError.set(err?.error?.message || 'Impossible de charger les inscrits.');
        this.loading.set(false);
      },
    });
  }

  onSearch(value: string): void {
    this.search$.next(value.trim());
  }

  clearSearch(input: HTMLInputElement): void {
    input.value = '';
    this.search$.next('');
    input.focus();
  }

  setFilter(status: NewsletterStatus | ''): void {
    this.status.set(status);
    this.page.set(1);
    this.load();
  }

  goTo(page: number): void {
    if (page < 1 || page > this.pageCount) return;
    this.page.set(page);
    this.load();
  }

  exportCsv(): void {
    this.exporting.set(true);
    this.service.exportCsv().subscribe({
      next: (blob) => {
        this.exporting.set(false);
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `newsletter-${new Date().toISOString().slice(0, 10)}.csv`;
        a.click();
        URL.revokeObjectURL(url);
      },
      error: () => {
        this.exporting.set(false);
        this.notifications.showError('Newsletter', "L'export n'a pas pu être généré.");
      },
    });
  }

  async remove(item: NewsletterSubscriber): Promise<void> {
    const ok = await this.confirmDialog.confirm({
      title: "Supprimer l'inscrit",
      message: `Supprimer définitivement « ${item.email} » et la preuve de son consentement ? À utiliser pour une demande d'effacement.`,
      confirmLabel: 'Supprimer',
      variant: 'danger',
    });
    if (!ok) return;
    this.deletingId.set(item._id);
    this.service.remove(item._id).subscribe({
      next: () => {
        this.deletingId.set(null);
        this.notifications.showSuccess('Newsletter', 'Inscrit supprimé.');
        if (this.items().length === 1 && this.page() > 1) this.page.update((p) => p - 1);
        this.load();
      },
      error: (err: HttpErrorResponse) => {
        this.deletingId.set(null);
        this.notifications.showError('Newsletter', err?.error?.message || 'Suppression impossible.');
      },
    });
  }
}
