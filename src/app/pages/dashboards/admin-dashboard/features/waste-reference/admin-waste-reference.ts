import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { AuthService } from '../../../../../services/auth.service';
import { NotificationService } from '../../../../../services/notification.service';
import { ConfirmDialogService } from '../../../../../services/confirm-dialog.service';
import { Breadcrumb, BreadcrumbItem } from '../../../../../shared/breadcrumb/breadcrumb';
import { ScrollLockDirective } from '../../../../../shared/scroll-lock.directive';
import { dashboardLabelForRole, dashboardRouteForRole } from '../../../../../shared/notification-route.util';
import {
  WASTE_CODES,
  WasteCode,
  WasteReference,
  WasteReferenceInput,
  WasteReferenceService,
  wasteCodeLabel,
} from '../../../../../services/waste-reference.service';

/** Formulaire : les listes sont saisies une entrée par ligne. */
export interface WasteReferenceForm {
  name: string;
  code: WasteCode | '';
  description: string;
  icon: string;
  color: string;
  binColor: string;
  frequency: string;
  order: number;
  active: boolean;
  instructions: string;
  acceptedItems: string;
  rejectedItems: string;
  tips: string;
}

const LIST_KEYS = ['instructions', 'acceptedItems', 'rejectedItems', 'tips'] as const;

export type FiltreStatutFiche = 'tous' | 'publiees' | 'masquees';

/** Minuscules sans accents, pour une recherche tolérante. */
function normaliser(texte: string): string {
  return texte.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
}

export function emptyForm(order = 0): WasteReferenceForm {
  return {
    name: '', code: '', description: '', icon: 'delete', color: '#4caf50', binColor: '',
    frequency: '', order, active: true, instructions: '', acceptedItems: '', rejectedItems: '', tips: '',
  };
}

export function toForm(ref: WasteReference): WasteReferenceForm {
  const form: WasteReferenceForm = {
    name: ref.name,
    code: ref.code ?? '',
    description: ref.description ?? '',
    icon: ref.icon ?? '',
    color: ref.color && /^#[0-9a-fA-F]{6}$/.test(ref.color) ? ref.color : '#4caf50',
    binColor: ref.binColor ?? '',
    frequency: ref.frequency ?? '',
    order: ref.order ?? 0,
    active: ref.active !== false,
    instructions: '', acceptedItems: '', rejectedItems: '', tips: '',
  };
  for (const k of LIST_KEYS) form[k] = (ref[k] ?? []).join('\n');
  return form;
}

export function toPayload(form: WasteReferenceForm): WasteReferenceInput {
  const lines = (s: string) => s.split('\n').map((l) => l.trim()).filter(Boolean);
  return {
    name: form.name.trim(),
    code: form.code || null,
    description: form.description.trim(),
    icon: form.icon.trim(),
    color: form.color,
    binColor: form.binColor.trim(),
    frequency: form.frequency.trim(),
    order: Number(form.order) || 0,
    active: form.active,
    instructions: lines(form.instructions),
    acceptedItems: lines(form.acceptedItems),
    rejectedItems: lines(form.rejectedItems),
    tips: lines(form.tips),
  };
}

/**
 * T78 — gestion du référentiel des types de déchets et consignes de tri
 * (/dashboard/admin/waste-types). Les fiches actives alimentent la page publique /waste-types.
 */
@Component({
  selector: 'app-admin-waste-reference',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, Breadcrumb, ScrollLockDirective],
  templateUrl: './admin-waste-reference.html',
  styleUrl: './admin-waste-reference.scss',
})
export class AdminWasteReference implements OnInit {
  private readonly service = inject(WasteReferenceService);
  private readonly notifications = inject(NotificationService);
  private readonly confirm = inject(ConfirmDialogService);
  private readonly authService = inject(AuthService);

  readonly codes = WASTE_CODES;
  readonly codeLabel = wasteCodeLabel;

  readonly items = signal<WasteReference[]>([]);
  readonly loading = signal(true);
  readonly loadError = signal<string | null>(null);
  readonly saving = signal(false);
  readonly formError = signal<string | null>(null);

  /** null : formulaire fermé ; 'new' : création ; sinon identifiant de la fiche modifiée. */
  readonly editingId = signal<string | null>(null);
  form: WasteReferenceForm = emptyForm();

  readonly recherche = signal('');
  readonly filtreStatut = signal<FiltreStatutFiche>('tous');

