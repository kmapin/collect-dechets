import {
  Component, inject, signal, computed, effect,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import {
  ReactiveFormsModule, FormBuilder, Validators, FormArray, AbstractControl,
} from '@angular/forms';
import { MatIconModule } from '@angular/material/icon';
import { ToastModule } from 'primeng/toast';
import { TooltipModule } from 'primeng/tooltip';
import { MessageService } from 'primeng/api';
import { debounceTime } from 'rxjs/operators';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { TeamService } from '../../services/team.service';
import { MemberRole, TeamStatus, TeamMember, MemberFonction, MEMBER_FONCTIONS } from '../../models/team.model';
import { Breadcrumb, BreadcrumbItem } from '../../../../shared/breadcrumb/breadcrumb';
import { AuthService } from '../../../../services/auth.service';
import { dashboardRouteForRole, dashboardLabelForRole } from '../../../../shared/notification-route.util';
import { PhoneInputDirective } from '../../../../shared/phone-input.directive';
import { normalizePhone } from '../../../../shared/phone.util';
import {
  vehicleTypeIcon, vehicleStatusColor, vehicleStatusLabel,
} from '../../models/team-labels';

// ── Interfaces ────────────────────────────────────────────────────────────────
interface CandidateMember { id: string; name: string; phone: string; role: MemberRole; label: string; }

// ── Constants ─────────────────────────────────────────────────────────────────
const TEAM_COLORS = [
  '#3b82f6','#16a34a','#f59e0b','#ef4444','#8b5cf6',
  '#06b6d4','#ec4899','#d97706','#64748b','#0f172a',
];

const WORK_DAYS = [
  { key: 'lun', label: 'Lun' }, { key: 'mar', label: 'Mar' },
  { key: 'mer', label: 'Mer' }, { key: 'jeu', label: 'Jeu' },
  { key: 'ven', label: 'Ven' }, { key: 'sam', label: 'Sam' },
  { key: 'dim', label: 'Dim' },
];

const STEPS = [
  { key: 0, label: 'Infos de base',   icon: 'info'          },
  { key: 1, label: 'Véhicule & Zone', icon: 'local_shipping' },
  { key: 2, label: 'Membres',         icon: 'group'          },
  { key: 3, label: 'Aperçu',          icon: 'preview'        },
];

const DRAFT_KEY = 'sahelys-team-create-draft';

@Component({
  selector: 'app-team-create',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, MatIconModule, ToastModule, TooltipModule, Breadcrumb, PhoneInputDirective],
  providers: [MessageService],
  templateUrl: './team-create.html',
  styleUrl: './team-create.scss',
})
export class TeamCreate {
  private fb      = inject(FormBuilder);
  private router  = inject(Router);
  readonly svc    = inject(TeamService);
  private auth    = inject(AuthService);

  readonly breadcrumbItems: BreadcrumbItem[] = [
    { label: dashboardLabelForRole(this.auth.getCurrentUser()?.role), route: dashboardRouteForRole(this.auth.getCurrentUser()?.role), icon: 'home' },
    { label: 'Équipes', route: '/teams/list' },
    { label: 'Nouvelle équipe' },
  ];
  private msg     = inject(MessageService);

  // ── Constants exposed to template ────────────────────────────
  readonly steps       = STEPS;
  readonly teamColors  = TEAM_COLORS;
  readonly workDayList = WORK_DAYS;

  // Personnel réel de l'agence (API). Plus de liste fictive de secours : des noms
  // inventés pouvaient être choisis et enregistrés comme membres.
  apiCandidates = signal<CandidateMember[]>([]);
  readonly fonctions = MEMBER_FONCTIONS;

  get candidates() { return this.apiCandidates(); }
  readonly roles: { value: MemberRole; label: string; icon: string }[] = [
    { value: 'manager',   label: 'Manager',    icon: 'manage_accounts' },
    { value: 'collector', label: 'Collecteur', icon: 'recycling'       },
  ];

