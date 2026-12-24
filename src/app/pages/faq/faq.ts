import { Component, OnDestroy, OnInit, inject } from '@angular/core';
import { DOCUMENT } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Meta, Title } from '@angular/platform-browser';
import { ActivatedRoute, RouterModule } from '@angular/router';
import { PageHeroComponent } from '../../shared/page-hero/page-hero';

export interface FAQItem {
  id: string;
  question: string;
  answer: string;
  category: string;
  tags: string[];
  /** Lien utile affiché sous la réponse. */
  link?: { label: string; route: string };
}

export interface FAQCategory {
  id: string;
  name: string;
  icon: string;
}

const JSON_LD_ID = 'faq-jsonld';

@Component({
  selector: 'app-faq',
  imports: [FormsModule, RouterModule, PageHeroComponent],
  templateUrl: './faq.html',
  styleUrl: './faq.scss',
})
export class Faq implements OnInit, OnDestroy {
  private readonly title = inject(Title);
  private readonly meta = inject(Meta);
  private readonly document = inject(DOCUMENT);
  private readonly route = inject(ActivatedRoute);

  searchQuery = '';
  selectedCategory = 'all';
  /** Question ouverte : une seule à la fois (ouvrir une question referme la précédente). */
  private expandedId: string | null = null;

  readonly categories: FAQCategory[] = [
    { id: 'all', name: 'Toutes', icon: 'help' },
    { id: 'subscription', name: 'Abonnement', icon: 'card_membership' },
    { id: 'collection', name: 'Collecte', icon: 'local_shipping' },
    { id: 'sorting', name: 'Tri', icon: 'recycling' },
    { id: 'payment', name: 'Paiement', icon: 'payments' },
    { id: 'technical', name: 'Compte et support', icon: 'support_agent' },
  ];

  readonly faqItems: FAQItem[] = [
    {
      id: 'abonnement',
      question: 'Comment m\'abonner à un service de collecte ?',
      answer: 'Recherchez une agence qui dessert votre quartier, consultez ses tarifs, ses zones couvertes et les avis de ses clients, puis choisissez la formule adaptée à vos besoins. Créez votre compte, renseignez votre adresse précise de collecte et validez votre abonnement en ligne.',
      category: 'subscription',
      tags: ['abonnement', 'inscription', 'agence'],
      link: { label: 'Trouver une agence', route: '/agencies' },
    },
    {
      id: 'horaires',
      question: 'Quels sont les horaires de collecte ?',
      answer: 'Les horaires dépendent de votre agence et de votre zone. Votre planning de collecte est consultable à tout moment dans votre espace client. En règle générale, sortez vos déchets la veille au soir ou tôt le matin du jour de passage.',
      category: 'collection',
      tags: ['horaires', 'planning', 'collecte'],
    },
    {
      id: 'collecte-manquee',
      question: 'Que faire si ma collecte n\'a pas eu lieu ?',
      answer: 'Vérifiez d\'abord qu\'il ne s\'agit pas d\'un jour férié, puis signalez le problème depuis votre espace client dans les 48 heures. Votre agence est notifiée automatiquement et organise un passage de rattrapage.',
      category: 'collection',
      tags: ['collecte manquée', 'signalement', 'rattrapage'],
    },
    {
      id: 'tri',
      question: 'Comment bien trier mes déchets ?',
      answer: 'Chaque type de déchet a ses consignes : objets acceptés, objets refusés et bac à utiliser. Notre guide du tri vous permet de chercher un objet pour savoir où le jeter. En cas de doute, renseignez-vous auprès de votre agence.',
      category: 'sorting',
      tags: ['tri', 'déchets', 'recyclage', 'bacs'],
      link: { label: 'Ouvrir le guide du tri', route: '/waste-types' },
    },
    {
      id: 'paiement',
      question: 'Quels sont les modes de paiement acceptés ?',
      answer: 'Vous pouvez payer en ligne par mobile money (Orange Money ou Moov Money) depuis votre espace client. Selon votre agence, un paiement direct auprès de l\'agence (espèces, par exemple) est aussi possible : il est alors enregistré par l\'agence et apparaît dans votre historique.',
      category: 'payment',
      tags: ['paiement', 'mobile money', 'orange money', 'moov money', 'espèces'],
    },
    {
      id: 'modifier',
      question: 'Puis-je modifier mon abonnement ?',
      answer: 'Oui. Depuis votre espace client, vous pouvez changer de formule ou ajuster vos services. Les modifications prennent effet au cycle de facturation suivant. Pour un changement urgent, contactez directement votre agence.',
      category: 'subscription',
      tags: ['modification', 'abonnement', 'formule'],
    },
    {
      id: 'resilier',
      question: 'Comment résilier mon abonnement ?',
      answer: 'La résiliation se fait depuis votre espace client, avec un préavis de 30 jours, à condition d\'être à jour de vos paiements. Elle prend effet à la fin de la période de facturation en cours. Les bacs fournis par l\'agence doivent lui être restitués.',
      category: 'subscription',
      tags: ['résiliation', 'préavis', 'annulation'],
    },
    {
      id: 'bac-endommage',
      question: 'Que faire en cas de bac endommagé ?',
      answer: 'Signalez le dommage depuis votre espace client ou auprès de votre agence, si possible avec une photo. L\'agence détermine s\'il s\'agit d\'une usure normale (remplacement gratuit) ou d\'une mauvaise utilisation (remplacement facturable).',
      category: 'technical',
      tags: ['bac', 'dommage', 'remplacement'],
    },
    {
      id: 'suivi',
      question: 'Comment suivre mes collectes ?',
      answer: 'Votre espace client affiche vos prochaines collectes, le statut de chaque passage et l\'historique complet. Après chaque passage, vous pouvez noter la qualité du service de votre agence.',
      category: 'technical',
      tags: ['suivi', 'historique', 'notation'],
    },
    {
      id: 'refuses',
      question: 'Quels déchets ne sont pas acceptés ?',
      answer: 'Les déchets dangereux (peintures, solvants, batteries), les déchets médicaux, l\'amiante, les gros appareils électroniques et les gravats ne sont pas acceptés dans la collecte standard. Rapprochez-vous de votre agence ou de votre mairie pour connaître les filières adaptées.',
      category: 'sorting',
      tags: ['déchets interdits', 'dangereux', 'gravats'],
      link: { label: 'Voir le guide du tri', route: '/waste-types' },
    },
    {
      id: 'contact-agence',
      question: 'Comment contacter mon agence de collecte ?',
      answer: 'Les coordonnées de votre agence figurent sur sa fiche et dans votre espace client. Vous pouvez aussi lui écrire directement via la messagerie intégrée à la plateforme.',
      category: 'technical',
      tags: ['contact', 'agence', 'messagerie', 'support'],
    },
    {
      id: 'ponctuelle',
      question: 'Puis-je demander une collecte ponctuelle ?',
      answer: 'Oui, la plupart des agences proposent des collectes ponctuelles (encombrants, besoin exceptionnel). Faites votre demande depuis votre espace client ou contactez votre agence. Des frais s\'appliquent selon le type et le volume de déchets.',
      category: 'collection',
      tags: ['collecte ponctuelle', 'express', 'encombrants'],
    },
  ];

