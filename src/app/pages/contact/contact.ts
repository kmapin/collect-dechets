import { Component, OnInit, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterModule } from '@angular/router';
import { FormsModule, NgForm } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { Meta, Title } from '@angular/platform-browser';
import { ContactMessageInput, ContactMessageService, ContactSubject } from '../../services/contact-message.service';
import { AuthService } from '../../services/auth.service';
import { PageHeroComponent } from '../../shared/page-hero/page-hero';

export const MESSAGE_MAX = 5000;

const emptyForm = (): ContactMessageInput => ({
  firstName: '',
  lastName: '',
  email: '',
  subject: '',
  message: '',
  website: '',
});

@Component({
  selector: 'app-contact',
  imports: [RouterModule, FormsModule, PageHeroComponent],
  templateUrl: './contact.html',
  styleUrl: './contact.scss'
})
export class Contact implements OnInit {
  private readonly contactService = inject(ContactMessageService);
  private readonly authService = inject(AuthService);
  private readonly route = inject(ActivatedRoute);
  private readonly title = inject(Title);
  private readonly meta = inject(Meta);

  readonly messageMax = MESSAGE_MAX;

  readonly subjects: { value: ContactSubject; label: string; icon: string; hint: string }[] = [
    { value: 'general', label: 'Question générale', icon: 'help_outline', hint: 'La plateforme, son fonctionnement' },
    { value: 'technical', label: 'Support technique', icon: 'build', hint: 'Connexion, bug, compte' },
    { value: 'billing', label: 'Facturation', icon: 'receipt_long', hint: 'Paiement, abonnement' },
    { value: 'partnership', label: 'Partenariat', icon: 'handshake', hint: 'Agence, municipalité, entreprise' },
  ];

  readonly channels = [
    { icon: 'call', label: 'Téléphone', value: '+226 02 23 17 17', href: 'tel:+22602231717' },
    { icon: 'mail', label: 'E-mail', value: 'contact@zerodechet.bf', href: 'mailto:contact@zerodechet.bf' },
    { icon: 'location_on', label: 'Adresse', value: 'Cité Azimmo, Ouagadougou, Burkina Faso', href: null as string | null },
  ];

  formData: ContactMessageInput = emptyForm();

  readonly sending = signal(false);
  readonly sent = signal(false);
  readonly error = signal<string | null>(null);

  ngOnInit(): void {
    this.title.setTitle('Contact — ZéroDéchet+');
    this.meta.updateTag({
      name: 'description',
      content: 'Une question, un problème technique ou un projet de partenariat ? Écrivez à l’équipe ZéroDéchet+.',
    });

    // Sujet pré-choisi par lien : /contact?subject=partnership
    const subject = this.route.snapshot.queryParamMap.get('subject');
    if (subject && this.subjects.some(s => s.value === subject)) {
      this.formData.subject = subject as ContactSubject;
    }
    this.prefillFromUser();
  }

  /** Utilisateur connecté : nom et e-mail déjà connus. */
  private prefillFromUser(): void {
    const u: any = this.authService.getCurrentUser();
    if (!u) return;
    this.formData.firstName = this.formData.firstName || u.firstName || '';
    this.formData.lastName = this.formData.lastName || u.lastName || '';
    this.formData.email = this.formData.email || u.email || '';
  }

  /** T80 — envoi réel du message au serveur (enregistré et notifié aux administrateurs). */
  onSubmit(form?: NgForm): void {
    if (this.sending()) return;
    if (form && form.invalid) {
      form.control.markAllAsTouched();
      this.error.set('Veuillez corriger les champs signalés.');
      return;
    }
    this.sending.set(true);
    this.error.set(null);
    this.contactService.send(this.formData).subscribe({
      next: () => {
        this.sending.set(false);
        this.sent.set(true);
        this.formData = emptyForm();
        form?.resetForm(this.formData);
      },
      error: (err: HttpErrorResponse) => {
        this.sending.set(false);
        this.error.set(
          err?.status === 0
            ? 'Le serveur est injoignable. Vérifiez votre connexion et réessayez.'
            : err?.error?.message || "L'envoi a échoué. Réessayez plus tard.",
        );
      },
    });
  }

  newMessage(): void {
    this.sent.set(false);
    this.prefillFromUser();
  }
}
