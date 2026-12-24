import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { Agency } from '../../models/agency.model';
import { chatAvatarColor, chatInitials } from '../chat-format.util';

/**
 * Carte d'une agence de collecte (annuaire public, page d'accueil).
 * `layout="list"` : une ligne compacte (vue Liste de /agencies).
 */
@Component({
  selector: 'app-agency-card',
  imports: [RouterLink, DecimalPipe],
  templateUrl: './agency-card.html',
  styleUrl: './agency-card.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[class.agc-host--list]': "layout === 'list'",
  },
})
export class AgencyCardComponent {
  @Input({ required: true }) agency!: Agency;
  /** L'utilisateur connecté est abonné à (ou gère) cette agence. */
  @Input() subscribed = false;
  /** Nombre de clients : réservé au manager de l'agence, à la municipalité et au super admin. */
  @Input() showClientCount = false;
  @Input() layout: 'grid' | 'list' = 'grid';

  readonly initials = chatInitials;
  readonly avatarColor = chatAvatarColor;

  get address(): string {
    return formatAgencyAddress(this.agency);
  }

  get stars(): string[] {
    return starIcons(this.agency?.rating);
  }

  plural(n: number, one: string, many: string): string {
    return `${n} ${n > 1 ? many : one}`;
  }
}

/** Adresse lisible : seuls les niveaux renseignés (quartier → ville), sans « - ». */
export function formatAgencyAddress(agency: Agency | null | undefined): string {
  const a: any = agency?.address || {};
  const parts = [a.neighborhood, a.sector, a.arrondissement, a.city]
    .map((p) => (typeof p === 'string' ? p.trim() : ''))
    .filter((p) => p && p !== '-');
  return [...new Set(parts)].join(', ');
}

/** 5 icônes Material (pleine / demi / vide) pour une note sur 5. */
export function starIcons(rating: number | null | undefined): string[] {
  const r = Math.max(0, Math.min(5, Number(rating) || 0));
  return [0, 1, 2, 3, 4].map((i) => (r >= i + 1 ? 'star' : r >= i + 0.5 ? 'star_half' : 'star_border'));
}
