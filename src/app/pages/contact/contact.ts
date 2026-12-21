import { Component, inject, signal } from '@angular/core';

import { RouterModule } from '@angular/router';
import { FormsModule, NgForm } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { ContactMessageInput, ContactMessageService } from '../../services/contact-message.service';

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
  imports: [RouterModule, FormsModule],
  templateUrl: './contact.html',
  styleUrl: './contact.css'
})
export class Contact {
  private readonly contactService = inject(ContactMessageService);

  formData: ContactMessageInput = emptyForm();

  readonly sending = signal(false);
  readonly sent = signal(false);
  readonly error = signal<string | null>(null);

  /** T80 — envoi réel du message au serveur (enregistré et notifié aux administrateurs). */
  onSubmit(form?: NgForm): void {
    if (this.sending()) return;
    if (form && form.invalid) {
      form.control.markAllAsTouched();
      this.error.set('Veuillez remplir tous les champs obligatoires.');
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
  }
}
