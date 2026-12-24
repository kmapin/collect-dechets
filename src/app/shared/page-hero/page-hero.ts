import { ChangeDetectionStrategy, Component, booleanAttribute, input } from '@angular/core';

/**
 * En-tête commun des pages publiques et de l'espace connecté : étiquette, titre, phrase
 * d'introduction et contenu projeté (recherche, actions… ; fil d'Ariane via [phTop],
 * bloc latéral via [phAside]). Avec `overlap`, l'espace bas est agrandi pour
 * qu'une carte de la page vienne le chevaucher (mixin overlap-card de _public-page.scss).
 */
@Component({
  selector: 'app-page-hero',
  templateUrl: './page-hero.html',
  styleUrl: './page-hero.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[class.ph--overlap]': 'overlap()',
    '[class.ph--left]': "align() === 'left'",
    '[class.ph--compact]': "size() === 'compact'",
  },
})
export class PageHeroComponent {
  readonly title = input.required<string>();
  readonly eyebrow = input<string>('');
  readonly icon = input<string>('');
  readonly lead = input<string>('');
  readonly headingId = input<string>('page-title');
  readonly overlap = input(false, { transform: booleanAttribute });
  readonly align = input<'center' | 'left'>('center');
  /** compact : pages de l'espace connecté (profil, contrat…), où le contenu prime. */
  readonly size = input<'default' | 'compact'>('default');
}
