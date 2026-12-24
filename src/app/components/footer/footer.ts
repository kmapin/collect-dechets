import { Component, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { RouterModule } from '@angular/router';
import { FormsModule, NgForm } from '@angular/forms';
import { NEWSLETTER_CONSENT_TEXT, NewsletterService } from '../../services/newsletter.service';

type NewsletterState = 'idle' | 'sending' | 'success' | 'error';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

@Component({
  selector: 'app-footer',
  imports: [RouterModule, FormsModule],
  templateUrl: './footer.html',
  styleUrl: './footer.css'
})
export class Footer {
  private readonly newsletter = inject(NewsletterService);

  readonly consentText = NEWSLETTER_CONSENT_TEXT;
  newsletterEmail = '';
  newsletterConsent = false;
  /** Champ piège invisible : rempli seulement par les robots. */
  newsletterWebsite = '';
  readonly newsletterState = signal<NewsletterState>('idle');
  readonly newsletterError = signal('');

  particles = Array.from({ length: 20 }, () => ({
    x: Math.random() * 100,
    y: Math.random() * 100,
    delay: Math.random() * 6
  }));

  onNewsletterSubmit(form: NgForm): void {
    if (this.newsletterState() === 'sending') return;
    const email = this.newsletterEmail.trim();
    if (!EMAIL_RE.test(email)) {
      this.fail("Saisissez une adresse e-mail valide.");
      return;
    }
    if (!this.newsletterConsent) {
      this.fail("Cochez la case pour confirmer votre accord.");
      return;
    }

    this.newsletterState.set('sending');
    this.newsletterError.set('');
    this.newsletter.subscribe(email, true, this.newsletterWebsite).subscribe({
      next: () => {
        this.newsletterState.set('success');
        form.resetForm();
        this.newsletterEmail = '';
        this.newsletterConsent = false;
      },
      error: (err: HttpErrorResponse) => {
        const msg = err.status === 0
          ? "Serveur injoignable. Vérifiez votre connexion et réessayez."
          : (err.error?.message || "L'inscription n'a pas pu être enregistrée. Réessayez plus tard.");
        this.fail(msg);
      }
    });
  }

  /** Ressaisir après un succès ou une erreur rend la main au formulaire. */
  onNewsletterInput(): void {
    if (this.newsletterState() === 'error' || this.newsletterState() === 'success') {
      this.newsletterState.set('idle');
      this.newsletterError.set('');
    }
  }

  private fail(message: string): void {
    this.newsletterError.set(message);
    this.newsletterState.set('error');
  }
}
