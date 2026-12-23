import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { AdminContactMessages, dateRelative } from './admin-contact-messages';
import { ContactMessage, ContactMessageService } from '../../../../../services/contact-message.service';
import { AuthService } from '../../../../../services/auth.service';
import { NotificationService } from '../../../../../services/notification.service';

const msg = (over: Partial<ContactMessage> = {}): ContactMessage => ({
  _id: 'm1', firstName: 'Awa', lastName: 'O.', email: 'awa@example.com', subject: 'technical',
  message: 'Bug', status: 'nouveau', createdAt: '2026-12-20T10:00:00.000Z', ...over,
});

describe('AdminContactMessages (T80)', () => {
  let service: jasmine.SpyObj<ContactMessageService>;

  beforeEach(() => {
    service = jasmine.createSpyObj('ContactMessageService', ['list', 'setStatus']);
    service.list.and.returnValue(of({ items: [msg()], total: 1, page: 1, limit: 20, nouveaux: 1 }));
    TestBed.configureTestingModule({
      imports: [AdminContactMessages],
      providers: [
        provideRouter([]),
        { provide: ContactMessageService, useValue: service },
        { provide: AuthService, useValue: { getCurrentUser: () => ({ role: 'super_admin' }) } },
        { provide: NotificationService, useValue: jasmine.createSpyObj('N', ['showSuccess', 'showError']) },
      ],
    });
  });

  it('charge les messages à traiter par défaut et filtre', () => {
    const fixture = TestBed.createComponent(AdminContactMessages);
    fixture.detectChanges();
    expect(service.list).toHaveBeenCalledWith({ status: 'nouveau', page: 1, limit: 20 });
    expect(fixture.nativeElement.textContent).toContain('Support technique');

    fixture.componentInstance.setFilter('');
    expect(service.list.calls.mostRecent().args[0]).toEqual({ status: '', page: 1, limit: 20 });
  });

  it('marque un message comme traité et recharge la liste', () => {
    service.setStatus.and.returnValue(of(msg({ status: 'traite' })));
    const fixture = TestBed.createComponent(AdminContactMessages);
    fixture.detectChanges();
    const c = fixture.componentInstance;
    c.setStatus(c.items()[0], 'traite');
    expect(service.setStatus).toHaveBeenCalledWith('m1', 'traite');
    expect(service.list).toHaveBeenCalledTimes(2);
    expect(c.replyLink(c.items()[0])).toContain('mailto:awa@example.com');
  });

  it('ouvre et met en évidence le message ciblé par une notification (?message=)', () => {
    TestBed.overrideProvider(ActivatedRoute, { useValue: { queryParamMap: of(convertToParamMap({ message: 'm1' })) } });
    const fixture = TestBed.createComponent(AdminContactMessages);
    fixture.detectChanges();
    expect(service.list).toHaveBeenCalledWith({ status: '', page: 1, limit: 20 });
    expect(fixture.componentInstance.expandedId()).toBe('m1');
    const li: HTMLElement = fixture.nativeElement.querySelector('#contact-msg-m1');
    expect(li.classList).toContain('highlight');
    expect(li.textContent).toContain('Bug');
  });

  it('formate la date de réception de façon relative', () => {
    const now = new Date(2026, 11, 23, 15, 0);
    expect(dateRelative(new Date(2026, 11, 23, 14, 59, 40).toISOString(), now)).toBe("à l'instant");
    expect(dateRelative(new Date(2026, 11, 23, 14, 35).toISOString(), now)).toBe('il y a 25 min');
    expect(dateRelative(new Date(2026, 11, 23, 9, 0).toISOString(), now)).toBe('il y a 6 h');
    expect(dateRelative(new Date(2026, 11, 22, 23, 0).toISOString(), now)).toBe('hier');
    expect(dateRelative(new Date(2026, 10, 2).toISOString(), now)).toContain('nov');
    expect(dateRelative(new Date(2025, 10, 2).toISOString(), now)).toContain('2025');
    expect(dateRelative('pas une date', now)).toBe('');
  });
});
