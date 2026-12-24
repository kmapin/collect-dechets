import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { Meta, Title } from '@angular/platform-browser';
import { HttpErrorResponse } from '@angular/common/http';
import { PageHeroComponent } from '../../shared/page-hero/page-hero';
import { NewsletterService } from '../../services/newsletter.service';

type State = 'confirm' | 'sending' | 'done' | 'invalid' | 'error';

/**
 * Page ouverte depuis le lien « se désinscrire » d'un e-mail (/newsletter/desinscription?token=…).
 * La désinscription demande un clic : certains filtres anti-spam ouvrent les liens automatiquement.
 */
@Component({
  selector: 'app-newsletter-unsubscribe',
  imports: [RouterLink, PageHeroComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-hero eyebrow="Newsletter" icon="unsubscribe" title="Se désinscrire" overlap />
    <div class="container">
      <div class="nu-card" role="region" aria-live="polite">
        @switch (state()) {
          @case ('done') {
            <i class="material-icons nu-icon nu-icon--ok" aria-hidden="true">check_circle</i>
            <h2>C'est fait</h2>
            <p>Vous ne recevrez plus notre lettre d'information. Vous pouvez vous réinscrire à tout moment depuis le bas de chaque page.</p>
            <a routerLink="/" class="nu-btn">Retour à l'accueil</a>
          }
          @case ('invalid') {
            <i class="material-icons nu-icon nu-icon--warn" aria-hidden="true">link_off</i>
            <h2>Lien incomplet</h2>
            <p>Ce lien de désinscription est incomplet ou abîmé. Utilisez le lien présent au bas de l'e-mail reçu, ou écrivez-nous.</p>
            <a routerLink="/contact" [queryParams]="{ subject: 'general' }" class="nu-btn">Nous contacter</a>
          }
          @default {
            <i class="material-icons nu-icon" aria-hidden="true">mark_email_unread</i>
            <h2>Ne plus recevoir la newsletter ?</h2>
            <p>Confirmez pour arrêter les envois à votre adresse. Les e-mails liés à votre compte et à vos collectes ne sont pas concernés.</p>
            @if (state() === 'error') {
              <p class="nu-error" role="alert">{{ error() }}</p>
            }
            <button type="button" class="nu-btn" (click)="confirm()" [disabled]="state() === 'sending'">
              {{ state() === 'sending' ? 'Désinscription…' : 'Confirmer la désinscription' }}
            </button>
          }
        }
      </div>
    </div>
  `,
  styles: [`
    :host { display: block; background: #f8fafc; padding-bottom: 72px; }
    .nu-card {
      position: relative; z-index: 1; max-width: 560px; margin: -72px auto 0; padding: 40px 32px;
      background: #fff; border: 1px solid #e2e8f0; border-radius: 20px; text-align: center;
      box-shadow: 0 20px 40px -12px rgba(15, 23, 42, 0.18);
    }
    h2 { margin: 12px 0 8px; font-size: 1.35rem; color: #0f172a; }
    p { margin: 0 auto 20px; max-width: 440px; color: #475569; line-height: 1.6; }
    .nu-icon { font-size: 52px; color: #94a3b8; }
    .nu-icon--ok { color: #16a34a; }
    .nu-icon--warn { color: #f59e0b; }
    .nu-error { color: #dc2626; font-weight: 600; }
    .nu-btn {
      display: inline-flex; align-items: center; justify-content: center; height: 46px; padding: 0 24px;
      border: none; border-radius: 12px; background: linear-gradient(135deg, #0f766e, #16a34a);
      color: #fff; font: inherit; font-weight: 700; text-decoration: none; cursor: pointer;
    }
    .nu-btn:disabled { opacity: 0.7; cursor: not-allowed; }
    @media (max-width: 768px) { .nu-card { margin-top: -64px; padding: 32px 20px; } }
  `],
})
export class NewsletterUnsubscribe implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly service = inject(NewsletterService);
  private readonly title = inject(Title);
  private readonly meta = inject(Meta);

  readonly state = signal<State>('confirm');
  readonly error = signal('');
  private token = '';

  ngOnInit(): void {
    this.title.setTitle('Se désinscrire de la newsletter | ZéroDéchet+');
    this.meta.updateTag({ name: 'robots', content: 'noindex' });
    this.token = this.route.snapshot.queryParamMap.get('token') ?? '';
    if (!/^[a-f0-9]{48}$/.test(this.token)) this.state.set('invalid');
  }

  confirm(): void {
    this.state.set('sending');
    this.service.unsubscribe(this.token).subscribe({
      next: () => this.state.set('done'),
      error: (err: HttpErrorResponse) => {
        if (err.status === 400) {
          this.state.set('invalid');
          return;
        }
        this.error.set(err.status === 0 ? 'Serveur injoignable. Réessayez dans un instant.' : 'La désinscription a échoué. Réessayez plus tard.');
        this.state.set('error');
      },
    });
  }
}