  ngOnInit(): void {
    this.title.setTitle('Questions fréquentes — ZéroDéchet+');
    this.meta.updateTag({
      name: 'description',
      content: 'Abonnement, horaires de collecte, tri, paiement par mobile money, suivi : les réponses aux questions fréquentes sur ZéroDéchet+.',
    });
    this.injectJsonLd();

    // Liens profonds depuis le centre d'aide : /faq?q=…, /faq?category=…, /faq?open=<id>.
    const params = this.route.snapshot.queryParamMap;
    const q = params.get('q');
    const category = params.get('category');
    const open = params.get('open');
    if (q) this.searchQuery = q;
    if (category && this.categories.some(c => c.id === category)) this.selectedCategory = category;
    if (open && this.faqItems.some(f => f.id === open)) this.expandedId = open;
  }

  ngOnDestroy(): void {
    this.document.getElementById(JSON_LD_ID)?.remove();
  }

  // ── Filtres ─────────────────────────────────────────────────────────────
  selectCategory(categoryId: string): void {
    this.selectedCategory = categoryId;
  }

  clearFilters(): void {
    this.searchQuery = '';
    this.selectedCategory = 'all';
  }

  get hasFilters(): boolean {
    return this.selectedCategory !== 'all' || !!this.searchQuery.trim();
  }

  getFilteredFAQ(): FAQItem[] {
    return this.faqItems.filter(item => this.inCategory(item, this.selectedCategory) && this.matchesQuery(item));
  }

  /** Nombre de questions par catégorie, recherche comprise. */
  getCategoryCount(categoryId: string): number {
    return this.faqItems.filter(item => this.inCategory(item, categoryId) && this.matchesQuery(item)).length;
  }

  getCategoryName(categoryId: string): string {
    return this.categories.find(cat => cat.id === categoryId)?.name ?? '';
  }

  private inCategory(item: FAQItem, categoryId: string): boolean {
    return categoryId === 'all' || item.category === categoryId;
  }

  /** Recherche insensible aux accents et à la casse ; tous les mots doivent apparaître. */
  private matchesQuery(item: FAQItem): boolean {
    const words = normalize(this.searchQuery).split(/\s+/).filter(Boolean);
    if (!words.length) return true;
    const haystack = normalize([item.question, item.answer, ...item.tags].join(' '));
    return words.every(w => haystack.includes(w));
  }

  // ── Accordéon ───────────────────────────────────────────────────────────
  isExpanded(faq: FAQItem): boolean {
    return this.expandedId === faq.id;
  }

  toggleFAQ(faq: FAQItem): void {
    this.expandedId = this.expandedId === faq.id ? null : faq.id;
  }

  plural(n: number, one: string, many: string): string {
    return `${n} ${n > 1 ? many : one}`;
  }

  /** Données structurées FAQPage (résultats enrichis des moteurs de recherche). */
  private injectJsonLd(): void {
    this.document.getElementById(JSON_LD_ID)?.remove();
    const script = this.document.createElement('script');
    script.id = JSON_LD_ID;
    script.type = 'application/ld+json';
    script.text = JSON.stringify({
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: this.faqItems.map(item => ({
        '@type': 'Question',
        name: item.question,
        acceptedAnswer: { '@type': 'Answer', text: item.answer },
      })),
    });
    this.document.head.appendChild(script);
  }
}

function normalize(v: string): string {
  return (v || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
}