  // ── UI Signals ───────────────────────────────────────────────
  currentStep          = signal(0);
  memberSearch         = signal('');
  zoneSearch           = signal('');
  saving               = signal(false);
  autosaveStatus       = signal<'idle' | 'saving' | 'saved'>('idle');
  hasDraft             = signal(!!localStorage.getItem(DRAFT_KEY));
  selectedCandidateIds = signal<string[]>([]);

  // ── Form ─────────────────────────────────────────────────────
  form = this.fb.group({
    // Step 1
    name:        ['', [Validators.required, Validators.minLength(3), Validators.maxLength(50)]],
    // T15 — le chef d'équipe n'est plus saisi à la main : c'est le membre de fonction
    // « superviseur » (étape Membres) ; le serveur en recopie le nom et le téléphone.
    status:      ['active' as TeamStatus, Validators.required],
    color:       [TEAM_COLORS[0]],
    description: [''],
    // Step 2 — T15 : véhicule et au moins une zone obligatoires
    vehicleId: ['', Validators.required],
    zoneIds:   [[] as string[], Validators.required],
    // Step 3
    members:     this.fb.array<ReturnType<TeamCreate['_memberGroup']>>([]),
    maxCapacity: [8, [Validators.required, Validators.min(1), Validators.max(30)]],
    workDays:    [['lun', 'mar', 'mer', 'jeu', 'ven'] as string[]],
    startTime:   ['06:00'],
    endTime:     ['14:00'],
    // Step 4
    notes: [''],
  });

  get membersArray(): FormArray { return this.form.get('members') as FormArray; }

  // Reactive Forms ne sont PAS des signaux : lire form.get(x).value/.valid dans un
  // computed() ne crée aucune dépendance suivie par Angular, donc ces computed ne se
  // recalculaient jamais après la première évaluation (bouton "Suivant" bloqué en
  // permanence dès que le formulaire était modifié). formLive() n'est là que pour être
  // lu au début de chaque computed concerné, afin de forcer sa réévaluation à chaque
  // changement du formulaire (valeur OU validité — .push()/.removeAt() sur membersArray
  // déclenchent aussi valueChanges sur le FormGroup parent).
  private formLive = toSignal(this.form.valueChanges, { initialValue: this.form.value });

  // ── Computed ─────────────────────────────────────────────────
  /** Nom de l'équipe qui détient déjà ce véhicule, sinon null — même vérification que
   * team-form.ts::assignedTeamName (le drawer de création/édition rapide). Pas d'équipe
   * à exclure ici : on est en création, aucune équipe existante n'est "la nôtre". */
  assignedTeamName(vehicleId: string): string | null {
    const other = this.svc.teams().find(t => t.vehicle?.id === vehicleId);
    return other ? other.name : null;
  }
  assignedVehicleTooltip(vehicleId: string): string {
    const name = this.assignedTeamName(vehicleId);
    return name ? `Déjà assigné à l'équipe « ${name} »` : '';
  }

  vehicleConflict = computed(() => {
    this.formLive();
    const vid = this.form.get('vehicleId')?.value;
    if (!vid) return null;
    const assignedTo = this.assignedTeamName(vid);
    if (assignedTo) return `Ce véhicule est déjà assigné à l'équipe « ${assignedTo} »`;
    const v = this.svc.availableVehicles().find(x => x.id === vid);
    if (!v) return null;
    if (v.status === 'maintenance')  return `${v.plate} est en maintenance`;
    if (v.status === 'hors_service') return `${v.plate} est hors service`;
    if (v.status === 'en_service')   return `${v.plate} est déjà en service`;
    return null;
  });

  selectedVehicle = computed(() => {
    this.formLive();
    const vid = this.form.get('vehicleId')?.value;
    return this.svc.availableVehicles().find(v => v.id === vid) ?? null;
  });

  filteredCandidates = computed(() => {
    const q = this.memberSearch().toLowerCase();
    if (!q) return this.candidates;
    return this.candidates.filter(c =>
      c.name.toLowerCase().includes(q) || c.label.toLowerCase().includes(q)
    );
  });

