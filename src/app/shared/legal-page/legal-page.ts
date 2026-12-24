import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { DatePipe, DOCUMENT } from '@angular/common';
import { RouterModule } from '@angular/router';
import { PageHeroComponent } from '../page-hero/page-hero';

export interface LegalSection {
  id: string;
  title: string;
  paragraphs: string[];
}

/** Gabarit des pages légales : en-tête commun, sommaire et sections numérotées. */
@Component({
  selector: 'app-legal-page',
  imports: [DatePipe, RouterModule, PageHeroComponent],
  templateUrl: './legal-page.html',
  styleUrl: './legal-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LegalPageComponent {
  private readonly document = inject(DOCUMENT);

  readonly title = input.required<string>();
  readonly lead = input<string>('');
  readonly icon = input<string>('gavel');
  /** Date de dernière mise à jour du texte (fixe : ne doit pas suivre la date du jour). */
  readonly updatedAt = input.required<string>();
  readonly sections = input.required<LegalSection[]>();
  /** Autre page légale proposée en bas de page. */
  readonly related = input<{ label: string; route: string } | null>(null);

  /** Défilement vers une section sans modifier l'URL (le routeur gère le fragment autrement). */
  scrollTo(id: string, event: Event): void {
    event.preventDefault();
    this.document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
}
