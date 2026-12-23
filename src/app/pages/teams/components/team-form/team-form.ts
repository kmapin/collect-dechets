import {
  Component, Input, Output, EventEmitter, OnInit, OnChanges, inject, HostListener,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { ReactiveFormsModule, FormBuilder, Validators, FormArray } from '@angular/forms';
import { MatIconModule } from '@angular/material/icon';
import { TooltipModule } from 'primeng/tooltip';
import {
  Team, TeamFormData, AvailableVehicle, MemberRole, CollectorUser, MemberFonction, MEMBER_FONCTIONS,
} from '../../models/team.model';
import {
  vehicleTypeIcon, vehicleStatusColor, vehicleStatusLabel, vehicleTypeLabel,
} from '../../models/team-labels';
import { ScrollLockDirective } from '../../../../shared/scroll-lock.directive';

const TEAM_COLORS = [
  '#3b82f6','#16a34a','#f59e0b','#ef4444',
  '#8b5cf6','#06b6d4','#ec4899','#d97706',
  '#64748b','#0f172a',
];

@Component({
  selector: 'app-team-form',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, MatIconModule, TooltipModule, ScrollLockDirective],
  templateUrl: './team-form.html',
  styleUrl: './team-form.scss',
})
export class TeamForm implements OnInit, OnChanges {
  @Input() team: Team | null = null;
  @Input({ required: true }) availableVehicles!: AvailableVehicle[];
  @Input() availableCollectors: CollectorUser[] = [];
  @Input() teams: Team[] = [];
  @Input() saving = false;
  @Output() save   = new EventEmitter<TeamFormData>();
  @Output() cancel = new EventEmitter<void>();

  private fb = inject(FormBuilder);

  readonly colors  = TEAM_COLORS;
  readonly roles: Array<{ value: MemberRole; label: string }> = [
    { value: 'manager',   label: 'Manager'    },
    { value: 'collector', label: 'Collecteur' },
  ];
  readonly statuses = [
    { value: 'active',      label: 'Active',      color: '#16a34a' },
    { value: 'inactive',    label: 'Inactive',    color: '#94a3b8' },
    { value: 'maintenance', label: 'Maintenance', color: '#f59e0b' },
  ];

  readonly tabs = [
    { label: 'Informations', icon: 'badge' },
    { label: 'Membres',      icon: 'group' },
    { label: 'Véhicule',     icon: 'local_shipping' },
    { label: 'Récapitulatif', icon: 'fact_check' },
  ];

  /** Index de l'onglet récapitulatif (dernier). */
  readonly recapTab = 3;

  readonly fonctions = MEMBER_FONCTIONS;

  activeTab = 0;
  submitError: string | null = null;
  /** Vrai après une tentative d'enregistrement : les onglets incomplets sont signalés. */
  submitted = false;

  // ── T15 : véhicule et chef obligatoires ──────────────────────
  // En modification, une équipe créée avant la règle (sans véhicule ou sans chef) reste
  // enregistrable telle quelle ; le serveur applique la même tolérance. Les zones
  // d'intervention ne sont plus saisies ici : aucune règle n'en dépend, et celles déjà
  // enregistrées sont conservées (le formulaire ne les envoie pas).
  get vehicleOptional(): boolean { return this.isEdit && !this.team!.vehicle; }
  private get chefOptional(): boolean {
    return this.isEdit && !this.team!.members.some(m => m.fonction === 'superviseur');
  }

  /** T15, T18 — message si la composition est invalide, sinon null. */
  compositionError(): string | null {
    const fonctions = this.membersArray.controls.map(c => c.get('fonction')?.value);
    const chefs = fonctions.filter(f => f === 'superviseur').length;
    if (chefs === 0 && !this.chefOptional) return "Désignez un chef d'équipe parmi les membres.";
    if (chefs > 1) return "Une équipe ne compte qu'un seul chef d'équipe.";
    if (fonctions.filter(f => f === 'chauffeur').length > 1) return "Une équipe ne compte qu'un seul chauffeur.";
    return null;
  }

  /** Membre désigné chef d'équipe, ou null. */
  chefMember(): { name: string; phone: string } | null {
    const chef = this.membersArray.controls.find(c => c.get('fonction')?.value === 'superviseur');
    return chef ? { name: chef.get('name')?.value || '(membre sans nom)', phone: chef.get('phone')?.value || '' } : null;
  }

