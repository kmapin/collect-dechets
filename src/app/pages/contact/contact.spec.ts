import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { Contact } from './contact';
import { ContactMessageService } from '../../services/contact-message.service';
import { AuthService } from '../../services/auth.service';

describe('Contact (T80)', () => {
  let service: jasmine.SpyObj<ContactMessageService>;
  let currentUser: any;
  let query: Record<string, string>;

  beforeEach(() => {
    service = jasmine.createSpyObj('ContactMessageService', ['send']);
    currentUser = null;
    query = {};
    TestBed.configureTestingModule({
      imports: [Contact],
      providers: [
        provideRouter([]),
        { provide: ContactMessageService, useValue: service },
        { provide: AuthService, useValue: { getCurrentUser: () => currentUser } },
        { provide: ActivatedRoute, useFactory: () => ({ snapshot: { queryParamMap: convertToParamMap(query) } }) },
      ],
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

  it('pré-remplit nom et e-mail de l’utilisateur connecté et le sujet passé en lien', () => {
    currentUser = { firstName: 'Awa', lastName: 'Ouédraogo', email: 'awa@example.com' };
    query = { subject: 'partnership' };
    const fixture = TestBed.createComponent(Contact);
    fixture.detectChanges();
    const c = fixture.componentInstance;
    expect(c.formData).toEqual(jasmine.objectContaining({
      firstName: 'Awa', lastName: 'Ouédraogo', email: 'awa@example.com', subject: 'partnership',
    }));
  });

  it('ignore un sujet inconnu et bloque l’envoi d’un formulaire incomplet', async () => {
    query = { subject: 'pirate' };
    const fixture = TestBed.createComponent(Contact);
    fixture.detectChanges();
    await fixture.whenStable();
    const c = fixture.componentInstance;
    expect(c.formData.subject).toBe('');
    const form: HTMLFormElement = fixture.nativeElement.querySelector('form');
    form.dispatchEvent(new Event('submit'));
    fixture.detectChanges();
    expect(service.send).not.toHaveBeenCalled();
    expect(fixture.nativeElement.textContent).toContain('Choisissez le sujet de votre message.');
  });
});
