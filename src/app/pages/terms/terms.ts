import { Component, OnInit, inject } from '@angular/core';
import { Meta, Title } from '@angular/platform-browser';
import { LegalPageComponent, LegalSection } from '../../shared/legal-page/legal-page';

@Component({
  selector: 'app-terms',
  imports: [LegalPageComponent],
  template: `
    <app-legal-page
      title="Conditions d’utilisation"
      lead="Les règles qui encadrent l’utilisation de la plateforme ZéroDéchet+."
      icon="gavel"
      [updatedAt]="updatedAt"
      [sections]="sections"
      [related]="{ label: 'Lire la politique de confidentialité', route: '/privacy' }"
    />
  `,
})
export class Terms implements OnInit {
  private readonly title = inject(Title);
  private readonly meta = inject(Meta);

  /** À mettre à jour à chaque modification du texte. */
  readonly updatedAt = '2025-11-19';

  readonly sections: LegalSection[] = [
    {
      id: 'acceptation',
      title: 'Acceptation des conditions',
      paragraphs: ['En utilisant ZéroDéchet+, vous acceptez d’être lié par ces conditions d’utilisation.'],
    },
    {
      id: 'services',
      title: 'Services fournis',
      paragraphs: ['ZéroDéchet+ est une plateforme de gestion de la collecte des déchets qui met en relation les clients et les agences de collecte.'],
    },
    {
      id: 'responsabilites',
      title: 'Responsabilités de l’utilisateur',
      paragraphs: ['Vous vous engagez à fournir des informations exactes et à respecter les consignes de tri et de présentation des déchets.'],
    },
    {
      id: 'limitation',
      title: 'Limitation de responsabilité',
      paragraphs: ['ZéroDéchet+ ne peut être tenu responsable des retards ou problèmes de collecte dus à des circonstances indépendantes de sa volonté.'],
    },
  ];

  ngOnInit(): void {
    this.title.setTitle('Conditions d’utilisation — ZéroDéchet+');
    this.meta.updateTag({
      name: 'description',
      content: 'Conditions d’utilisation de la plateforme de collecte des déchets ZéroDéchet+.',
    });
  }
}