  filteredZones = computed(() => {
    const q = this.zoneSearch().toLowerCase();
    if (!q) return this.svc.availableZones();
    return this.svc.availableZones().filter(z =>
      z.name.toLowerCase().includes(q) || z.ville.toLowerCase().includes(q)
    );
  });

  selectedZones = computed(() => {
    this.formLive();
    const ids = (this.form.get('zoneIds')?.value ?? []) as string[];
    return this.svc.availableZones().filter(z => ids.includes(z.id));
  });

  /** T15, T18 — exactement un chef d'équipe, au plus un chauffeur ; null si la composition est valide. */
  compositionError = computed(() => {
    this.formLive();
    const fonctions = this.membersArray.controls.map(c => c.get('fonction')?.value);
    const chefs = fonctions.filter(f => f === 'superviseur').length;
    if (chefs === 0) return "Désignez un chef d'équipe parmi les membres.";
    if (chefs > 1) return "Une équipe ne compte qu'un seul chef d'équipe.";
    if (fonctions.filter(f => f === 'chauffeur').length > 1) return "Une équipe ne compte qu'un seul chauffeur.";
    return null;
  });

  stepValidity = computed(() => {
    this.formLive();
    return [
      this.form.get('name')!.valid,
      !!this.form.get('vehicleId')!.value && !this.vehicleConflict()
        && ((this.form.get('zoneIds')!.value ?? []) as string[]).length > 0,
      this.membersArray.length > 0 && !this.compositionError(),
      true,
    ];
  });

  constructor() {
    // Load real collectors from API for step 3 member selection
    this.svc.loadCollectors();
    // Load vehicles and zones from API for step 2
    this.svc.loadAvailableVehiclesFromApi();
    this.svc.loadAvailableZonesFromApi();
    // Toutes les équipes existantes — nécessaire pour vehicleConflict() ci-dessous
    // (même vérification "véhicule déjà assigné à une équipe" que team-form.ts,
    // le drawer de création/édition rapide).
    this.svc.loadTeams();
    // Recopie réactive de svc.collectors() (API réelle) vers apiCandidates, dès que la
    // liste arrive — remplace un ancien setTimeout(1500) qui devinait le délai réseau.
    this._syncCandidatesFromApi();

    // Autosave on form changes
    this.form.valueChanges.pipe(
      debounceTime(1500),
      takeUntilDestroyed(),
    ).subscribe(() => {
      this.autosaveStatus.set('saving');
      localStorage.setItem(DRAFT_KEY, JSON.stringify(this.form.getRawValue()));
      setTimeout(() => this.autosaveStatus.set('saved'), 400);
    });
  }

  // ── Draft ────────────────────────────────────────────────────
  loadDraft(): void {
    const raw = localStorage.getItem(DRAFT_KEY);
    if (!raw) return;
    try {
      const data = JSON.parse(raw);
      const { members, ...rest } = data;
      this.form.patchValue(rest);
      this.membersArray.clear();
      if (Array.isArray(members)) {
        members.forEach((m: any) => this.membersArray.push(this._memberGroup(m.userId ?? '', m.name, m.phone, m.role, m.fonction ?? null)));
        this.selectedCandidateIds.set(members.map((m: any) => m.userId).filter(Boolean));
      }
      this.hasDraft.set(false);
      this.msg.add({ severity: 'info', summary: 'Brouillon restauré', detail: 'Formulaire chargé depuis la sauvegarde' });
    } catch { /* ignore corrupt draft */ }
  }

  discardDraft(): void {
    localStorage.removeItem(DRAFT_KEY);
    this.hasDraft.set(false);
  }

  // ── Step navigation ──────────────────────────────────────────
  isStepComplete(i: number): boolean { return this.stepValidity()[i]; }

  goToStep(i: number): void {
    if (i < this.currentStep() || this.isStepComplete(this.currentStep())) {
      this.currentStep.set(i);
    }
  }
  nextStep(): void {
    if (this.currentStep() >= this.steps.length - 1) return;
    if (!this.isStepComplete(this.currentStep())) {
      this.form.markAllAsTouched();
      return;
    }
    this.currentStep.update(s => s + 1);
  }
  prevStep(): void { if (this.currentStep() > 0) this.currentStep.update(s => s - 1); }

