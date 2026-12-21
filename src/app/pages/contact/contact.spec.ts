import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { Contact } from './contact';
import { ContactMessageService } from '../../services/contact-message.service';

describe('Contact (T80)', () => {
  let service: jasmine.SpyObj<ContactMessageService>;

  beforeEach(() => {
    service = jasmine.createSpyObj('ContactMessageService', ['send']);
    TestBed.configureTestingModule({
      imports: [Contact],
      providers: [provideRouter([]), { provide: ContactMessageService, useValue: service }],
    });
  });

  const remplir = (c: Contact) => {
    c.formData = { firstName: 'Awa', lastName: 'O.', email: 'awa@example.com', subject: 'billing', message: 'Bonjour', website: '' };
  };

  it('envoie le message au serveur puis affiche la confirmation', () => {
    service.send.and.returnValue(of({ success: true, message: 'ok' }));
    const fixture = TestBed.createComponent(Contact);
    const c = fixture.componentInstance;
    remplir(c);
    c.onSubmit();
    expect(service.send).toHaveBeenCalledWith(jasmine.objectContaining({ email: 'awa@example.com', subject: 'billing' }));
    expect(c.sent()).toBe(true);
    expect(c.formData.message).toBe('');
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Message envoyé');
  });

  it("affiche le message d'erreur du serveur (ex. limite atteinte)", () => {
    service.send.and.returnValue(throwError(() => ({ status: 429, error: { message: 'Trop de messages envoyés.' } })));
    const c = TestBed.createComponent(Contact).componentInstance;
    remplir(c);
    c.onSubmit();
    expect(c.sent()).toBe(false);
    expect(c.error()).toBe('Trop de messages envoyés.');
    expect(c.formData.message).toBe('Bonjour');
  });
});
