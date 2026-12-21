import {
  Component, OnInit, OnDestroy, signal, computed, inject,
  ViewChild, ElementRef,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { finalize } from 'rxjs';
import { RouterLink, ActivatedRoute, Router } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';
import { ToastModule } from 'primeng/toast';
import { TooltipModule } from 'primeng/tooltip';
import { MessageService } from 'primeng/api';
import * as L from 'leaflet';
import { TeamService } from '../../services/team.service';
import { TeamForm } from '../../components/team-form/team-form';
import { Team, TeamFormData, TeamStatus, TeamMember, TeamMembershipEntry, memberFonctionLabel } from '../../models/team.model';
import {
  teamStatusColor, teamStatusLabel,
  vehicleStatusColor, vehicleStatusLabel,
  vehicleTypeLabel,
  missionStatusColor, missionStatusLabel,
} from '../../models/team-labels';
import { formatFrDate } from '../../../../shared/format.util';
import { normalizePhone } from '../../../../shared/phone.util';
import { Breadcrumb, BreadcrumbItem } from '../../../../shared/breadcrumb/breadcrumb';
import { AuthService } from '../../../../services/auth.service';
import { dashboardRouteForRole, dashboardLabelForRole } from '../../../../shared/notification-route.util';
import { ConfirmDialogService } from '../../../../services/confirm-dialog.service';

@Component({
  selector: 'app-team-detail',
  standalone: true,
  imports: [CommonModule, RouterLink, MatIconModule, ToastModule, TooltipModule, TeamForm, Breadcrumb],
  providers: [MessageService],
  templateUrl: './team-detail.html',
  styleUrl: './team-detail.scss',
})
export class TeamDetail implements OnInit, OnDestroy {
  @ViewChild('mapEl') mapElRef!: ElementRef<HTMLDivElement>;

  private route  = inject(ActivatedRoute);
  private router = inject(Router);
  readonly svc   = inject(TeamService);
  private msg    = inject(MessageService);
  private auth   = inject(AuthService);
  private confirmDialog = inject(ConfirmDialogService);

  private leafletMap!: L.Map;

  isLoading   = signal(true);
  notFound    = signal(false);
  team        = signal<Team | null>(null);

  breadcrumbItems = computed<BreadcrumbItem[]>(() => [
    { label: dashboardLabelForRole(this.auth.getCurrentUser()?.role), route: dashboardRouteForRole(this.auth.getCurrentUser()?.role), icon: 'home' },
    { label: 'Équipes', route: '/teams/list' },
    { label: this.team()?.code ?? 'Détail équipe' },
  ]);

  /** Chemin réel à transmettre au détail d'un planning ouvert depuis l'onglet
   * "Missions" de cette équipe — voir shared/breadcrumb-trail.util.ts. */
  missionBreadcrumbState(): { breadcrumbTrail: BreadcrumbItem[] } {
    const t = this.team();
    return {
      breadcrumbTrail: [
        { label: 'Équipes', route: '/teams/list' },
        { label: t?.code ?? 'Détail équipe', route: t ? ['/teams/detail', t.id] : '/teams/list' },
      ],
    };
  }
  activeTab   = signal<'members' | 'vehicle' | 'zones' | 'missions' | 'history'>('members');

  // T20 — historique des affectations, chargé à la première ouverture de l'onglet.
  history        = signal<TeamMembershipEntry[] | null>(null);
  historyLoading = signal(false);
  historyError   = signal<string | null>(null);
  missionsViewMode = signal<'card' | 'table'>('table');
  formOpen    = signal(false);
  formSaving  = signal(false);

  statusColor = computed(() => teamStatusColor(this.team()?.status ?? ''));
  statusLabel = computed(() => this.team() ? teamStatusLabel(this.team()!.status) : '—');
  availableMembers = computed(() => this.team()?.members.filter(m => m.availability === 'disponible').length ?? 0);

  /** Véhicules non assignés + véhicule actuel de l'équipe (pour le formulaire d'édition). */
  vehiclesForForm = computed(() => {
    const unassigned = this.svc.unassignedVehicles();
    const current    = this.team()?.vehicle;
    if (!current) return unassigned;
    const alreadyIn  = unassigned.some(v => v.id === current.id);
    if (alreadyIn) return unassigned;
    return [
      { id: current.id, plate: current.plate, model: current.model, type: current.type, capacityTons: current.capacityTons, status: current.status },
      ...unassigned,
    ];
  });

  ngOnInit(): void {
    const id = this.route.snapshot.paramMap.get('id') ?? '';

    // Charge véhicules et zones pour le formulaire d'édition
    this.svc.loadUnassignedVehiclesFromApi();
    this.svc.loadAvailableZonesFromApi();

    // Check local cache first for instant display
    const cached = this.svc.getById(id);
    if (cached) {
      this.team.set(cached);
      setTimeout(() => {
        this.isLoading.set(false);
        if (this.mapElRef?.nativeElement) this._initMap();
      }, 300);
    }

    
    this.svc.getTeamV2(id).subscribe({
      next: team => {
        this.team.set(team);
        if (!cached) {
          setTimeout(() => {
            this.isLoading.set(false);
            if (this.mapElRef?.nativeElement) this._initMap();
          }, 300);
        }
      },
      error: () => {
        if (!cached) {
          this.notFound.set(true);
          this.isLoading.set(false);
        }
      },
    });
  }

  ngOnDestroy(): void {
    if (this.leafletMap) this.leafletMap.remove();
  }

  // ── Tab ───────────────────────────────────────────────────
  setTab(t: 'members' | 'vehicle' | 'zones' | 'missions' | 'history'): void {
    this.activeTab.set(t);
    if (t === 'zones' && !this.leafletMap) {
      setTimeout(() => this._initMap(), 100);
    }
    if (t === 'history' && this.history() === null && !this.historyLoading()) {
      this.loadHistory();
    }
  }

  loadHistory(): void {
    const t = this.team();
    if (!t) return;
    this.historyLoading.set(true);
    this.historyError.set(null);
    this.svc.getMembershipHistory(t.id).pipe(finalize(() => this.historyLoading.set(false))).subscribe({
      next: rows => this.history.set(rows),
      error: err => this.historyError.set(err?.error?.message ?? 'Impossible de charger l\'historique'),
    });
  }

  historyReasonLabel(e: TeamMembershipEntry): string {
    if (!e.leftAt) return 'Toujours membre';
    return e.leftReason === 'equipe_supprimee' ? 'Équipe supprimée' : 'Retiré de l\'équipe';
  }

  // ── Actions ───────────────────────────────────────────────
  statusMenuOpen = false;
  readonly allStatuses: { value: 'active' | 'inactive' | 'maintenance'; label: string; icon: string; color: string }[] = [
    { value: 'active',      label: 'Active',       icon: 'check_circle',  color: '#16a34a' },
    { value: 'inactive',    label: 'Inactive',     icon: 'cancel',        color: '#94a3b8' },
    { value: 'maintenance', label: 'Maintenance',  icon: 'build',         color: '#ef4444' },
  ];

  toggleStatus(): void {
    const t = this.team();
    if (!t) return;
    const next: 'active' | 'inactive' = t.status === 'active' ? 'inactive' : 'active';
    this.changeStatus(next);
  }

  isChangingStatus = false;
  changeStatus(status: 'active' | 'inactive' | 'maintenance'): void {
    if (this.isChangingStatus) return;
    const t = this.team();
    if (!t) return;
    this.statusMenuOpen = false;
    this.isChangingStatus = true;
    this.svc.changeStatus(t.id, status).pipe(finalize(() => this.isChangingStatus = false)).subscribe({
      next: updated => {
        this.team.set(updated);
        const labels: Record<TeamStatus, string> = {
          active: 'activée', inactive: 'désactivée',
          on_mission: 'mise en mission', maintenance: 'mise en maintenance',
        };
        this.msg.add({ severity: 'info', summary: 'Statut', detail: `${updated.name} ${labels[updated.status]}` });
      },
      error: err => {
        const detail = err?.error?.error?.message ?? 'Impossible de modifier le statut';
        this.msg.add({ severity: 'error', summary: 'Erreur', detail });
      },
    });
  }

  onFormSave(data: TeamFormData): void {
    if (this.formSaving()) return;
    const t = this.team();
    if (!t) return;
    const vehicle = data.vehicleId
      ? this.svc.availableVehicles().find(v => v.id === data.vehicleId)
      : undefined;
    const zones = (data.zoneIds ?? [])
      .map(id => this.svc.availableZones().find(z => z.id === id))
      .filter(Boolean) as any[];
    // `_id` vide = nouveau membre (ne jamais lui prêter l'identifiant d'un autre membre
    // d'après sa position dans la liste) ; `userId` = compte choisi.
    const members: TeamMember[] = (data.members ?? []).map((m, i) => ({
      id:           m._id && !m._id.startsWith('LOCAL-') ? m._id : `LOCAL-${Date.now()}-${i}`,
      userId:       m.userId || null,
      name:         m.name,
      phone:        normalizePhone(m.phone),
      role:         m.role,
      fonction:     m.fonction ?? null,
      availability: 'disponible' as const,
      joinedAt:     t.members.find(x => x.id === m._id)?.joinedAt ?? new Date().toISOString().split('T')[0],
    }));
    this.formSaving.set(true);
    this.svc.updateV2(t.id, {
      name:        data.name,
      color:       data.color,
      status:      data.status as TeamStatus,
      description: data.description,
      members,
      zones,
      vehicle: vehicle
        ? { ...vehicle, lastMaintenance: t.vehicle?.lastMaintenance ?? '—', fuelLevel: t.vehicle?.fuelLevel ?? 80, mileage: t.vehicle?.mileage ?? 0 }
        : undefined,
    }).pipe(finalize(() => this.formSaving.set(false))).subscribe({
      next: updated => {
        this.team.set(updated);
        this.msg.add({ severity: 'success', summary: 'Sauvegardé', detail: `${updated.name} mis à jour` });
        this.formOpen.set(false);
        this.history.set(null); // la composition a pu changer : l'historique sera rechargé
      },
      error: err => {
        // L'API des équipes renvoie { message } (ex. 409 T19 : membre déjà dans une autre équipe).
        const detail = err?.error?.message ?? err?.error?.error?.message ?? 'Impossible de mettre à jour';
        this.msg.add({ severity: 'error', summary: 'Erreur', detail });
      },
    });
  }

  isDeletingTeam = false;
  async doDelete(): Promise<void> {
    if (this.isDeletingTeam) return;
    const t = this.team();
    if (!t) return;
    const ok = await this.confirmDialog.confirm({
      title: `Supprimer ${t.name} ?`,
      message: 'Cette équipe et toutes ses données seront supprimées définitivement.',
      variant: 'danger',
      confirmLabel: 'Supprimer',
    });
    if (!ok) return;
    this.isDeletingTeam = true;
    this.svc.delete(t.id).pipe(finalize(() => this.isDeletingTeam = false)).subscribe({
      next: () => {
        this.router.navigate(['/teams/list']);
      },
      error: err => {
        const detail = err?.error?.error?.message ?? 'Impossible de supprimer';
        this.msg.add({ severity: 'error', summary: 'Erreur', detail });
      },
    });
  }

  // ── UI helpers ────────────────────────────────────────────
  readonly fonctionLabel = memberFonctionLabel;

  roleLabel(r: string): string {
    return ({ manager:'Manager', collector:'Collecteur' } as Record<string,string>)[r] ?? r;
  }
  roleColor(r: string): string {
    return ({ manager:'#3b82f6', collector:'#16a34a' } as Record<string,string>)[r] ?? '#64748b';
  }
  availabilityColor(a: string): string {
    return ({ disponible:'#16a34a', occupe:'#f59e0b', absent:'#ef4444' } as Record<string,string>)[a] ?? '#94a3b8';
  }
  availabilityLabel(a: string): string {
    return ({ disponible:'Disponible', occupe:'Occupé', absent:'Absent' } as Record<string,string>)[a] ?? a;
  }
  vehicleStatusColor(s: string): string {
    return vehicleStatusColor(s);
  }
  vehicleStatusLabel(s: string): string {
    return vehicleStatusLabel(s);
  }
  missionStatusColor(s: string): string {
    return missionStatusColor(s);
  }
  missionStatusLabel(s: string): string {
    return missionStatusLabel(s);
  }
  formatMissionDate(date: string): string {
    if (!date) return '—';
    const datePart = date.includes('T') ? date.split('T')[0] : date;
    const parts = datePart.split('-');
    if (parts.length !== 3) return date;
    const d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
    return d.toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' });
  }
  formatMaintenance(val: string | null | undefined): string {
    if (!val) return 'Aucune révision';
    return formatFrDate(val);
  }
  workloadColor(w: number): string {
    if (w >= 80) return '#ef4444';
    if (w >= 50) return '#f59e0b';
    return '#16a34a';
  }
  fuelColor(f: number): string {
    if (f <= 20) return '#ef4444';
    if (f <= 40) return '#f59e0b';
    return '#16a34a';
  }
  vehicleTypeLabel(t: string): string {
    return vehicleTypeLabel(t);
  }
  /** Nom de la zone assignée à un membre (résolu depuis team().zones), ou '' si non affecté. */
  memberZoneName(m: TeamMember): string {
    if (!m.zoneId) return '';
    return this.team()?.zones.find(z => z.id === m.zoneId)?.name ?? '';
  }
  /** Immatriculation du véhicule assigné à un membre, si celui-ci correspond au véhicule de l'équipe. */
  memberVehiclePlate(m: TeamMember): string {
    const vehicle = this.team()?.vehicle;
    if (!m.vehicleId || !vehicle || vehicle.id !== m.vehicleId) return '';
    return vehicle.plate;
  }

  // ── Map ───────────────────────────────────────────────────
  // Utilise les coordonnées réelles des quartiers (Neighbourhood.latitude/longitude,
  // renvoyées par le backend sur team.zones[].lat/lng). Aucune position n'est
  // affichée pour une zone qui n'a pas de coordonnées réelles en base — pas de
  // repli sur une position inventée. Il n'existe pas de suivi GPS en temps réel
  // de l'équipe dans le backend, donc aucun marqueur "position actuelle" n'est affiché.
  private _initMap(): void {
    if (this.leafletMap || !this.mapElRef?.nativeElement) return;
    const t = this.team();
    const zonesWithCoords = (t?.zones ?? []).filter(
      (z): z is typeof z & { lat: number; lng: number } => z.lat != null && z.lng != null
    );

    const defaultCenter: [number, number] = [12.3714, -1.5197]; // Ouagadougou, utilisé uniquement si aucune zone n'a de coordonnées
    const center: [number, number] = zonesWithCoords.length
      ? [zonesWithCoords[0].lat, zonesWithCoords[0].lng]
      : defaultCenter;

    this.leafletMap = L.map(this.mapElRef.nativeElement, { center, zoom: 13 });
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '© OpenStreetMap', maxZoom: 19,
    }).addTo(this.leafletMap);

    const points: [number, number][] = [];
    zonesWithCoords.forEach(z => {
      const pos: [number, number] = [z.lat, z.lng];
      points.push(pos);
      L.circle(pos, { radius: 500, color: t?.color ?? '#3b82f6', fillColor: t?.color ?? '#3b82f6', fillOpacity: 0.1, weight: 2 })
        .bindTooltip(z.name).addTo(this.leafletMap);
      L.circleMarker(pos, { radius: 8, fillColor: t?.color ?? '#3b82f6', color: '#fff', weight: 2, fillOpacity: 1 })
        .bindTooltip(`${z.name} – ${z.householdsCount} ménages`).addTo(this.leafletMap);
    });

    if (points.length > 1) {
      this.leafletMap.fitBounds(L.latLngBounds(points), { padding: [40, 40] });
    }
  }
}