  // ── Vehicle & Zone ───────────────────────────────────────────
  toggleZone(id: string): void {
    const ids = [...((this.form.get('zoneIds')?.value ?? []) as string[])];
    const idx = ids.indexOf(id);
    if (idx >= 0) ids.splice(idx, 1); else ids.push(id);
    this.form.get('zoneIds')!.setValue(ids);
  }
  isZoneSelected(id: string): boolean {
    return ((this.form.get('zoneIds')?.value ?? []) as string[]).includes(id);
  }

  // ── Members ──────────────────────────────────────────────────
  toggleCandidate(c: CandidateMember): void {
    if (this.selectedCandidateIds().includes(c.id)) {
      this.selectedCandidateIds.update(l => l.filter(id => id !== c.id));
      const idx = this.membersArray.controls
        .findIndex(ctrl => ctrl.get('userId')?.value === c.id);
      if (idx >= 0) this.membersArray.removeAt(idx);
    } else {
      this.selectedCandidateIds.update(l => [...l, c.id]);
      this.membersArray.push(this._memberGroup(c.id, c.name, c.phone, c.role));
    }
  }
  isCandidateSelected(id: string): boolean { return this.selectedCandidateIds().includes(id); }

  addCustomMember(): void { this.membersArray.push(this._memberGroup()); }

  removeMember(i: number): void {
    const userId = this.membersArray.at(i).get('userId')?.value;
    if (userId) this.selectedCandidateIds.update(l => l.filter(x => x !== userId));
    this.membersArray.removeAt(i);
  }

  /** T15, T18 — donner une fonction la retire au membre qui l'avait (un seul chef, un seul chauffeur). */
  setFonction(i: number, fonction: MemberFonction | ''): void {
    const value = fonction || null;
    if (value) {
      this.membersArray.controls.forEach((c, j) => {
        if (j !== i && c.get('fonction')?.value === value) c.get('fonction')!.setValue(null);
      });
    }
    this.membersArray.at(i).get('fonction')!.setValue(value);
  }

  memberWithFonction(fonction: MemberFonction): { name: string; phone: string } | null {
    this.formLive();
    const ctrl = this.membersArray.controls.find(c => c.get('fonction')?.value === fonction);
    return ctrl ? { name: ctrl.get('name')?.value ?? '', phone: ctrl.get('phone')?.value ?? '' } : null;
  }

  private _memberGroup(userId = '', name = '', phone = '', role: MemberRole = 'collector', fonction: MemberFonction | null = null) {
    return this.fb.group({
      userId:   [userId],
      name:     [name,  Validators.required],
      phone:    [phone],
      role:     [role,  Validators.required],
      fonction: [fonction as MemberFonction | null],
    });
  }

  // ── Schedule ─────────────────────────────────────────────────
  toggleWorkDay(day: string): void {
    const days = [...((this.form.get('workDays')?.value ?? []) as string[])];
    const idx = days.indexOf(day);
    if (idx >= 0) days.splice(idx, 1); else days.push(day);
    this.form.get('workDays')!.setValue(days);
  }
  isDaySelected(day: string): boolean {
    return ((this.form.get('workDays')?.value ?? []) as string[]).includes(day);
  }

  // ── Capacity stepper ─────────────────────────────────────────
  decCapacity(): void {
    const v = this.form.get('maxCapacity')!.value ?? 1;
    this.form.get('maxCapacity')!.setValue(Math.max(1, (v as number) - 1));
  }
  incCapacity(): void {
    const v = this.form.get('maxCapacity')!.value ?? 1;
    this.form.get('maxCapacity')!.setValue(Math.min(30, (v as number) + 1));
  }

  // ── Helpers ──────────────────────────────────────────────────
  vehicleTypeIcon(type: string): string {
    return vehicleTypeIcon(type);
  }
  vehicleStatusColor(s: string): string {
    return vehicleStatusColor(s);
  }
  vehicleStatusLabel(s: string): string {
    return vehicleStatusLabel(s);
  }
  roleLabel(r: string): string { return this.roles.find(x => x.value === r)?.label ?? r; }

