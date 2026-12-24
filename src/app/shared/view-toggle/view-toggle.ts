import { ChangeDetectionStrategy, Component, input, model } from '@angular/core';

export type ViewMode = 'card' | 'table';

/** Bascule d'affichage Cartes / Tableau, à placer dans une barre de filtres. */
@Component({
  selector: 'app-view-toggle',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="vt" role="group" [attr.aria-label]="label()">
      <button type="button" [class.active]="view() === 'card'" [attr.aria-pressed]="view() === 'card'"
        (click)="view.set('card')" title="Affichage en cartes">
        <i class="material-icons" aria-hidden="true">grid_view</i><span>Cartes</span>
      </button>
      <button type="button" [class.active]="view() === 'table'" [attr.aria-pressed]="view() === 'table'"
        (click)="view.set('table')" title="Affichage en tableau">
        <i class="material-icons" aria-hidden="true">table_rows</i><span>Tableau</span>
      </button>
    </div>
  `,
  styles: [`
    :host { display: inline-flex; margin-left: auto; }
    .vt {
      display: inline-flex; gap: 2px; padding: 3px;
      border: 1px solid #e2e8f0; border-radius: 10px; background: #fff;
    }
    button {
      display: inline-flex; align-items: center; gap: 6px; height: 32px; padding: 0 12px;
      border: none; border-radius: 8px; background: transparent; color: #64748b;
      font: inherit; font-size: 0.84rem; font-weight: 600; cursor: pointer;
    }
    button .material-icons { font-size: 18px; }
    button:hover { color: #0f172a; }
    button:focus-visible { outline: 2px solid #2563eb; outline-offset: 1px; }
    button.active { background: #eff6ff; color: #1d4ed8; }
    @media (max-width: 640px) {
      :host { margin-left: 0; }
      button span { display: none; }
    }
  `],
})
export class ViewToggleComponent {
  readonly view = model<ViewMode>('table');
  readonly label = input('Affichage');
}

/** Lit l'affichage mémorisé dans le navigateur. */
export function readViewMode(key: string, fallback: ViewMode): ViewMode {
  try {
    const v = localStorage.getItem(key);
    return v === 'card' || v === 'table' ? v : fallback;
  } catch {
    return fallback;
  }
}

/** Mémorise l'affichage choisi (sans effet si le stockage est indisponible). */
export function saveViewMode(key: string, view: ViewMode): void {
  try {
    localStorage.setItem(key, view);
  } catch {
    /* stockage indisponible : choix non mémorisé */
  }
}
