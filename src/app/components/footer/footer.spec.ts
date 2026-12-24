import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { NgForm } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { of, throwError } from 'rxjs';
import { Footer } from './footer';
import { NewsletterService } from '../../services/newsletter.service';

describe('Footer — newsletter', () => {
  let service: jasmine.SpyObj<NewsletterService>;
  const form = { resetForm: jasmine.createSpy('resetForm') } as unknown as NgForm;

  beforeEach(() => {
    service = jasmine.createSpyObj('NewsletterService', ['subscribe']);
    TestBed.configureTestingModule({
      imports: [Footer],
      providers: [provideRouter([]), { provide: NewsletterService, useValue: service }],
    });
  });

  it('refuse une adresse invalide ou sans consentement, sans appeler le serveur', () => {
    const c = TestBed.createComponent(Footer).componentInstance;
    c.newsletterEmail = 'pas-un-email';
    c.newsletterConsent = true;
    c.onNewsletterSubmit(form);
    expect(c.newsletterState()).toBe('error');

    c.newsletterEmail = 'awa@example.com';
    c.newsletterConsent = false;
    c.onNewsletterSubmit(form);
    expect(c.newsletterError()).toContain('Cochez');
    expect(service.subscribe).not.toHaveBeenCalled();
  });

  it('enregistre l’inscription et affiche la confirmation', () => {
    service.subscribe.and.returnValue(of({ success: true, message: 'ok' }));
    const fixture = TestBed.createComponent(Footer);
    const c = fixture.componentInstance;
    c.newsletterEmail = ' awa@example.com ';
    c.newsletterConsent = true;
    c.onNewsletterSubmit(form);
    expect(service.subscribe).toHaveBeenCalledWith('awa@example.com', true, '');
    expect(c.newsletterState()).toBe('success');
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Inscription enregistrée');
  });

  it('affiche le message du serveur en cas de refus', () => {
    service.subscribe.and.returnValue(throwError(() => new HttpErrorResponse({ status: 429, error: { message: 'Trop de tentatives' } })));
    const c = TestBed.createComponent(Footer).componentInstance;
    c.newsletterEmail = 'awa@example.com';
    c.newsletterConsent = true;
    c.onNewsletterSubmit(form);
    expect(c.newsletterState()).toBe('error');
    expect(c.newsletterError()).toBe('Trop de tentatives');
  });
});