  initials(name: string | null | undefined): string {
    const parts = String(name ?? '').trim().split(/\s+/).filter(Boolean);
    return ((parts[0]?.[0] ?? '') + (parts[1]?.[0] ?? '')).toUpperCase() || '?';
  }

  /** Récapitulatif — véhicule choisi, ou null. */
  selectedVehicle(): AvailableVehicle | null {
    const vid = this.form.get('vehicleId')?.value;
    return vid ? (this.availableVehicles.find(v => v.id === vid) ?? null) : null;
  }

  roleLabel(value: string): string {
    return this.roles.find(r => r.value === value)?.label ?? value;
  }

  fonctionLabel(value: string | null | undefined): string | null {
    return value ? (this.fonctions.find(f => f.value === value)?.label ?? value) : null;
  }

  statusLabel(value: string): string {
    return this.statuses.find(s => s.value === value)?.label ?? value;
  }

  statusColor(value: string): string {
    return this.statuses.find(s => s.value === value)?.color ?? '#94a3b8';
  }

  /** Onglet à compléter (signalé après une tentative d'enregistrement). */
  tabIncomplete(tab: number): boolean {
    if (!this.submitted) return false;
    if (tab === 0) return this.form.get('name')!.invalid;
    if (tab === 1) return !!this.compositionError();
    if (tab === 2) return !this.form.get('vehicleId')!.value && !this.vehicleOptional;
    return false;
  }

  chefLabel(): string {
    const chef = this.membersArray.controls.find(c => c.get('fonction')?.value === 'superviseur');
    if (chef) return chef.get('name')?.value || '(membre sans nom)';
    return this.team?.supervisor ? `${this.team.supervisor} (saisi à la main, à désigner parmi les membres)` : 'Aucun';
  }

  /** Donner une fonction la retire au membre qui l'avait (un seul chef, un seul chauffeur). */
  setFonction(i: number, fonction: MemberFonction | ''): void {
    const value = fonction || null;
    if (value) {
      this.membersArray.controls.forEach((c, j) => {
        if (j !== i && c.get('fonction')?.value === value) c.get('fonction')!.setValue(null);
      });
    }
    const ctrl = this.membersArray.at(i).get('fonction')!;
    ctrl.setValue(value);
    ctrl.markAsDirty();
    this.submitError = null;
  }

  vehicleTypeIcon(type: string): string {
    return vehicleTypeIcon(type);
  }
  vehicleStatusColor(s: string): string {
    return vehicleStatusColor(s);
  }
  vehicleStatusLabel(s: string): string {
    return vehicleStatusLabel(s);
  }
  vehicleTypeLabel(t: string): string {
    return vehicleTypeLabel(t);
  }

  /** Nom de l'équipe qui détient déjà ce véhicule (hors équipe en cours d'édition), sinon null. */
  assignedTeamName(vehicleId: string): string | null {
    const other = this.teams.find(t => t.vehicle?.id === vehicleId && t.id !== this.team?.id);
    return other ? other.name : null;
  }

  assignedVehicleTooltip(vehicleId: string): string {
    const name = this.assignedTeamName(vehicleId);
    return name ? `Déjà assigné à l'équipe « ${name} »` : '';
  }

  /** Raison pour laquelle le véhicule sélectionné ne peut pas être assigné, sinon null. */
  vehicleConflict(): string | null {
    const vid = this.form.get('vehicleId')?.value;
    if (!vid) return null;
    const other = this.assignedTeamName(vid);
    if (other) return `Ce véhicule est déjà assigné à l'équipe « ${other} »`;
    const v = this.availableVehicles.find(x => x.id === vid);
    if (!v) return null;
    if (v.status === 'maintenance')  return `${v.plate} est en maintenance`;
    if (v.status === 'hors_service') return `${v.plate} est hors service`;
    if (v.status === 'en_service' && !this.isEdit) return `${v.plate} est déjà en service`;
    return null;
  }
  memberSearches: string[] = [];
  openDropdownIdx: number | null = null;

  @HostListener('document:click')
  closeDropdown(): void { this.openDropdownIdx = null; }

  toggleDropdown(idx: number, event: Event): void {
    event.stopPropagation();
    this.openDropdownIdx = this.openDropdownIdx === idx ? null : idx;
  }

  filteredCollectors(idx: number): CollectorUser[] {
    const q = (this.memberSearches[idx] ?? '').toLowerCase().trim();
    if (!q) return this.availableCollectors;
    return this.availableCollectors.filter(c =>
      `${c.firstName} ${c.lastName}`.toLowerCase().includes(q) ||
      (c.phone ?? '').toLowerCase().includes(q)
    );
  }

