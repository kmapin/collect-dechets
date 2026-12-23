import { Component, EventEmitter, Input, Output } from '@angular/core';

/**
 * Pied de liste commun du module finance : « 1–10 sur 42 paiements », choix du nombre
 * de lignes (si `pageSizes` est fourni) et navigation par numéros de page.
 */
@Component({
  selector: 'app-fin-pagination',
  standalone: true,
  templateUrl: './fin-pagination.component.html',
  styleUrl: './fin-pagination.component.scss',
})
export class FinPaginationComponent {
  @Input({ required: true }) page = 1;
  @Input({ required: true }) total = 0;
  @Input({ required: true }) pageSize = 10;
  /** Libellés singulier / pluriel de l'élément compté. */
  @Input() singulier = 'élément';
  @Input() pluriel = 'éléments';
  /** Tailles proposées ; vide = pas de sélecteur. */
  @Input() pageSizes: number[] = [];
  @Output() pageChange = new EventEmitter<number>();
  @Output() pageSizeChange = new EventEmitter<number>();

  get totalPages(): number {
    return Math.max(1, Math.ceil(this.total / this.pageSize));
  }

  get debut(): number {
    return this.total ? (this.page - 1) * this.pageSize + 1 : 0;
  }

  get fin(): number {
    return Math.min(this.page * this.pageSize, this.total);
  }

  /** Fenêtre glissante de 5 numéros autour de la page courante. */
  get numeros(): number[] {
    const max = 5;
    let start = Math.max(1, this.page - Math.floor(max / 2));
    const end = Math.min(this.totalPages, start + max - 1);
    start = Math.max(1, end - max + 1);
    return Array.from({ length: end - start + 1 }, (_, i) => start + i);
  }

  aller(page: number): void {
    if (page < 1 || page > this.totalPages || page === this.page) return;
    this.pageChange.emit(page);
  }

  changerTaille(valeur: string): void {
    this.pageSizeChange.emit(Number(valeur));
  }
}
