import { Component, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Meta, Title } from '@angular/platform-browser';
import { Router, RouterModule } from '@angular/router';
import { PageHeroComponent } from '../../shared/page-hero/page-hero';

export interface HelpLink {
  label: string;
  route: string;
  /** Paramètres pour ouvrir la FAQ sur la bonne réponse. */
  query?: Record<string, string>;
}

export interface HelpTopic {
  icon: string;
  title: string;
  description: string;
  links: HelpLink[];
}

@Component({
  selector: 'app-help',
  imports: [RouterModule, FormsModule, PageHeroComponent],
  templateUrl: './help.html',
  styleUrl: './help.scss',
})
export class Help implements OnInit {
  private readonly router = inject(Router);
  private readonly title = inject(Title);
  private readonly meta = inject(Meta);

  query = '';

  /** Recherches fréquentes proposées sous le champ. */
  readonly popular = ['Paiement', 'Résiliation', 'Collecte manquée', 'Horaires'];

  readonly topics: HelpTopic[] = [
    {
      icon: 'person',
      title: 'Compte utilisateur',
      description: 'Gestion de votre profil et de vos paramètres',
      links: [
        { label: 'Créer un compte', route: '/register' },
        { label: 'Modifier mes informations', route: '/profile' },
        { label: 'Réinitialiser mon mot de passe', route: '/forgot-password' },
        { label: 'Gérer mes notifications', route: '/notification-settings' },
      ],
    },
    {
      icon: 'local_shipping',
      title: 'Collectes',
      description: 'Planning, suivi et incidents',
      links: [
        { label: 'Consulter mon planning', route: '/dashboard/client', query: { tab: 'collectes' } },
        { label: 'Suivre mes collectes', route: '/faq', query: { open: 'suivi' } },
        { label: 'Signaler un problème', route: '/dashboard/client', query: { tab: 'signalements' } },
        { label: 'Comprendre les horaires', route: '/faq', query: { open: 'horaires' } },
      ],
    },
    {
      icon: 'payments',
      title: 'Abonnement et paiement',
      description: 'Formules, paiements et résiliation',
      links: [
        { label: 'Trouver une agence et m’abonner', route: '/agencies' },
        { label: 'Gérer mon abonnement', route: '/contrat' },
        { label: 'Modes de paiement', route: '/faq', query: { open: 'paiement' } },
        { label: 'Résilier mon abonnement', route: '/faq', query: { open: 'resilier' } },
      ],
    },
    {
      icon: 'recycling',
      title: 'Tri des déchets',
      description: 'Consignes et déchets acceptés',
      links: [
        { label: 'Guide du tri', route: '/waste-types' },
        { label: 'Comment bien trier', route: '/faq', query: { open: 'tri' } },
        { label: 'Déchets non acceptés', route: '/faq', query: { open: 'refuses' } },
        { label: 'Demander une collecte ponctuelle', route: '/faq', query: { open: 'ponctuelle' } },
      ],
    },
  ];

  readonly resources = [
    { icon: 'quiz', title: 'Questions fréquentes', text: 'Toutes les réponses, classées par thème.', route: '/faq' },
    { icon: 'recycling', title: 'Guide du tri', text: 'Quel déchet dans quel bac ?', route: '/waste-types' },
    { icon: 'gavel', title: 'Conditions d’utilisation', text: 'Les règles d’usage de la plateforme.', route: '/terms' },
    { icon: 'shield', title: 'Confidentialité', text: 'Comment vos données sont protégées.', route: '/privacy' },
  ];

  ngOnInit(): void {
    this.title.setTitle('Centre d’aide — ZéroDéchet+');
    this.meta.updateTag({
      name: 'description',
      content: 'Compte, collectes, abonnement, paiement et tri : trouvez de l’aide pour utiliser ZéroDéchet+.',
    });
  }

  /** La recherche ouvre la FAQ filtrée sur les mots saisis. */
  search(term = this.query): void {
    const q = term.trim();
    this.router.navigate(['/faq'], q ? { queryParams: { q } } : {});
  }
}