  readonly stats = computed(() => {
    const liste = this.items();
    const publiees = liste.filter((i) => i.active).length;
    const codes = new Set(liste.filter((i) => i.code).map((i) => i.code)).size;
    return { total: liste.length, publiees, masquees: liste.length - publiees, codes, codesTotal: WASTE_CODES.length };
  });

  /** Fiches affichées : filtre de statut + recherche (nom, description, type, bac, fréquence), triées par ordre. */
  readonly itemsFiltres = computed(() => {
    const q = normaliser(this.recherche());
    const filtre = this.filtreStatut();
    return this.items()
      .filter((i) => filtre === 'tous' || (filtre === 'publiees') === !!i.active)
      .filter((i) => !q || normaliser([i.name, i.description, wasteCodeLabel(i.code), i.binColor, i.frequency].filter(Boolean).join(' ')).includes(q))
      .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  });

  /** Codes déjà pris par une autre fiche (un code ne peut servir qu'une fois). */
  readonly usedCodes = computed(() => {
    const editing = this.editingId();
    return new Set(this.items().filter((i) => i._id !== editing && i.code).map((i) => i.code as string));
  });

  readonly breadcrumbItems: BreadcrumbItem[] = [
    { label: dashboardLabelForRole(this.authService.getCurrentUser()?.role), route: dashboardRouteForRole(this.authService.getCurrentUser()?.role), icon: 'home' },
    { label: 'Types de déchets et consignes' },
  ];

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.loadError.set(null);
    this.service.listAll().subscribe({
      next: (list) => { this.items.set(list ?? []); this.loading.set(false); },
      error: (err: HttpErrorResponse) => {
        this.loadError.set(err?.error?.message || 'Impossible de charger le référentiel.');
        this.loading.set(false);
      },
    });
  }

  startCreate(): void {
    const maxOrder = this.items().reduce((m, i) => Math.max(m, i.order ?? 0), 0);
    this.form = emptyForm(maxOrder + 1);
    this.formError.set(null);
    this.editingId.set('new');
  }

  startEdit(item: WasteReference): void {
    this.form = toForm(item);
    this.formError.set(null);
    this.editingId.set(item._id);
  }

  cancel(): void {
    this.editingId.set(null);
    this.formError.set(null);
  }

  save(): void {
    const payload = toPayload(this.form);
    if (!payload.name) {
      this.formError.set('Le nom est obligatoire.');
      return;
    }
    if (payload.code && this.usedCodes().has(payload.code)) {
      this.formError.set('Ce code est déjà utilisé par une autre fiche.');
      return;
    }
    const id = this.editingId();
    const request$ = id && id !== 'new' ? this.service.update(id, payload) : this.service.create(payload);
    this.saving.set(true);
    this.formError.set(null);
    request$.subscribe({
      next: () => {
        this.saving.set(false);
        this.editingId.set(null);
        this.notifications.showSuccess('Référentiel', id === 'new' ? 'Fiche créée.' : 'Fiche mise à jour.');
        this.load();
      },
      error: (err: HttpErrorResponse) => {
        this.saving.set(false);
        this.formError.set(err?.error?.message || "L'enregistrement a échoué.");
      },
    });
  }

  toggleActive(item: WasteReference): void {
    this.service.update(item._id, { active: !item.active }).subscribe({
      next: (updated) => this.items.update((list) => list.map((i) => (i._id === item._id ? { ...i, active: updated.active } : i))),
      error: (err: HttpErrorResponse) => this.notifications.showError('Référentiel', err?.error?.message || 'Modification impossible.'),
    });
  }

  async remove(item: WasteReference): Promise<void> {
    const ok = await this.confirm.confirm({
      title: 'Supprimer la fiche',
      message: `Supprimer « ${item.name} » ? Pour la masquer seulement, désactivez-la.`,
      confirmLabel: 'Supprimer',
      variant: 'danger',
    });
    if (!ok) return;
    this.service.remove(item._id).subscribe({
      next: () => {
        this.items.update((list) => list.filter((i) => i._id !== item._id));
        this.notifications.showSuccess('Référentiel', 'Fiche supprimée.');
      },
      error: (err: HttpErrorResponse) => this.notifications.showError('Référentiel', err?.error?.message || 'Suppression impossible.'),
    });
  }

  /** Nombre d'entrées non vides d'une liste saisie une par ligne. */
  nbLignes(texte: string): number {
    return texte.split('\n').filter((l) => l.trim()).length;
  }

  reinitialiserFiltres(): void {
    this.recherche.set('');
    this.filtreStatut.set('tous');
  }

  isMaterialIcon(icon: string | undefined): boolean {
    return /^[a-z0-9_]+$/.test(icon || '');
  }
}