  selectCollector(idx: number, c: CollectorUser): void {
    this.membersArray.at(idx).patchValue({
      userId: c._id,
      name:   `${c.firstName} ${c.lastName}`.trim(),
      phone:  c.phone ?? '',
      role:   (c.role === 'manager' ? 'manager' : 'collector') as MemberRole,
    });
    this.membersArray.at(idx).markAsDirty();
    this.memberSearches[idx] = '';
    this.openDropdownIdx = null;
  }

  form = this.fb.group({
    name:        ['', [Validators.required, Validators.minLength(3)]],
    color:       [TEAM_COLORS[0], Validators.required],
    status:      ['active', Validators.required],
    description: [''],
    vehicleId:   [''],
    members: this.fb.array<ReturnType<typeof this._memberGroup>>([]),
  });

  get membersArray(): FormArray { return this.form.get('members') as FormArray; }
  get isEdit(): boolean { return !!this.team; }
  get title(): string   { return this.isEdit ? `Modifier – ${this.team!.name}` : 'Nouvelle équipe'; }

  ngOnInit(): void { this._fill(); }
  ngOnChanges(): void { this._fill(); }

  private _fill(): void {
    this.submitError = null;
    this.submitted = false;
    if (!this.team) return;
    this.form.patchValue({
      name:        this.team.name,
      color:       this.team.color,
      status:      this.team.status,
      description: this.team.description ?? '',
      vehicleId:   this.team.vehicle?.id ?? '',
    });
    this.membersArray.clear();
    this.memberSearches = [];
    this.team.members.forEach(m => {
      this.membersArray.push(this._memberGroup(m.id, m.userId ?? '', m.name, m.phone, m.role, m.fonction ?? null));
      this.memberSearches.push('');
    });
    // patchValue/push ne marquent jamais un contrôle "dirty" (seule une saisie
    // utilisateur le fait) — mais une édition précédente, annulée sans sauvegarder,
    // peut avoir laissé le formulaire dirty avant que cette instance ne soit réutilisée
    // pour une autre équipe (le composant n'est pas recréé entre deux éditions).
    this.form.markAsPristine();
    this.form.markAsUntouched();
  }

  /** `_id` : identifiant du membre dans l'équipe (vide pour un nouveau) ; `userId` : son compte. */
  private _memberGroup(id = '', userId = '', name = '', phone = '', role: MemberRole = 'collector', fonction: MemberFonction | null = null) {
    return this.fb.group({
      _id:      [id],
      userId:   [userId],
      name:     [name,  Validators.required],
      phone:    [phone],
      role:     [role,  Validators.required],
      fonction: [fonction as MemberFonction | null],
    });
  }

  addMember(): void {
    this.membersArray.push(this._memberGroup());
    this.memberSearches.push('');
  }
  removeMember(i: number): void {
    this.membersArray.removeAt(i);
    this.memberSearches.splice(i, 1);
    if (this.openDropdownIdx === i) this.openDropdownIdx = null;
    else if (this.openDropdownIdx !== null && this.openDropdownIdx > i) this.openDropdownIdx--;
  }

  /** T15 — premier champ obligatoire manquant, avec l'onglet où le corriger. */
  private _missingRequired(): { message: string; tab: number } | null {
    if (this.form.get('name')!.invalid) return { message: "Le nom de l'équipe est obligatoire (3 caractères minimum).", tab: 0 };
    const composition = this.compositionError();
    if (composition) return { message: composition, tab: 1 };
    if (!this.form.get('vehicleId')!.value && !this.vehicleOptional) return { message: 'Le véhicule est obligatoire.', tab: 2 };
    return null;
  }

  onSubmit(): void {
    if (this.saving) return;
    this.submitted = true;
    const missing = this._missingRequired();
    if (missing) {
      this.form.markAllAsTouched();
      this.submitError = missing.message;
      this.activeTab = missing.tab;
      return;
    }
    this.submitError = null;
    if (this.form.invalid) { this.form.markAllAsTouched(); return; }
    if (this.vehicleConflict()) return;
    const data: TeamFormData = this.form.getRawValue() as TeamFormData;
    this.save.emit(data);
  }

  hasError(ctrl: string): boolean {
    const c = this.form.get(ctrl);
    return !!(c?.invalid && c?.touched);
  }
}
