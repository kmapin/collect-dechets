import { Component, OnInit, inject } from '@angular/core';
import { Meta, Title } from '@angular/platform-browser';
import { LegalPageComponent, LegalSection } from '../../shared/legal-page/legal-page';

@Component({
  selector: 'app-privacy',
  imports: [LegalPageComponent],
  template: `
    <app-legal-page
      title="Politique de confidentialité"
      lead="Comment ZéroDéchet+ collecte, utilise et protège vos données personnelles."
      icon="shield"
      [updatedAt]="updatedAt"
      [sections]="sections"
      [related]="{ label: 'Lire les conditions d’utilisation', route: '/terms' }"
    />
  `,
})
export class Privacy implements OnInit {
  private readonly title = inject(Title);
  private readonly meta = inject(Meta);

  /** À mettre à jour à chaque modification du texte. */
  readonly updatedAt = '2025-11-19';

  readonly sections: LegalSection[] = [
    {
      id: 'collecte',
      title: 'Collecte des données',
      paragraphs: [
        'Nous collectons les informations que vous nous fournissez directement, telles que vos informations de contact et votre adresse pour la collecte des déchets.',
      ],
    },
    {
      id: 'utilisation',
      title: 'Utilisation des données',
      paragraphs: [
        'Vos données sont utilisées pour fournir nos services de gestion de collecte, traiter vos paiements et améliorer notre plateforme.',
      ],
    },
    {
      id: 'protection',
      title: 'Protection des données',
      paragraphs: [
        'Nous mettons en place des mesures de sécurité appropriées pour protéger vos informations personnelles contre tout accès non autorisé.',
      ],
    },
    {
      id: 'droits',
      title: 'Vos droits',
      paragraphs: [
        'Vous avez le droit d’accéder à vos données personnelles, de les modifier ou de les supprimer. Contactez-nous pour exercer ces droits.',
      ],
    },
  ];

  ngOnInit(): void {
    this.title.setTitle('Politique de confidentialité — ZéroDéchet+');
    this.meta.updateTag({
      name: 'description',
      content: 'Données collectées, utilisation, protection et droits des utilisateurs de ZéroDéchet+.',
    });
  }
}
