import { Component, OnInit, inject } from '@angular/core';
import { Meta, Title } from '@angular/platform-browser';
import { RouterModule } from '@angular/router';
import { AuthService } from '../../services/auth.service';
import { PageHeroComponent } from '../../shared/page-hero/page-hero';

@Component({
  selector: 'app-about',
  imports: [RouterModule, PageHeroComponent],
  templateUrl: './about.html',
  styleUrl: './about.scss',
})
export class About implements OnInit {
  private readonly title = inject(Title);
  private readonly meta = inject(Meta);
  private readonly authService = inject(AuthService);

  /** Ce que la plateforme change concrètement. */
  readonly pillars = [
    { icon: 'hub', text: 'Un seul espace pour les clients, les agences de collecte et les municipalités.' },
    { icon: 'event_available', text: 'Des collectes planifiées et suivies, passage après passage.' },
    { icon: 'payments', text: 'Des abonnements et paiements en ligne, y compris par mobile money.' },
    { icon: 'report', text: 'Des signalements traités rapidement et visibles par les autorités.' },
  ];

  readonly values = [
    {
      icon: 'eco',
      title: 'Écologie',
      text: "Promouvoir des pratiques durables et respectueuses de l'environnement, du tri à la valorisation.",
    },
    {
      icon: 'lightbulb',
      title: 'Innovation',
      text: 'Utiliser la technologie pour rendre la gestion des déchets plus simple, plus fiable et mesurable.',
    },
    {
      icon: 'groups',
      title: 'Communauté',
      text: 'Rassembler habitants, entreprises, agences et collectivités autour d’un objectif commun.',
    },
    {
      icon: 'verified_user',
      title: 'Transparence',
      text: 'Des tarifs clairs, un historique consultable et des avis clients sur chaque agence.',
    },
  ];

  readonly actors = [
    {
      icon: 'home',
      title: 'Particuliers et entreprises',
      text: 'Trouvent une agence près de chez eux, s’abonnent et suivent leurs collectes.',
    },
    {
      icon: 'local_shipping',
      title: 'Agences de collecte',
      text: 'Gèrent clients, tournées, équipes et encaissements dans un seul outil.',
    },
    {
      icon: 'account_balance',
      title: 'Municipalités',
      text: 'Pilotent la couverture du territoire, l’activité des agences et les incidents.',
    },
  ];

  ngOnInit(): void {
    this.title.setTitle('À propos — ZéroDéchet+');
    this.meta.updateTag({
      name: 'description',
      content:
        'ZéroDéchet+ connecte clients, agences de collecte et municipalités pour une gestion des déchets simple, suivie et transparente.',
    });
  }

  get currentUser(): any {
    return this.authService.getCurrentUser();
  }
}
