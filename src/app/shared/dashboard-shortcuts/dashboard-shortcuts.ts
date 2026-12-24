import { ChangeDetectionStrategy, Component, HostListener, input, output, signal } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { RouterLink } from '@angular/router';

export interface DashboardShortcutMenuItem {
  label: string;
  icon?: string;
  route: string | unknown[];
  state?: Record<string, unknown>;
}

/**
 * Raccourci de tableau de bord. Avec `route`, la carte est un lien ; avec `menu`, elle ouvre
 * une liste de liens ; sinon elle émet `action` avec son `id`.
 */
export interface DashboardShortcut {
  id: string;
  label: string;
  hint?: string;
  icon: string;
  route?: string | unknown[];
  queryParams?: Record<string, unknown>;
  state?: Record<string, unknown>;
  menu?: DashboardShortcutMenuItem[];
  /** Pastille de compteur (masquée si 0 ou absente). */
  badge?: number | null;
  disabled?: boolean;
  /** Action en cours : icône animée et carte désactivée. */
  busy?: boolean;
}

/** Grille de raccourcis affichée sous l'en-tête des tableaux de bord. */
@Component({
  selector: 'app-dashboard-shortcuts',
  imports: [RouterLink, NgTemplateOutlet],
  templateUrl: './dashboard-shortcuts.html',
  styleUrl: './dashboard-shortcuts.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DashboardShortcutsComponent {
  readonly items = input.required<DashboardShortcut[]>();
  readonly label = input('Raccourcis');
  /** Cartes par ligne sur grand écran (2 sur écran moyen et mobile). */
  readonly columns = input<3 | 4>(4);
  readonly action = output<string>();

  readonly openMenu = signal<string | null>(null);

  onClick(item: DashboardShortcut, event: MouseEvent): void {
    if (item.disabled || item.busy) return;
    if (item.menu?.length) {
      event.stopPropagation();
      this.openMenu.set(this.openMenu() === item.id ? null : item.id);
      return;
    }
    this.action.emit(item.id);
  }

  @HostListener('document:click')
  @HostListener('document:keydown.escape')
  closeMenu(): void {
    if (this.openMenu()) this.openMenu.set(null);
  }
}
