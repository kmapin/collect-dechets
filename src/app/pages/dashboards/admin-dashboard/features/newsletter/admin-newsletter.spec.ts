import { TestBed, fakeAsync, tick } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { AdminNewsletter } from './admin-newsletter';
import { NewsletterService, NewsletterSubscriber } from '../../../../../services/newsletter.service';
import { AuthService } from '../../../../../services/auth.service';
import { NotificationService } from '../../../../../services/notification.service';
import { ConfirmDialogService } from '../../../../../services/confirm-dialog.service';

const sub = (over: Partial<NewsletterSubscriber> = {}): NewsletterSubscriber => ({
  _id: 's1', email: 'awa@example.com', status: 'actif', source: 'footer',
  consentAt: '2026-12-20T10:00:00.000Z', createdAt: '2026-12-20T10:00:00.000Z', ...over,
});

describe('AdminNewsletter', () => {
  let service: jasmine.SpyObj<NewsletterService>;
  let confirm: jasmine.SpyObj<ConfirmDialogService>;

  beforeEach(() => {
    service = jasmine.createSpyObj('NewsletterService', ['list', 'exportCsv', 'remove']);
    service.list.and.returnValue(of({ items: [sub()], total: 1, page: 1, limit: 20, actifs: 1, desinscrits: 0 }));
    confirm = jasmine.createSpyObj('ConfirmDialogService', ['confirm']);
    TestBed.configureTestingModule({
      imports: [AdminNewsletter],
      providers: [
        provideRouter([]),
        { provide: NewsletterService, useValue: service },
        { provide: ConfirmDialogService, useValue: confirm },
        { provide: AuthService, useValue: { getCurrentUser: () => ({ role: 'super_admin' }) } },
        { provide: NotificationService, useValue: jasmine.createSpyObj('N', ['showSuccess', 'showError']) },
      ],
    });
  });

  it('affiche les abonnés actifs par défaut, filtre et recherche', fakeAsync(() => {
    const fixture = TestBed.createComponent(AdminNewsletter);
    fixture.detectChanges();
    expect(service.list).toHaveBeenCalledWith({ status: 'actif', q: '', page: 1, limit: 20 });
    expect(fixture.nativeElement.textContent).toContain('awa@example.com');

    fixture.componentInstance.setFilter('desinscrit');
    expect(service.list.calls.mostRecent().args[0]).toEqual({ status: 'desinscrit', q: '', page: 1, limit: 20 });

    fixture.componentInstance.onSearch('  awa ');
    tick(300);
    expect(service.list.calls.mostRecent().args[0]).toEqual({ status: 'desinscrit', q: 'awa', page: 1, limit: 20 });
  }));

  it('ne supprime qu’après confirmation', async () => {
    service.remove.and.returnValue(of(undefined));
    const fixture = TestBed.createComponent(AdminNewsletter);
    fixture.detectChanges();
    const c = fixture.componentInstance;

    confirm.confirm.and.resolveTo(false);
    await c.remove(c.items()[0]);
    expect(service.remove).not.toHaveBeenCalled();

    confirm.confirm.and.resolveTo(true);
    await c.remove(c.items()[0]);
    expect(service.remove).toHaveBeenCalledWith('s1');
    expect(service.list).toHaveBeenCalledTimes(2);
  });
});