  hasError(field: string): boolean {
    const c = this.form.get(field);
    return !!(c?.invalid && c?.touched);
  }
  memberHasError(i: number, field: string): boolean {
    const c = this.membersArray.at(i).get(field);
    return !!(c?.invalid && c?.touched);
  }
  memberCtrl(i: number): AbstractControl { return this.membersArray.at(i); }

  get selectedWorkDays(): string {
    return ((this.form.get('workDays')?.value ?? []) as string[]).join(', ');
  }

  // ── Submit ───────────────────────────────────────────────────
  onSubmit(): void {
    if (this.form.invalid || this.stepValidity().some(ok => !ok)) {
      this.form.markAllAsTouched();
      const detail = this.compositionError() ?? 'Le véhicule, au moins une zone et un chef d\'équipe sont obligatoires.';
      this.msg.add({ severity: 'warn', summary: 'Formulaire incomplet', detail });
      return;
    }
    this.saving.set(true);
    const raw = this.form.getRawValue();

    const vehicle = raw.vehicleId
      ? this.svc.availableVehicles().find(v => v.id === raw.vehicleId)
      : undefined;
    const zones = (raw.zoneIds as string[])
      .map(id => this.svc.availableZones().find(z => z.id === id))
      .filter(Boolean) as any[];

    const members: TeamMember[] = (raw.members as any[]).map((m, i) => ({
      id:           `LOCAL-${Date.now()}-${i}`,
      userId:       m.userId || null,
      name:         m.name,
      phone:        m.phone ? normalizePhone(m.phone) : '—',
      role:         m.role,
      fonction:     m.fonction ?? null,
      availability: 'disponible' as const,
      joinedAt:     new Date().toISOString().split('T')[0],
    }));

    this.svc.createV2({
      name:        raw.name ?? '',
      status:      (raw.status ?? 'active') as TeamStatus,
      color:       raw.color ?? '#3b82f6',
      description: raw.description ?? '',
      members,
      zones,
      vehicle: vehicle
        ? { ...vehicle, lastMaintenance: '—', fuelLevel: 80, mileage: 0 }
        : undefined,
    }).subscribe({
      next: team => {
        this.saving.set(false);
        localStorage.removeItem(DRAFT_KEY);
        this.msg.add({ severity: 'success', summary: 'Équipe créée !', detail: `${team.name} a été créée avec succès.` });
        setTimeout(() => this.router.navigate(['/teams/detail', team.id]), 1400);
      },
      error: err => {
        this.saving.set(false);
        const detail = err?.error?.message ?? 'Impossible de créer l\'équipe';
        this.msg.add({ severity: 'error', summary: 'Erreur', detail });
      },
    });
  }

  cancel(): void { this.router.navigate(['/teams/list']); }

  // ── Private ─────────────────────────────────────────────────
  /** effect() plutôt qu'un setTimeout à délai fixe : se redéclenche exactement quand
   * svc.collectors() reçoit sa réponse (peu importe si l'API met 200ms ou 3s), et à
   * chaque futur rafraîchissement. Rôle dérivé du vrai `c.role` de l'API
   * (agency_employees/:id/collectors?includeManagers=true) au lieu d'être figé à
   * 'collector'/'Collecteur' pour tout le monde — les vrais managers s'affichaient donc
   * comme "Collecteur" dans "Personnel disponible". */
  private _syncCandidatesFromApi(): void {
    effect(() => {
      const apiCollectors = this.svc.collectors();
      if (apiCollectors.length > 0) {
        this.apiCandidates.set(
          apiCollectors.map(c => {
            const role: MemberRole = c.role === 'manager' ? 'manager' : 'collector';
            return {
              id:    c._id,
              name:  `${c.firstName} ${c.lastName}`.trim(),
              phone: c.phone ?? '',
              role,
              label: role === 'manager' ? 'Manager' : 'Collecteur',
            };
          })
        );
      }
    });
  }
}
