import { Component, EventEmitter, Input, OnInit, Output, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { withBreadcrumbTrail } from '../../../../shared/breadcrumb-trail.util';
import {
  DemandeAddress,
  DemandeCollecte,
  DemandeCollecteService,
  DemandeServiceLocation,
} from '../../../../services/demande-collecte.service';
import { AgencyService } from '../../../../services/agency.service';
import { NotificationService } from '../../../../services/notification.service';
import { ConfirmDialogService } from '../../../../services/confirm-dialog.service';
import { ScrollLockDirective } from '../../../../shared/scroll-lock.directive';
import { LoadingSpinnerComponent } from '../../../../components/loading-spinner/loading-spinner.component';

export type DemandeView = 'table' | 'cards';

const VIEW_STORAGE_KEY = 'agency.expressRequests.view';

export type DemandeFilter = 'pending' | 'accepted' | 'rejected' | 'cancelled' | 'all';

/** Étape du traitement d'une demande, de la réception au planning de suivi. */
export type DemandeStep = 'pending' | 'to_assign' | 'to_plan' | 'done' | 'rejected' | 'cancelled';

const WASTE_LABELS: Record<string, string> = {
  menagers: 'Ménagers',
  recyclables: 'Recyclables',
  verts: 'Déchets verts',
  encombrants: 'Encombrants',
  speciaux: 'Spéciaux',
};

const TEAM_STATUS_LABELS: Record<string, string> = {
  inactive: 'Inactive',
  on_mission: 'En mission',
  maintenance: 'En maintenance',
};

/**
 * Onglet « Demandes express » du tableau de bord de l'agence : passages
 * spontanés demandés par les clients (DemandeCollecte, distinct des
 * signalements). Toutes les demandes sont chargées en une fois ; filtres,
 * compteurs et recherche sont calculés localement.
 */
@Component({
  selector: 'app-agency-express-requests',
  standalone: true,
  imports: [CommonModule, FormsModule, ScrollLockDirective, LoadingSpinnerComponent],
  templateUrl: './express-requests.html',
  styleUrl: './express-requests.scss',
})
export class AgencyExpressRequests implements OnInit {
  private readonly demandeService = inject(DemandeCollecteService);
  private readonly agencyService = inject(AgencyService);
  private readonly notifications = inject(NotificationService);
  private readonly confirmDialog = inject(ConfirmDialogService);
  private readonly router = inject(Router);

  @Input({ required: true }) agencyId!: string;
  /** Nombre de demandes en attente, pour le badge de l'onglet. */
  @Output() pendingCount = new EventEmitter<number>();

  readonly demandes = signal<DemandeCollecte[]>([]);
  readonly loading = signal(false);
  readonly loaded = signal(false);
  readonly filter = signal<DemandeFilter>('pending');
  readonly search = signal('');
  readonly processingId = signal<string | null>(null);
  /** Vue tableau par défaut ; le choix de l'utilisateur est mémorisé. */
  readonly view = signal<DemandeView>(AgencyExpressRequests.storedView());

  readonly filters: { id: DemandeFilter; label: string }[] = [
    { id: 'pending', label: 'En attente' },
    { id: 'accepted', label: 'Acceptées' },
    { id: 'rejected', label: 'Refusées' },
    { id: 'cancelled', label: 'Annulées' },
    { id: 'all', label: 'Toutes' },
  ];

  readonly counts = computed(() => {
    const list = this.demandes();
    const c = { pending: 0, accepted: 0, rejected: 0, cancelled: 0, all: list.length, to_assign: 0, to_plan: 0, done: 0 };
    for (const d of list) {
      c[d.status]++;
      const step = this.step(d);
      if (step === 'to_assign' || step === 'to_plan' || step === 'done') c[step]++;
    }
    return c;
  });

  readonly visible = computed(() => {
    const filter = this.filter();
    const term = this.normalize(this.search());
    return this.demandes().filter((d) => {
      if (filter !== 'all' && d.status !== filter) return false;
      if (!term) return true;
      const haystack = this.normalize(
        [
          this.clientName(d),
          d.clientId?.phone,
          d.notes,
          this.wasteLabels(d).join(' '),
          this.location(d)?.name,
          this.addressLine(d),
        ].join(' '),
      );
      return haystack.includes(term);
    });
  });

  ngOnInit(): void {
    this.reload();
  }

  reload(): void {
    if (!this.agencyId) return;
    this.loading.set(true);
    this.demandeService.listForAgency(this.agencyId).subscribe({
      next: (response) => {
        this.demandes.set(response?.data || []);
        this.pendingCount.emit(this.counts().pending);
        this.loading.set(false);
        this.loaded.set(true);
      },
      error: (error) => {
        console.error('Erreur lors du chargement des demandes de collecte express :', error);
        this.notifications.showError('Erreur', 'Impossible de charger les demandes de collecte express. Veuillez réessayer.');
        this.loading.set(false);
        this.loaded.set(true);
      },
    });
  }

  setFilter(filter: DemandeFilter): void {
    this.filter.set(filter);
  }

  setView(view: DemandeView): void {
    this.view.set(view);
    try {
      localStorage.setItem(VIEW_STORAGE_KEY, view);
    } catch {
      /* stockage indisponible : le choix vaut pour la session */
    }
  }

  private static storedView(): DemandeView {
    try {
      return localStorage.getItem(VIEW_STORAGE_KEY) === 'cards' ? 'cards' : 'table';
    } catch {
      return 'table';
    }
  }

  // ─── Lecture d'une demande ────────────────────────────────────────────

  step(d: DemandeCollecte): DemandeStep {
    if (d.status === 'pending') return 'pending';
    if (d.status === 'rejected') return 'rejected';
    if (d.status === 'cancelled') return 'cancelled';
    if (!d.collecteId?.executedByTeamId) return 'to_assign';
    if (!d.collecteId?.code) return 'to_plan';
    return 'done';
  }

  statusLabel(d: DemandeCollecte): string {
    return { pending: 'En attente', accepted: 'Acceptée', rejected: 'Refusée', cancelled: 'Annulée' }[d.status];
  }

  clientName(d: DemandeCollecte): string {
    const c = d.clientId;
    if (!c || typeof c !== 'object') return 'Client inconnu';
    return [c.firstName, c.lastName].filter(Boolean).join(' ') || 'Client inconnu';
  }

  initials(d: DemandeCollecte): string {
    const c = d.clientId || {};
    return ((c.firstName?.[0] || '') + (c.lastName?.[0] || '')).toUpperCase() || '?';
  }

  wasteLabels(d: DemandeCollecte): string[] {
    return (d.wasteTypes || []).map((w) => WASTE_LABELS[w] || w);
  }

  location(d: DemandeCollecte): DemandeServiceLocation | null {
    const loc = d.serviceLocationId;
    return loc && typeof loc === 'object' ? loc : null;
  }

  /** Adresse du lieu choisi, sinon celle du compte client. */
  addressLine(d: DemandeCollecte): string {
    const address: DemandeAddress | undefined = this.location(d)?.address || d.clientId?.address;
    if (!address) return '';
    return [address.street, address.neighborhood, address.sector, address.arrondissement, address.city]
      .filter((part) => !!part && String(part).trim())
      .join(', ');
  }

  /** Date souhaitée dépassée (avant aujourd'hui) ou du jour, pour les demandes encore ouvertes. */
  dateUrgency(d: DemandeCollecte): 'late' | 'today' | null {
    const step = this.step(d);
    if (!d.requestedDate || (step !== 'pending' && step !== 'to_assign' && step !== 'to_plan')) return null;
    const wanted = new Date(d.requestedDate);
    const today = new Date();
    const key = (x: Date) => x.getFullYear() * 10000 + x.getMonth() * 100 + x.getDate();
    if (key(wanted) < key(today)) return 'late';
    if (key(wanted) === key(today)) return 'today';
    return null;
  }

  /** « il y a 5 min », « il y a 3 h », « il y a 2 j ». */
  ago(date: string): string {
    const minutes = Math.max(0, Math.floor((Date.now() - new Date(date).getTime()) / 60000));
    if (minutes < 1) return "à l'instant";
    if (minutes < 60) return `il y a ${minutes} min`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `il y a ${hours} h`;
    return `il y a ${Math.floor(hours / 24)} j`;
  }

  private normalize(value: string): string {
    return (value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  }

  /** Identifiant du planning de suivi : la collecte le porte dans `code`. */
  planningId(d: DemandeCollecte): string | null {
    const code: any = d.collecteId?.code;
    return (typeof code === 'object' ? code?._id : code) || null;
  }

  openPlanning(d: DemandeCollecte): void {
    const id = this.planningId(d);
    if (!id) return;
    this.router.navigate(['/planning/detail', id], withBreadcrumbTrail([
      { label: 'Demandes express', route: '/dashboard/agency', queryParams: { tab: 'demandes' } },
    ]));
  }

  // ─── Actions ──────────────────────────────────────────────────────────

  accept(d: DemandeCollecte): void {
    if (this.processingId()) return;
    this.processingId.set(d._id);
    this.demandeService.accept(d._id).subscribe({
      next: () => {
        this.notifications.showSuccess('Demande acceptée', 'La collecte a été planifiée pour le client');
        this.processingId.set(null);
        this.reload();
      },
      error: (error) => {
        this.notifications.showError('Erreur', error?.error?.error?.message || "Impossible d'accepter cette demande");
        this.processingId.set(null);
      },
    });
  }

  async reject(d: DemandeCollecte): Promise<void> {
    if (this.processingId()) return;
    // Motif optionnel côté backend (services/demandeCollecte.js::rejectDemande).
    const reason = await this.confirmDialog.confirmWithInput({
      title: 'Refuser cette demande ?',
      message: 'Vous pouvez indiquer un motif de refus, il sera communiqué au client.',
      variant: 'danger',
      confirmLabel: 'Refuser',
      inputField: { placeholder: 'Motif du refus (optionnel)' },
    });
    if (reason === null) return;
    this.processingId.set(d._id);
    this.demandeService.reject(d._id, reason).subscribe({
      next: () => {
        this.notifications.showSuccess('Demande refusée', 'Le client a été notifié');
        this.processingId.set(null);
        this.reload();
      },
      error: (error) => {
        this.notifications.showError('Erreur', error?.error?.error?.message || 'Impossible de refuser cette demande');
        this.processingId.set(null);
      },
    });
  }

  createPlanning(d: DemandeCollecte): void {
    if (this.processingId()) return;
    this.processingId.set(d._id);
    this.demandeService.createPlanning(d._id).subscribe({
      next: () => {
        this.notifications.showSuccess('Planning créé', 'Le planning de suivi a été créé et le client notifié');
        this.processingId.set(null);
        this.reload();
      },
      error: (error) => {
        this.notifications.showError('Erreur', error?.error?.error?.message || 'Impossible de créer le planning de suivi');
        this.processingId.set(null);
      },
    });
  }

  // ─── Affectation à une équipe ─────────────────────────────────────────

  readonly pickerTarget = signal<DemandeCollecte | null>(null);
  readonly teams = signal<any[]>([]);
  readonly loadingTeams = signal(false);
  selectedTeamId = '';

  openTeamPicker(d: DemandeCollecte): void {
    this.pickerTarget.set(d);
    this.selectedTeamId = d.collecteId?.executedByTeamId?._id ?? '';
    this.teams.set([]);
    this.loadingTeams.set(true);
    this.agencyService.getTeamsV2$(this.agencyId).subscribe({
      next: (teams) => {
        this.teams.set(teams || []);
        this.loadingTeams.set(false);
      },
      error: () => this.loadingTeams.set(false),
    });
  }

  closeTeamPicker(): void {
    this.pickerTarget.set(null);
    this.selectedTeamId = '';
  }

  isTeamAvailable(team: any): boolean {
    return !team?.status || team.status === 'active';
  }

  teamStatusLabel(team: any): string {
    return TEAM_STATUS_LABELS[team?.status] || 'Indisponible';
  }

  confirmAssignTeam(): void {
    const target = this.pickerTarget();
    if (!target || !this.selectedTeamId) return;
    this.processingId.set(target._id);
    this.demandeService.assignTeam(target._id, this.selectedTeamId).subscribe({
      next: () => {
        this.notifications.showSuccess('Équipe assignée', "L'équipe a été notifiée");
        this.processingId.set(null);
        this.closeTeamPicker();
        this.reload();
      },
      error: (error) => {
        this.notifications.showError('Erreur', error?.error?.error?.message || "Impossible d'assigner cette équipe");
        this.processingId.set(null);
      },
    });
  }
}
