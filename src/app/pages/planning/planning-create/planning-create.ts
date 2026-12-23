import { Component, OnInit, signal, computed, inject, DestroyRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { debounceTime } from 'rxjs/operators';
import { MatIconModule } from '@angular/material/icon';
import { SelectModule } from 'primeng/select';
import { DatePickerModule } from 'primeng/datepicker';
import { ToastModule } from 'primeng/toast';
import { TooltipModule } from 'primeng/tooltip';
import { TagModule } from 'primeng/tag';
import { SkeletonModule } from 'primeng/skeleton';
import { MessageService } from 'primeng/api';
import { PlanningService } from '../services/planning.service';
import {
  PlanningType, WasteType, TeamApi, ConflictResult, PlanningFrequency,
  FREQUENCIES_WITH_WEEKDAYS, WEEKDAY_OPTIONS, describeRecurrence,
  ClientImportPreview, CLIENT_IMPORT_MAX_BYTES,
} from '../models/planning.model';
import { PlanningTypeSelectorComponent } from '../planning-type-selector/planning-type-selector';
import { ZoneSelectorComponent, ZoneSelection } from '../zone-selector/zone-selector';
import { TeamConflictDetectorComponent } from '../team-conflict-detector/team-conflict-detector';
import { Breadcrumb, BreadcrumbItem } from '../../../shared/breadcrumb/breadcrumb';
import { AuthService } from '../../../services/auth.service';
import { dashboardRouteForRole, dashboardLabelForRole } from '../../../shared/notification-route.util';
import { ConfirmDialogService } from '../../../services/confirm-dialog.service';
import { ServiceLocationService } from '../../../services/service-location.service';
import { ServiceLocation } from '../../../models/service-location.model';
import { SearchSelectComponent, SearchSelectOption, toSearchOptions } from '../../../shared/search-select/search-select';

// ── Local interfaces ────────────────────────────────────────────
interface StepDef {
  index: number;
  label: string;
  icon: string;
  description: string;
}

interface WasteTypeOpt {
  id: WasteType;
  label: string;
  icon: string;
  color: string;
  bg: string;
}

interface ClientOpt {
  id: string;
  name: string;
  address: string;
  zone: string;
  phone?: string;
  eligible?: boolean;
  eligibilityReason?: string;
  /** Quartier réel (User.address.neighborhood) — distinct de `zone` (arrondissement),
   * peuplé uniquement par _loadGcsClients/_loadGcsNeighborhoodOptions (grille de sélection
   * de groupe), jamais par _loadClients (recherche "individuel", non touchée). */
  neighborhood?: string;
}

@Component({
  selector: 'app-planning-create',
  standalone: true,
  imports: [
    CommonModule, RouterLink, ReactiveFormsModule, MatIconModule,
    SelectModule, DatePickerModule, ToastModule, TooltipModule, TagModule, SkeletonModule,
    PlanningTypeSelectorComponent,
    ZoneSelectorComponent,
    TeamConflictDetectorComponent,
    Breadcrumb,
    SearchSelectComponent,
  ],
  templateUrl: './planning-create.html',
  styleUrl: './planning-create.scss',
  providers: [MessageService],
})
export class PlanningCreate implements OnInit {
  private fb          = inject(FormBuilder);
  private router      = inject(Router);
  private route       = inject(ActivatedRoute);
  private svc         = inject(PlanningService);
  private serviceLocationSvc = inject(ServiceLocationService);
  private msgSvc      = inject(MessageService);
  private destroyRef  = inject(DestroyRef);
  private auth        = inject(AuthService);
  private confirmDialog = inject(ConfirmDialogService);

  // ── State ────────────────────────────────────────────────────
  currentStep  = signal(0);
  draftSaved   = signal(false);
  isSubmitting = signal(false);
  isLoadingTeams   = signal(false);
  isLoadingClients = signal(false);

  // ── Edit mode ────────────────────────────────────────────────
  editId        = signal<string | null>(null);
  isEditMode    = computed(() => !!this.editId());
  isLoadingEdit = signal(false);

  // ── Duplicate mode ───────────────────────────────────────────
  duplicateId     = signal<string | null>(null);
  isDuplicateMode = computed(() => !!this.duplicateId());
  duplicateRef    = signal<string>('');

  breadcrumbItems = computed<BreadcrumbItem[]>(() => [
    { label: dashboardLabelForRole(this.auth.getCurrentUser()?.role), route: dashboardRouteForRole(this.auth.getCurrentUser()?.role), icon: 'home' },
    { label: 'Planning', route: '/planning/dashboard' },
    { label: this.isEditMode() ? 'Modifier le planning' : this.isDuplicateMode() ? 'Dupliquer le planning' : 'Nouveau planning' },
  ]);

  readonly today = new Date();

  
  pickedDateStr = signal<string | null>(null);

  onDateSelected(d: Date | null): void {
    this.pickedDateStr.set(d ? this._dateToApiStr(d) : null);
  }

  // ── Steps ────────────────────────────────────────────────────
  readonly steps: StepDef[] = [
    { index: 0, label: 'Type',        icon: 'category',       description: 'Type de planning' },
    { index: 1, label: 'Cible',       icon: 'location_on',    description: 'Sélection de la cible' },
    { index: 2, label: 'Calendrier',  icon: 'calendar_today', description: 'Paramètres temporels' },
    { index: 3, label: 'Déchets',     icon: 'delete_outline', description: 'Types de déchets' },
    { index: 4, label: 'Équipes',     icon: 'groups',         description: 'Affectation équipes' },
    { index: 5, label: 'Récap',       icon: 'summarize',      description: 'Récapitulatif' },
    { index: 6, label: 'Publication', icon: 'publish',        description: 'Publier le planning' },
  ];

  // ── Static options ───────────────────────────────────────────
  readonly planningTypes = [
    { value: 'individuel', label: 'Client individuel', icon: 'person',    color: '#3b82f6', bg: '#eff6ff', desc: 'Planifier pour un client spécifique' },
    { value: 'groupe',     label: 'Groupe de clients', icon: 'groups',    color: '#8b5cf6', bg: '#f5f3ff', desc: 'Planifier pour un groupe constitué' },
    { value: 'zone',       label: 'Par zone',          icon: 'map',       color: '#16a34a', bg: '#f0fdf4', desc: 'Couvrir toute une zone géographique' },
    { value: 'secteur',    label: 'Par secteur',       icon: 'grid_view', color: '#f59e0b', bg: '#fffbeb', desc: 'Planifier par secteur administratif' },
  ];

  readonly wasteTypeOpts: WasteTypeOpt[] = [
    { id: 'menagers',    label: 'Déchets ménagers', icon: 'home',        color: '#16a34a', bg: '#f0fdf4' },
    { id: 'recyclables', label: 'Recyclables',      icon: 'recycling',   color: '#3b82f6', bg: '#eff6ff' },
    { id: 'verts',       label: 'Déchets verts',    icon: 'park',        color: '#22c55e', bg: '#dcfce7' },
    { id: 'encombrants', label: 'Encombrants',      icon: 'inventory_2', color: '#f59e0b', bg: '#fffbeb' },
    { id: 'speciaux',    label: 'Déchets spéciaux', icon: 'warning',     color: '#ef4444', bg: '#fef2f2' },
  ];


  readonly frequencies = [
    { value: 'unique',       label: 'Collecte unique' },
    { value: 'quotidien',    label: 'Quotidien' },
    { value: 'hebdomadaire', label: 'Hebdomadaire' },
    { value: 'bimensuel',    label: 'Bimensuel' },
    { value: 'mensuel',      label: 'Mensuel' },
    { value: 'personnalise', label: 'Personnalisée (tous les N jours)' },
  ];

  // ── T26 — récurrence ─────────────────────────────────────────
  readonly weekdayOptions = WEEKDAY_OPTIONS;
  frequencyAllowsWeekdays = computed(() =>
    FREQUENCIES_WITH_WEEKDAYS.includes(this.formValue()['frequency'] as PlanningFrequency));
  recurrenceSummary = computed(() => {
    const fv = this.formValue();
    return describeRecurrence(fv['frequency'], {
      recurrenceInterval: fv['recurrenceInterval'],
      recurrenceDays: this.frequencyAllowsWeekdays() ? (fv['recurrenceDays'] ?? []) : [],
      recurrenceEndDate: fv['recurrenceEndDate'] ? this._dateToApiStr(fv['recurrenceEndDate']) : null,
    }, f => this.getFrequencyLabel(f));
  });

  isWeekdaySelected(day: number): boolean {
    return ((this.form.get('recurrenceDays')?.value ?? []) as number[]).includes(day);
  }

  toggleWeekday(day: number): void {
    const cur = (this.form.get('recurrenceDays')?.value ?? []) as number[];
    this.form.get('recurrenceDays')?.setValue(cur.includes(day) ? cur.filter(d => d !== day) : [...cur, day]);
  }

  /** Champs de récurrence à envoyer à l'API, selon la fréquence choisie. */
  private _recurrenceBody(v: any): { recurrenceInterval: number | null; recurrenceDays: number[]; recurrenceEndDate: string | null } {
    const freq = v.frequency as PlanningFrequency;
    if (!freq || freq === 'unique') return { recurrenceInterval: null, recurrenceDays: [], recurrenceEndDate: null };
    return {
      recurrenceInterval: freq === 'personnalise' ? Number(v.recurrenceInterval) || null : null,
      recurrenceDays: FREQUENCIES_WITH_WEEKDAYS.includes(freq) ? [...(v.recurrenceDays ?? [])] : [],
      recurrenceEndDate: v.recurrenceEndDate ? this._dateToApiStr(v.recurrenceEndDate) : null,
    };
  }

  private _recurrenceErrors(fv: Record<string, any>): string[] {
    const errs: string[] = [];
    const freq = fv['frequency'];
    if (freq === 'personnalise') {
      const n = Number(fv['recurrenceInterval']);
      if (!Number.isInteger(n) || n < 1 || n > 365) errs.push('Indiquez un intervalle de 1 à 365 jours');
    }
    if (freq && freq !== 'unique' && fv['recurrenceEndDate'] && fv['date']) {
      const fin = this._dateToApiStr(fv['recurrenceEndDate']);
      const debut = this._dateToApiStr(fv['date']);
      if (fin && debut && fin < debut) errs.push('La date de fin de la série précède la date du planning');
    }
    return errs;
  }

  // ── API-loaded data ──────────────────────────────────────────
  apiTeams   = signal<TeamApi[]>([]);
  apiClients = signal<ClientOpt[]>([]);

  // ── Conflict check ────────────────────────────────────────────
  conflicts         = signal<ConflictResult[]>([]);
  checkingConflicts = signal(false);
  acknowledgeConflicts = signal(false);

  hasBlockingConflict = computed<boolean>(() => this.conflicts().some(c => c.blocking));
  hasOnlyWarningConflicts = computed<boolean>(() => this.conflicts().length > 0 && !this.hasBlockingConflict());
  /** 'client_double_booking' (client déjà planifié ce jour-là, même lieu, via un autre
   * planning) est volontairement non-bloquant ET présenté comme une simple INFORMATION
   * (bleu, jamais l'ambre "avertissement" ni le rouge "erreur") — le manager reste seul
   * juge, voir services/planning.js. Si d'AUTRES types de conflit coexistent (zone,
   * équipe...), le bandeau garde le ton "avertissement" standard. */
  hasOnlyInfoConflicts = computed<boolean>(() =>
    this.conflicts().length > 0 && !this.hasBlockingConflict()
    && this.conflicts().every(c => c.conflictType === 'client_double_booking')
  );

  // ── Team operations (edit mode) ───────────────────────────────
  teamSaving   = signal(false);
  isPublishing = signal(false);

  // ── Selection signals ────────────────────────────────────────
  selectedWasteTypes      = signal<WasteType[]>([]);
  /** T25 — équipes choisies, dans l'ordre (l'ordre fixe la répartition des collectes). */
  selectedTeamIds         = signal<string[]>([]);
  /** Première équipe (écrans et contrôles qui n'en affichent qu'une). */
  selectedTeamId          = computed<string | null>(() => this.selectedTeamIds()[0] ?? null);
  /** Un planning individuel n'a qu'une équipe ; les autres types peuvent en avoir plusieurs. */
  multiTeamAllowed        = computed<boolean>(() => (this.formValue()['type'] ?? '') !== 'individuel');
  selectedClients         = signal<ClientOpt[]>([]);

  // ── T41 — import CSV (groupe "nouveau") ──────────────────────
  csvImportPreview  = signal<ClientImportPreview | null>(null);
  csvImportLoading  = signal(false);
  csvImportError    = signal('');
  csvImportFileName = signal('');
  filteredClients         = signal<ClientOpt[]>([]);
  clientSearchQuery       = signal('');

  // ── Phase 7 (multi-lieux) — lieux du client ciblé (type individuel) ───
  /** Affiché seulement si 2+ lieux actifs — sinon la sélection reste invisible
   * (comportement inchangé, le backend retombe sur le lieu isPrimary). */
  clientServiceLocations  = signal<ServiceLocation[]>([]);
  selectedServiceLocationId = signal<string | null>(null);

  // ── Group mode signals ───────────────────────────────────────
  groupMode               = signal<'new' | 'existing' | null>(null);
  existingGroups          = signal<any[]>([]);
  isLoadingGroups         = signal(false);
  selectedExistingGroupId = signal<string | null>(null);

  // ── Gestion d'un groupe existant (ajout/retrait de clients) ───
  managingGroupId       = signal<string | null>(null);
  groupMemberSearchQuery = signal('');
  groupMemberSuggestions = signal<ClientOpt[]>([]);

  // ── Grille de sélection clients (groupe "nouveau") — filtres/tri/pagination/vue.
  // État dédié, séparé de apiClients/_loadClients (recherche "individuel", non touchée).
  gcsClients        = signal<ClientOpt[]>([]);
  gcsTotal          = signal(0);
  gcsPage           = signal(1);
  gcsPageSize       = signal(20);
  gcsLoading        = signal(false);
  gcsSearch         = signal('');
  gcsNeighborhood   = signal('all');
  gcsNeighborhoodOptions = signal<string[]>([]);
  gcsSort           = signal<'name_asc' | 'name_desc'>('name_asc');
  gcsViewMode       = signal<'list' | 'card'>('list');
  private gcsSearchDebounce?: ReturnType<typeof setTimeout>;
  private gcsNeighborhoodsLoaded = false;

  gcsTotalPages = computed(() => Math.max(1, Math.ceil(this.gcsTotal() / this.gcsPageSize())));
  gcsEndItem    = computed(() => Math.min(this.gcsPage() * this.gcsPageSize(), this.gcsTotal()));
  gcsSortedClients = computed(() => {
    const list = [...this.gcsClients()];
    const dir = this.gcsSort() === 'name_asc' ? 1 : -1;
    return list.sort((a, b) => a.name.localeCompare(b.name) * dir);
  });

  // ── Grille de sélection client (individuel) — même modèle que gcs* ci-dessus, mais
  // sélection UNIQUE : réutilise selectClient()/clearClient() (déjà existants, gèrent
  // aussi le formControl clientId/clientName et le sélecteur de lieu Phase 7) au lieu de
  // toggleGroupClient — jamais remplacés, pour ne pas toucher _validateTarget/submitForm.
  icsClients        = signal<ClientOpt[]>([]);
  icsTotal          = signal(0);
  icsPage           = signal(1);
  icsPageSize       = signal(20);
  icsLoading        = signal(false);
  icsSearch         = signal('');
  icsNeighborhood   = signal('all');
  icsNeighborhoodOptions = signal<string[]>([]);
  icsSort           = signal<'name_asc' | 'name_desc'>('name_asc');
  icsViewMode       = signal<'list' | 'card'>('list');
  private icsSearchDebounce?: ReturnType<typeof setTimeout>;
  private icsNeighborhoodsLoaded = false;

  icsTotalPages = computed(() => Math.max(1, Math.ceil(this.icsTotal() / this.icsPageSize())));
  icsEndItem    = computed(() => Math.min(this.icsPage() * this.icsPageSize(), this.icsTotal()));
  icsSortedClients = computed(() => {
    const list = [...this.icsClients()];
    const dir = this.icsSort() === 'name_asc' ? 1 : -1;
    return list.sort((a, b) => a.name.localeCompare(b.name) * dir);
  });

  // ── Form signal (for computed) ───────────────────────────────
  formValue = signal<Record<string, any>>({});

  // ── Form ─────────────────────────────────────────────────────
  form!: FormGroup;

  // ── Computed ─────────────────────────────────────────────────
  currentType = computed<string>(() => this.formValue()['type'] ?? '');


  zoneClientCount = signal<number | null>(null);
  /** Phase 7 — additif, affiché à côté de zoneClientCount quand disponible. */
  zoneServiceLocationCount = signal<number | null>(null);

  estimatedHouseholds = computed<number | null>(() => {
    const fv   = this.formValue();
    const type = fv['type'] ?? '';
    if (type === 'individuel') return this.selectedClients().length > 0 ? 1 : 0;
    if (type === 'groupe') {
      if (this.groupMode() === 'existing') {
        const g = this.existingGroups().find(x => x._id === this.selectedExistingGroupId());
        return g?.clients?.length ?? g?.clientIds?.length ?? 0;
      }
      return this.selectedClients().length;
    }
    if (type === 'zone' || type === 'secteur') return this.zoneClientCount();
    return 0;
  });

  /** Durée estimée en minutes : 5 min par foyer, partagées entre les équipes (T25). */
  estimatedMinutes = computed<number | null>(() => {
    const h = this.estimatedHouseholds();
    if (!h) return null;
    return Math.ceil((h * 5) / Math.max(1, this.selectedTeamIds().length));
  });

  estimatedDuration = computed<string>(() => {
    const totalMin = this.estimatedMinutes();
    if (!totalMin) return '--';
    const hh = Math.floor(totalMin / 60);
    const mm = totalMin % 60;
    return hh > 0 ? `${hh}h${String(mm).padStart(2, '0')}` : `${mm} min`;
  });

  autoName = computed<string>(() => {
    const fv   = this.formValue();
    const type = fv['type'] ?? '';
    if (!type) return '';
    let target = '';
    if (type === 'individuel' && this.selectedClients()[0]) target = this.selectedClients()[0].name;
    else if (type === 'groupe') {
      if (this.groupMode() === 'existing') {
        const found = this.existingGroups().find(g => g._id === this.selectedExistingGroupId());
        target = found?.name ?? 'Groupe';
      } else {
        target = fv['groupName'] || 'Groupe';
      }
    }
    else if (type === 'zone')    target = fv['quartier'] || fv['secteur'] || 'Zone';
    else if (type === 'secteur') target = fv['secteur'] || 'Secteur';
    const date = this._formatDateToStr(fv['date']);
    return [target, date].filter(v => !!v).join(' – ');
  });

  stepProgress = computed<number>(() => ((this.currentStep() + 1) / this.steps.length) * 100);
  canGoNext    = computed<boolean>(() => { this.formValue(); return this._isStepValid(this.currentStep()); });
  stepErrors   = computed<string[]>(() => { this.formValue(); return this._getStepErrors(this.currentStep()); });

  // Alias for template compatibility
  get mockClients() { return this.apiClients(); }

  selectedGroupName = computed<string>(() => {
    if (this.groupMode() === 'existing') {
      const g = this.existingGroups().find(x => x._id === this.selectedExistingGroupId());
      return g?.name ?? this.selectedExistingGroupId() ?? '—';
    }
    return this.formValue()['groupName'] || '—';
  });

  conflictingTeamIds = computed<string[]>(() =>
    this.conflicts().filter(c => !!c.equipeId).map(c => c.equipeId!)
  );

  availableTeamsToAdd = computed<TeamApi[]>(() =>
    this.apiTeams().filter(t => !this.selectedTeamIds().includes(t._id))
  );
  readonly toSearchOptions = toSearchOptions;
  /** Sélecteurs avec recherche (app-search-select). */
  teamAddOptions = computed<SearchSelectOption[]>(() =>
    this.availableTeamsToAdd().map(t => {
      const n = t.members?.length ?? 0;
      return { value: t._id, label: t.name, sublabel: `${n} membre${n > 1 ? 's' : ''}` };
    })
  );
  serviceLocationOptions = computed<SearchSelectOption[]>(() =>
    this.clientServiceLocations().map(l => ({
      value: l._id,
      label: l.name,
      sublabel: l.address?.neighborhood || undefined,
    }))
  );

  isTeamConflicting(id: string): boolean { return this.conflictingTeamIds().includes(id); }

  // ── Lifecycle ────────────────────────────────────────────────
  ngOnInit(): void {
    this._initForm();
    this._syncFormValueSignal();
    this._setupAutoSave();
    this._watchTypeChange();
    this._loadTeams();
    this._loadClients();
    this.svc.loadPlannings();

    // Détection du mode édition / duplication via query params
    const editId      = this.route.snapshot.queryParamMap.get('edit');
    const duplicateId = this.route.snapshot.queryParamMap.get('duplicate');
    if (editId) {
      this.editId.set(editId);
      this._loadPlanningForEdit(editId);
    } else if (duplicateId) {
      this.duplicateId.set(duplicateId);
      this._loadPlanningForDuplicate(duplicateId);
    } else {
      this._loadDraft();
    }
  }

  private _loadPlanningForEdit(id: string): void {
    this.isLoadingEdit.set(true);
    this.svc.getPlanning(id).subscribe({
      next: planning => {
        const date = this._parsePlanningDate(planning.date);
        this.pickedDateStr.set(date ? this._dateToApiStr(date) : null);

        const clientRaw: any = (planning as any).clientId;
        const clientIdStr: string = typeof clientRaw === 'object' && clientRaw?._id
          ? clientRaw._id
          : (typeof clientRaw === 'string' ? clientRaw : '');

        const groupRaw: any = (planning as any).groupeId;
        const groupIdStr: string = typeof groupRaw === 'object' && groupRaw?._id
          ? groupRaw._id
          : (typeof groupRaw === 'string' ? groupRaw : '');

        this.form.patchValue({
          type:               planning.type,
          libelle:            planning.libelle,
          date,
          startTime:          planning.startTime ?? '08:00',
          endTime:            planning.endTime ?? '',
          frequency:          planning.frequency ?? 'unique',
          recurrenceInterval: planning.recurrenceInterval ?? 2,
          recurrenceDays:     planning.recurrenceDays ?? [],
          recurrenceEndDate:  this._parsePlanningDate(planning.recurrenceEndDate ?? null),
          notes:              planning.notes ?? '',
          villeId:            planning.villeId ?? '',
          ville:              planning.ville ?? '',
          arrondissementId:   planning.arrondissementId ?? '',
          arrondissement:     planning.arrondissement ?? '',
          secteurId:          planning.secteurId ?? '',
          secteur:            planning.secteur ?? '',
          quartierId:         planning.quartierId ?? '',
          quartier:           planning.quartier ?? '',
          clientId:           clientIdStr,
          groupName:          groupIdStr,
          publishImmediately: false,
        });

        // Signaux de sélection
        if (planning.typeDechets?.length) this.selectedWasteTypes.set(planning.typeDechets);
        this.selectedTeamIds.set(this._teamIdsOf(planning));

        // Pour le type individuel : reconstituer le client sélectionné
        if (planning.type === 'individuel') {
          if (typeof clientRaw === 'object' && clientRaw?._id) {
            const fullName = `${clientRaw.firstName ?? ''} ${clientRaw.lastName ?? ''}`.trim();
            const address  = [clientRaw.address?.neighborhood, clientRaw.address?.city].filter(Boolean).join(', ');
            const client: ClientOpt = { id: clientRaw._id, name: fullName, address, zone: clientRaw.address?.arrondissement ?? '', phone: clientRaw.phone };
            this.selectedClients.set([client]);
            this.clientSearchQuery.set(fullName);
          } else if (clientIdStr) {
            const cached = this.apiClients().find(c => c.id === clientIdStr);
            if (cached) { this.selectedClients.set([cached]); this.clientSearchQuery.set(cached.name); }
          }
          // Phase 7 — précharge les lieux du client et présélectionne le lieu déjà
          // choisi (planning.serviceLocationId, string ou objet peuplé), s'il existe.
          if (clientIdStr) {
            this._loadClientServiceLocations(clientIdStr);
            const lieuRaw: any = (planning as any).serviceLocationId;
            const lieuIdStr = typeof lieuRaw === 'object' && lieuRaw?._id ? lieuRaw._id : (typeof lieuRaw === 'string' ? lieuRaw : null);
            if (lieuIdStr) this.selectedServiceLocationId.set(lieuIdStr);
          }
        }

        // Pour le type groupe : reconstituer le groupe sélectionné
        if (planning.type === 'groupe') {
          const groupRaw: any = (planning as any).groupeId;
          if (typeof groupRaw === 'object' && groupRaw?._id) {
            // Objet peuplé : on l'injecte directement dans existingGroups
            const clientIds: string[] = groupRaw.clients ?? groupRaw.clientIds ?? [];
            this.existingGroups.set([{ _id: groupRaw._id, name: groupRaw.name ?? 'Groupe sans nom', clientIds }]);
            this.groupMode.set('existing');
            this.selectedExistingGroupId.set(groupRaw._id);
          } else {
            // Juste un ID : charger la liste pour permettre la sélection
            const gId = typeof groupRaw === 'string' ? groupRaw : (planning.groupeId ?? '');
            if (gId) {
              this.groupMode.set('existing');
              this.selectedExistingGroupId.set(gId);
              this._loadExistingGroups();
            }
          }
        }

        this.currentStep.set(5);
        this.isLoadingEdit.set(false);
      },
      error: () => {
        this.msgSvc.add({ severity: 'error', summary: 'Erreur', detail: 'Impossible de charger le planning' });
        this.isLoadingEdit.set(false);
        this.router.navigate(['/planning/dashboard']);
      },
    });
  }

  private _loadPlanningForDuplicate(id: string): void {
    this.isLoadingEdit.set(true);
    this.svc.getPlanning(id).subscribe({
      next: planning => {
        this.duplicateRef.set(planning.reference ?? '');

        // Décaler la date d'une semaine (en local pour éviter décalage UTC)
        const originalDate = this._parsePlanningDate(planning.date) ?? new Date();
        const nextDate = new Date(originalDate.getTime());
        nextDate.setDate(nextDate.getDate() + 7);
        this.pickedDateStr.set(isNaN(nextDate.getTime()) ? null : this._dateToApiStr(nextDate));

        // clientId et groupeId peuvent être des objets peuplés
        const clientRaw: any = (planning as any).clientId;
        const clientIdStr: string = typeof clientRaw === 'object' && clientRaw?._id
          ? clientRaw._id : (typeof clientRaw === 'string' ? clientRaw : '');

        const groupRaw: any = (planning as any).groupeId;
        const groupIdStr: string = typeof groupRaw === 'object' && groupRaw?._id
          ? groupRaw._id : (typeof groupRaw === 'string' ? groupRaw : '');

        this.form.patchValue({
          type:               planning.type,
          libelle:            '',
          date:               isNaN(nextDate.getTime()) ? null : nextDate,
          startTime:          planning.startTime ?? '08:00',
          endTime:            planning.endTime ?? '',
          frequency:          planning.frequency ?? 'unique',
          recurrenceInterval: planning.recurrenceInterval ?? 2,
          recurrenceDays:     planning.recurrenceDays ?? [],
          recurrenceEndDate:  this._parsePlanningDate(planning.recurrenceEndDate ?? null),
          notes:              '',
          villeId:            planning.villeId ?? '',
          ville:              planning.ville ?? '',
          arrondissementId:   planning.arrondissementId ?? '',
          arrondissement:     planning.arrondissement ?? '',
          secteurId:          planning.secteurId ?? '',
          secteur:            planning.secteur ?? '',
          quartierId:         planning.quartierId ?? '',
          quartier:           planning.quartier ?? '',
          clientId:           clientIdStr,
          groupName:          groupIdStr,
          publishImmediately: true,
          notifyClients:      true,
          notifyTeams:        true,
        });

        if (planning.typeDechets?.length) this.selectedWasteTypes.set(planning.typeDechets);
        this.selectedTeamIds.set(this._teamIdsOf(planning));

        // Reconstituer le client pour type individuel
        if (planning.type === 'individuel') {
          if (typeof clientRaw === 'object' && clientRaw?._id) {
            const fullName = `${clientRaw.firstName ?? ''} ${clientRaw.lastName ?? ''}`.trim();
            const address  = [clientRaw.address?.neighborhood, clientRaw.address?.city].filter(Boolean).join(', ');
            this.selectedClients.set([{ id: clientRaw._id, name: fullName, address, zone: clientRaw.address?.arrondissement ?? '', phone: clientRaw.phone }]);
            this.clientSearchQuery.set(fullName);
          } else if (clientIdStr) {
            const cached = this.apiClients().find(c => c.id === clientIdStr);
            if (cached) { this.selectedClients.set([cached]); this.clientSearchQuery.set(cached.name); }
          }
          // Phase 7 — voir _loadPlanningForEdit ci-dessus pour le même traitement.
          if (clientIdStr) {
            this._loadClientServiceLocations(clientIdStr);
            const lieuRaw: any = (planning as any).serviceLocationId;
            const lieuIdStr = typeof lieuRaw === 'object' && lieuRaw?._id ? lieuRaw._id : (typeof lieuRaw === 'string' ? lieuRaw : null);
            if (lieuIdStr) this.selectedServiceLocationId.set(lieuIdStr);
          }
        }

        // Reconstituer le groupe pour type groupe
        if (planning.type === 'groupe') {
          if (typeof groupRaw === 'object' && groupRaw?._id) {
            const clientIds: string[] = groupRaw.clients ?? groupRaw.clientIds ?? [];
            this.existingGroups.set([{ _id: groupRaw._id, name: groupRaw.name ?? 'Groupe sans nom', clientIds }]);
            this.groupMode.set('existing');
            this.selectedExistingGroupId.set(groupRaw._id);
          } else if (groupIdStr) {
            this.groupMode.set('existing');
            this.selectedExistingGroupId.set(groupIdStr);
            this._loadExistingGroups();
          }
        }

        // Afficher le récap pour que l'utilisateur puisse tout vérifier
        this.currentStep.set(5);
        this.isLoadingEdit.set(false);
      },
      error: () => {
        this.msgSvc.add({ severity: 'error', summary: 'Erreur', detail: 'Impossible de charger le planning à dupliquer' });
        this.isLoadingEdit.set(false);
        this.router.navigate(['/planning/dashboard']);
      },
    });
  }

  // ── API loaders ──────────────────────────────────────────────
  private _loadTeams(): void {
    this.isLoadingTeams.set(true);
    this.svc.getTeamsForAgency().subscribe({
      next:  teams => { this.apiTeams.set(teams); this.isLoadingTeams.set(false); },
      error: ()    => this.isLoadingTeams.set(false),
    });
  }

  /** Traduction d'affichage des valeurs réelles de `reason` (EligibilityService) — ne recalcule aucune règle. */
  eligibilityReasonLabel(reason?: string): string {
    const map: { [key: string]: string } = {
      ACTIVE_CONTRACT: 'Éligible via un contrat actif',
      ACTIVE_SUBSCRIPTION: 'Éligible via un abonnement actif',
      SUBSCRIPTION_EXPIRED: 'Abonnement expiré, aucun contrat actif',
      NO_ACTIVE_CONTRACT_OR_SUBSCRIPTION: 'Aucun contrat ni abonnement actif',
    };
    return (reason && map[reason]) || '';
  }

  private _loadClients(term?: string): void {
    this.isLoadingClients.set(true);
    this.svc.getClientsForAgency({ term, limit: 100 }).subscribe({
      next: clients => {
        this.apiClients.set(clients.map((c: any) => ({
          id:      c._id,
          name:    `${c.firstName ?? ''} ${c.lastName ?? ''}`.trim(),
          address: [c.address?.neighborhood, c.address?.city].filter(Boolean).join(', '),
          zone:    c.address?.arrondissement ?? '',
          phone:   c.phone,
          eligible:          c.eligibility?.eligible,
          eligibilityReason: c.eligibility?.reason,
        })));
        this.isLoadingClients.set(false);
        if (!this.clientSearchQuery().trim()) {
          this._showDefaultClientSuggestions();
        }
      },
      error: () => this.isLoadingClients.set(false),
    });
  }

  // ── Form init ────────────────────────────────────────────────
  private _initForm(): void {
    this.form = this.fb.group({
      type:                ['', Validators.required],
      clientId:            [''],
      clientName:          [''],
      groupName:           [''],
      ville:               [''], villeId:           [''],
      arrondissement:      [''], arrondissementId:  [''],
      secteur:             [''], secteurId:         [''],
      quartier:            [''], quartierId:        [''],
      date:                [null, Validators.required],
      startTime:           ['08:00', Validators.required],
      endTime:             [''],
      frequency:           ['unique', Validators.required],
      recurrenceInterval:  [2],
      recurrenceDays:      [[]],
      recurrenceEndDate:   [null],
      wasteTypes:          [[]],
      specialInstructions: [''],
      teams:               [[]],
      libelle:             ['', Validators.required],
      notes:               [''],
      publishImmediately:  [true],
      notifyClients:       [true],
      notifyTeams:         [true],
    });
  }

  private _loadDraft(): void {
    try {
      const raw = localStorage.getItem('planning_draft');
      if (!raw) return;
      const d = JSON.parse(raw);
      this.form.patchValue(d);
      if (typeof d.date === 'string') {
        const parsed = this._parsePlanningDate(d.date);
        this.pickedDateStr.set(parsed ? this._dateToApiStr(parsed) : null);
      }
      if (d.wasteTypes?.length)    this.selectedWasteTypes.set(d.wasteTypes);
      if (d.teams?.length)         this.selectedTeamIds.set([...d.teams]);
    } catch {  }
  }

  private _syncFormValueSignal(): void {
    this.form.valueChanges.pipe(
      takeUntilDestroyed(this.destroyRef),
    ).subscribe(v => this.formValue.set(v));
  }

  private _watchTypeChange(): void {
    this.form.get('type')?.valueChanges.pipe(
      takeUntilDestroyed(this.destroyRef),
    ).subscribe(() => {
      this.form.patchValue({
        clientId: '', clientName: '', groupName: '',
        ville: '', villeId: '', arrondissement: '', arrondissementId: '',
        secteur: '', secteurId: '', quartier: '', quartierId: '',
      }, { emitEvent: false });
      this.selectedClients.set([]);
      this.clientSearchQuery.set('');
      this.filteredClients.set([]);
      this.groupMode.set(null);
      this.selectedExistingGroupId.set(null);
      this.existingGroups.set([]);
      this.zoneClientCount.set(null);
      this.zoneServiceLocationCount.set(null);
      // T25 — un planning individuel ne garde qu'une équipe.
      if (this.form.get('type')?.value === 'individuel' && this.selectedTeamIds().length > 1) {
        this.selectedTeamIds.set(this.selectedTeamIds().slice(0, 1));
      }
      if (this.form.get('type')?.value === 'individuel') this._ensureIcsLoaded();
    });
  }

  private _setupAutoSave(): void {
    this.form.valueChanges.pipe(
      debounceTime(800),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe(v => {
      localStorage.setItem('planning_draft', JSON.stringify(v));
      this.draftSaved.set(true);
      setTimeout(() => this.draftSaved.set(false), 2000);
    });
  }

  // ── Step navigation ──────────────────────────────────────────
  nextStep(): void {
    if (this._isStepValid(this.currentStep()) && this.currentStep() < this.steps.length - 1) {
      this.currentStep.update(s => s + 1);
      if (this.currentStep() === 5) this.runConflictCheck();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }

  prevStep(): void {
    if (this.currentStep() > 0) {
      this.currentStep.update(s => s - 1);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }

  goToStep(i: number): void {
    if (i <= this.currentStep()) this.currentStep.set(i);
  }

  isStepCompleted(i: number): boolean { return i < this.currentStep() && this._isStepValid(i); }
  isStepActive(i: number):    boolean { return i === this.currentStep(); }

  private _isStepValid(step: number): boolean {
    const fv = this.formValue();
    switch (step) {
      case 0: return !!fv['type'];
      case 1: return this._validateTarget(fv);
      case 2: return !!fv['date'] && !!fv['startTime'] && this._recurrenceErrors(fv).length === 0;
      case 3: return this.selectedWasteTypes().length > 0;
      case 4: return this.selectedTeamIds().length > 0;
      case 5:
        if (this.hasBlockingConflict()) return false;
        if (this.hasOnlyWarningConflicts()) return this.acknowledgeConflicts();
        return true;
      case 6: return !!fv['libelle'];
      default: return true;
    }
  }

  private _validateTarget(fv: Record<string, any>): boolean {
    const t = fv['type'];
    if (t === 'individuel') return !!fv['clientId'];
    if (t === 'groupe') {
      const mode = this.groupMode();
      if (mode === 'new')      return !!fv['groupName'] && this.selectedClients().length >= 2;
      if (mode === 'existing') return !!this.selectedExistingGroupId();
      return false;
    }
    if (t === 'zone')       return !!(fv['quartierId'] || fv['secteurId']);
    if (t === 'secteur')    return !!fv['secteurId'];
    return false;
  }

  private _getStepErrors(step: number): string[] {
    const errs: string[] = [];
    const fv = this.formValue();
    const t  = fv['type'];
    switch (step) {
      case 0: if (!t) errs.push('Sélectionnez un type de planning'); break;
      case 1:
        if (t === 'individuel' && !fv['clientId']) errs.push('Sélectionnez un client');
        if (t === 'groupe') {
          const mode = this.groupMode();
          if (!mode)                                               errs.push('Choisissez "Nouveau groupe" ou "Groupe existant"');
          else if (mode === 'new' && !fv['groupName'])            errs.push('Entrez un nom de groupe');
          else if (mode === 'new' && this.selectedClients().length < 2) errs.push('Sélectionnez au moins 2 clients');
          else if (mode === 'existing' && !this.selectedExistingGroupId()) errs.push('Sélectionnez un groupe existant');
        }
        if (t === 'zone' && !fv['quartierId'])    errs.push('Sélectionnez un quartier');
        if (t === 'secteur' && !fv['secteurId'])  errs.push('Sélectionnez un secteur');
        break;
      case 2:
        if (!fv['date'])      errs.push('Sélectionnez une date');
        if (!fv['startTime']) errs.push("Entrez l'heure de début");
        errs.push(...this._recurrenceErrors(fv));
        break;
      case 3: if (!this.selectedWasteTypes().length) errs.push('Sélectionnez au moins un type de déchet'); break;
      case 4: if (!this.selectedTeamIds().length)    errs.push('Sélectionnez au moins une équipe'); break;
      case 6: if (!fv['libelle'])                    errs.push('Entrez un nom pour le planning'); break;
    }
    return errs;
  }

  // ── Client search (individuel) ───────────────────────────────
  private static readonly DEFAULT_CLIENT_SUGGESTIONS_COUNT = 8;

  /** Quelques clients de l'agence, avant toute saisie — évite une liste vide au premier clic sur le champ. */
  private _showDefaultClientSuggestions(): void {
    this.filteredClients.set(this.apiClients().slice(0, PlanningCreate.DEFAULT_CLIENT_SUGGESTIONS_COUNT));
  }

  /** Déclenché au focus du champ — charge les clients si pas encore fait, puis affiche les suggestions par défaut. */
  onClientSearchFocus(): void {
    if (this.clientSearchQuery().trim()) return; // une recherche est déjà en cours, ne pas l'écraser
    if (!this.apiClients().length && !this.isLoadingClients()) {
      this._loadClients();
    } else {
      this._showDefaultClientSuggestions();
    }
  }

  searchClients(query: string): void {
    this.clientSearchQuery.set(query);
    if (!query.trim()) { this._showDefaultClientSuggestions(); return; }
    const q = query.toLowerCase();
    this.filteredClients.set(
      this.apiClients().filter(c => c.name.toLowerCase().includes(q) || c.address.toLowerCase().includes(q))
    );
    
    if (this.filteredClients().length < 3) {
      this._loadClients(query);
    }
  }

  selectClient(client: ClientOpt): void {
    this.form.patchValue({ clientId: client.id, clientName: client.name });
    this.selectedClients.set([client]);
    this.filteredClients.set([]);
    this.clientSearchQuery.set(client.name);
    this._loadClientServiceLocations(client.id);
  }

  clearClient(): void {
    this.form.patchValue({ clientId: '', clientName: '' });
    this.selectedClients.set([]);
    this.clientSearchQuery.set('');
    this.clientServiceLocations.set([]);
    this.selectedServiceLocationId.set(null);
  }

  /** Phase 7 — n'affiche un sélecteur que si le client a 2+ lieux actifs (principe
   * "1 lieu = invisible") ; avec 0 ou 1 lieu, le backend retombe sur isPrimary.
   * Ne propose que les lieux éligibles (abonnement/contrat actif pour cette agence) — un
   * lieu sans abonnement serait de toute façon rejeté à la création du planning
   * (createPlanningV2), autant ne pas le laisser choisissable ici. */
  private _loadClientServiceLocations(clientId: string): void {
    this.clientServiceLocations.set([]);
    this.selectedServiceLocationId.set(null);
    const agencyId = this.svc.agencyId;
    this.serviceLocationSvc.listByClient$(clientId, agencyId).subscribe({
      next: ({ data }) => this.clientServiceLocations.set((data || []).filter((loc) => loc.eligible !== false)),
      error: () => this.clientServiceLocations.set([]),
    });
  }

  selectServiceLocation(id: string): void {
    this.selectedServiceLocationId.set(id || null);
  }

  // ── Group mode ───────────────────────────────────────────────
  setGroupMode(mode: 'new' | 'existing'): void {
    this.groupMode.set(mode);
    if (mode === 'existing') this._loadExistingGroups();
    if (mode === 'new') {
      this._loadGcsClients();
      if (!this.gcsNeighborhoodsLoaded) {
        this.gcsNeighborhoodsLoaded = true;
        this._loadGcsNeighborhoodOptions();
      }
    }
  }

  private _loadExistingGroups(): void {
    const agencyId = this.svc.agencyId;
    if (!agencyId) return;
    this.isLoadingGroups.set(true);
    this.svc.getClientGroups(agencyId).subscribe({
      next: groups => { this.existingGroups.set(groups); this.isLoadingGroups.set(false); },
      error: () => { this.existingGroups.set([]); this.isLoadingGroups.set(false); },
    });
  }

  selectExistingGroup(group: any): void {
    this.selectedExistingGroupId.set(group._id);
  }

  /** Message d'erreur du domaine ClientGroup  */
  private _groupErrorMessage(err: any, fallback: string): string {
    return err?.error?.error ?? fallback;
  }

  toggleManageGroup(group: any, event: Event): void {
    event.stopPropagation();
    const next = this.managingGroupId() === group._id ? null : group._id;
    this.managingGroupId.set(next);
    this.groupMemberSearchQuery.set('');
    this.groupMemberSuggestions.set([]);
    if (next && !this.apiClients().length && !this.isLoadingClients()) {
      this._loadClients();
    }
  }

  readonly groupMutationEnCours = signal<string | null>(null);
  async deleteExistingGroup(group: any, event: Event): Promise<void> {
    event.stopPropagation();
    if (this.groupMutationEnCours()) return;
    const ok = await this.confirmDialog.confirm({
      title: `Supprimer le groupe "${group.name}" ?`,
      message: `Supprimer le groupe "${group.name}" ? Cette action est irréversible.`,
      variant: 'danger',
      confirmLabel: 'Supprimer',
    });
    if (!ok) return;
    this.groupMutationEnCours.set(group._id);
    this.svc.deleteClientGroup(group._id).subscribe({
      next: () => {
        this.groupMutationEnCours.set(null);
        this.existingGroups.update(list => list.filter(g => g._id !== group._id));
        if (this.selectedExistingGroupId() === group._id) this.selectedExistingGroupId.set(null);
        if (this.managingGroupId() === group._id) this.managingGroupId.set(null);
        this.msgSvc.add({ severity: 'success', summary: 'Groupe supprimé', detail: `"${group.name}" a été supprimé.` });
      },
      error: (err) => {
        this.groupMutationEnCours.set(null);
        this.msgSvc.add({ severity: 'error', summary: 'Suppression impossible', detail: this._groupErrorMessage(err, 'Impossible de supprimer ce groupe.') });
      },
    });
  }

  readonly groupMemberMutationEnCours = signal<string | null>(null);
  removeClientFromGroup(group: any, client: any, event: Event): void {
    event.stopPropagation();
    if (this.groupMemberMutationEnCours()) return;
    this.groupMemberMutationEnCours.set(client._id);
    this.svc.removeClientsFromGroup(group._id, [client._id]).subscribe({
      next: () => {
        this.groupMemberMutationEnCours.set(null);
        this._loadExistingGroups();
        this.msgSvc.add({ severity: 'success', summary: 'Client retiré', detail: `${client.firstName ?? ''} ${client.lastName ?? ''}`.trim() + ' retiré du groupe.' });
      },
      error: (err) => {
        this.groupMemberMutationEnCours.set(null);
        this.msgSvc.add({ severity: 'error', summary: 'Erreur', detail: this._groupErrorMessage(err, 'Impossible de retirer ce client.') });
      },
    });
  }

  searchGroupMemberCandidates(group: any, query: string): void {
    this.groupMemberSearchQuery.set(query);
    if (!query.trim()) { this.groupMemberSuggestions.set([]); return; }
    const q = query.toLowerCase();
    const currentMemberIds = new Set((group.clients ?? []).map((c: any) => c._id ?? c));
    this.groupMemberSuggestions.set(
      this.apiClients()
        .filter(c => !currentMemberIds.has(c.id))
        .filter(c => c.name.toLowerCase().includes(q) || c.address.toLowerCase().includes(q))
        .slice(0, 8)
    );
  }

  addClientToGroup(group: any, client: ClientOpt, event: Event): void {
    event.stopPropagation();
    if (this.groupMemberMutationEnCours()) return;
    this.groupMemberMutationEnCours.set(client.id);
    this.svc.addClientsToGroup(group._id, [client.id]).subscribe({
      next: () => {
        this.groupMemberMutationEnCours.set(null);
        this._loadExistingGroups();
        this.groupMemberSearchQuery.set('');
        this.groupMemberSuggestions.set([]);
        this.msgSvc.add({ severity: 'success', summary: 'Client ajouté', detail: `${client.name} ajouté au groupe.` });
      },
      error: (err) => {
        this.groupMemberMutationEnCours.set(null);
        this.msgSvc.add({ severity: 'error', summary: 'Erreur', detail: this._groupErrorMessage(err, "Impossible d'ajouter ce client.") });
      },
    });
  }

  // ── Group client selection ───────────────────────────────────
  toggleGroupClient(client: ClientOpt): void {
    const cur = this.selectedClients();
    this.selectedClients.set(
      cur.some(c => c.id === client.id) ? cur.filter(c => c.id !== client.id) : [...cur, client]
    );
  }
  isClientSelected(id: string): boolean { return this.selectedClients().some(c => c.id === id); }

  // ── T41 — import CSV de clients dans le groupe ───────────────
  /** Lit le fichier choisi et demande l'aperçu au serveur (rien n'est enregistré). */
  async onClientCsvSelected(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    this.csvImportError.set('');
    this.csvImportPreview.set(null);
    if (file.size > CLIENT_IMPORT_MAX_BYTES) {
      this.csvImportError.set('Fichier trop volumineux (90 Ko au maximum, environ 3 000 lignes).');
      return;
    }
    this.csvImportFileName.set(file.name);
    this.csvImportLoading.set(true);
    let text: string;
    try {
      text = await file.text();
    } catch {
      this.csvImportLoading.set(false);
      this.csvImportError.set('Impossible de lire ce fichier.');
      return;
    }
    this.svc.previewClientImport(text).subscribe({
      next: preview => {
        this.csvImportLoading.set(false);
        this.csvImportPreview.set(preview);
      },
      error: err => {
        this.csvImportLoading.set(false);
        this.csvImportError.set(err?.error?.error ?? err?.error?.message ?? "L'import a échoué.");
      },
    });
  }

  /** Nombre de clients retrouvés qui ne sont pas encore dans la sélection. */
  csvImportNewCount = computed(() => {
    const preview = this.csvImportPreview();
    if (!preview) return 0;
    const selected = new Set(this.selectedClients().map(c => c.id));
    return preview.matched.filter(m => !selected.has(m.client._id)).length;
  });

  /** Ajoute à la sélection du groupe les clients retrouvés dans le fichier. */
  applyClientCsvImport(): void {
    const preview = this.csvImportPreview();
    if (!preview) return;
    const selected = new Set(this.selectedClients().map(c => c.id));
    const added: ClientOpt[] = preview.matched
      .filter(m => !selected.has(m.client._id))
      .map(m => ({
        id:           m.client._id,
        name:         `${m.client.firstName ?? ''} ${m.client.lastName ?? ''}`.trim(),
        address:      [m.client.address?.neighborhood, m.client.address?.city].filter(Boolean).join(', '),
        zone:         m.client.address?.arrondissement ?? '',
        neighborhood: m.client.address?.neighborhood ?? '',
        phone:        m.client.phone,
      }));
    this.selectedClients.set([...this.selectedClients(), ...added]);
    this.msgSvc.add({
      severity: 'success',
      summary: 'Import CSV',
      detail: `${added.length} client(s) ajouté(s) à la sélection.`,
    });
    this.csvImportPreview.set(null);
    this.csvImportFileName.set('');
  }

  cancelClientCsvImport(): void {
    this.csvImportPreview.set(null);
    this.csvImportError.set('');
    this.csvImportFileName.set('');
  }

  // ── Grille de sélection clients (groupe "nouveau") ────────────
  private _loadGcsClients(): void {
    this.gcsLoading.set(true);
    this.svc.getClientsForAgencyPaged({
      term: this.gcsSearch().trim() || undefined,
      neighborhood: this.gcsNeighborhood() !== 'all' ? this.gcsNeighborhood() : undefined,
      page: this.gcsPage(),
      limit: this.gcsPageSize(),
    }).subscribe(({ items, total }) => {
      this.gcsClients.set(items.map((c: any) => ({
        id:           c._id,
        name:         `${c.firstName ?? ''} ${c.lastName ?? ''}`.trim(),
        address:      [c.address?.neighborhood, c.address?.city].filter(Boolean).join(', '),
        zone:         c.address?.arrondissement ?? '',
        neighborhood: c.address?.neighborhood ?? '',
        phone:        c.phone,
      })));
      this.gcsTotal.set(total);
      this.gcsLoading.set(false);
    });
  }

  /** Chargement ponctuel (sans page/limit — comportement déjà supporté par
   * getClientsForAgency, inchangé) pour déduire les quartiers réellement présents chez
   * les clients de l'agence, indépendamment de la pagination de la grille. */
  private _loadGcsNeighborhoodOptions(): void {
    this.svc.getClientsForAgency({}).subscribe(clients => {
      const set = new Set<string>();
      for (const c of clients) {
        const n = c.address?.neighborhood;
        if (n) set.add(n);
      }
      this.gcsNeighborhoodOptions.set([...set].sort((a, b) => a.localeCompare(b)));
    });
  }

  onGcsSearchChange(value: string): void {
    this.gcsSearch.set(value);
    if (this.gcsSearchDebounce) clearTimeout(this.gcsSearchDebounce);
    this.gcsSearchDebounce = setTimeout(() => {
      this.gcsPage.set(1);
      this._loadGcsClients();
    }, 350);
  }
  onGcsNeighborhoodChange(value: string): void {
    this.gcsNeighborhood.set(value);
    this.gcsPage.set(1);
    this._loadGcsClients();
  }
  resetGcsFilters(): void {
    this.gcsSearch.set('');
    this.gcsNeighborhood.set('all');
    this.gcsPage.set(1);
    this._loadGcsClients();
  }
  setGcsSort(sort: 'name_asc' | 'name_desc'): void {
    this.gcsSort.set(sort);
  }
  setGcsViewMode(mode: 'list' | 'card'): void {
    this.gcsViewMode.set(mode);
  }
  changeGcsPageSize(size: number): void {
    this.gcsPageSize.set(size);
    this.gcsPage.set(1);
    this._loadGcsClients();
  }
  goToGcsPage(page: number): void {
    if (page < 1 || page > this.gcsTotalPages()) return;
    this.gcsPage.set(page);
    this._loadGcsClients();
  }
  nextGcsPage(): void { this.goToGcsPage(this.gcsPage() + 1); }
  previousGcsPage(): void { this.goToGcsPage(this.gcsPage() - 1); }
  getGcsPaginationPages(): number[] {
    const pages: number[] = [];
    const maxPagesToShow = 5;
    const half = Math.floor(maxPagesToShow / 2);
    const total = this.gcsTotalPages();
    let start = Math.max(1, this.gcsPage() - half);
    const end = Math.min(total, start + maxPagesToShow - 1);
    if (end - start + 1 < maxPagesToShow) start = Math.max(1, end - maxPagesToShow + 1);
    for (let i = start; i <= end; i += 1) pages.push(i);
    return pages;
  }
  /** Sélectionne les clients de la page courante non encore sélectionnés — pas
   * l'intégralité des clients de l'agence (potentiellement ~1000), pour rester simple
   * et prévisible. */
  selectAllGcsOnPage(): void {
    const cur = this.selectedClients();
    const ids = new Set(cur.map(c => c.id));
    const toAdd = this.gcsClients().filter(c => !ids.has(c.id));
    if (toAdd.length) this.selectedClients.set([...cur, ...toAdd]);
  }
  clearSelectedClients(): void {
    this.selectedClients.set([]);
  }

  // ── Grille de sélection client (individuel) ───────────────────
  private _loadIcsClients(): void {
    this.icsLoading.set(true);
    this.svc.getClientsForAgencyPaged({
      term: this.icsSearch().trim() || undefined,
      neighborhood: this.icsNeighborhood() !== 'all' ? this.icsNeighborhood() : undefined,
      page: this.icsPage(),
      limit: this.icsPageSize(),
    }).subscribe(({ items, total }) => {
      this.icsClients.set(items.map((c: any) => ({
        id:                c._id,
        name:              `${c.firstName ?? ''} ${c.lastName ?? ''}`.trim(),
        address:           [c.address?.neighborhood, c.address?.city].filter(Boolean).join(', '),
        zone:              c.address?.arrondissement ?? '',
        neighborhood:      c.address?.neighborhood ?? '',
        phone:             c.phone,
        eligible:          c.eligibility?.eligible,
        eligibilityReason: c.eligibility?.reason,
      })));
      this.icsTotal.set(total);
      this.icsLoading.set(false);
    });
  }

  /** Chargement ponctuel (mêmes garanties que _loadGcsNeighborhoodOptions ci-dessus). */
  private _loadIcsNeighborhoodOptions(): void {
    this.svc.getClientsForAgency({}).subscribe(clients => {
      const set = new Set<string>();
      for (const c of clients) {
        const n = c.address?.neighborhood;
        if (n) set.add(n);
      }
      this.icsNeighborhoodOptions.set([...set].sort((a, b) => a.localeCompare(b)));
    });
  }

  /** Appelé une seule fois quand on arrive sur le type "individuel" (voir _watchTypeChange). */
  private _ensureIcsLoaded(): void {
    this._loadIcsClients();
    if (!this.icsNeighborhoodsLoaded) {
      this.icsNeighborhoodsLoaded = true;
      this._loadIcsNeighborhoodOptions();
    }
  }

  onIcsSearchChange(value: string): void {
    this.icsSearch.set(value);
    if (this.icsSearchDebounce) clearTimeout(this.icsSearchDebounce);
    this.icsSearchDebounce = setTimeout(() => {
      this.icsPage.set(1);
      this._loadIcsClients();
    }, 350);
  }
  onIcsNeighborhoodChange(value: string): void {
    this.icsNeighborhood.set(value);
    this.icsPage.set(1);
    this._loadIcsClients();
  }
  resetIcsFilters(): void {
    this.icsSearch.set('');
    this.icsNeighborhood.set('all');
    this.icsPage.set(1);
    this._loadIcsClients();
  }
  setIcsSort(sort: 'name_asc' | 'name_desc'): void {
    this.icsSort.set(sort);
  }
  setIcsViewMode(mode: 'list' | 'card'): void {
    this.icsViewMode.set(mode);
  }
  changeIcsPageSize(size: number): void {
    this.icsPageSize.set(size);
    this.icsPage.set(1);
    this._loadIcsClients();
  }
  goToIcsPage(page: number): void {
    if (page < 1 || page > this.icsTotalPages()) return;
    this.icsPage.set(page);
    this._loadIcsClients();
  }
  nextIcsPage(): void { this.goToIcsPage(this.icsPage() + 1); }
  previousIcsPage(): void { this.goToIcsPage(this.icsPage() - 1); }
  getIcsPaginationPages(): number[] {
    const pages: number[] = [];
    const maxPagesToShow = 5;
    const half = Math.floor(maxPagesToShow / 2);
    const total = this.icsTotalPages();
    let start = Math.max(1, this.icsPage() - half);
    const end = Math.min(total, start + maxPagesToShow - 1);
    if (end - start + 1 < maxPagesToShow) start = Math.max(1, end - maxPagesToShow + 1);
    for (let i = start; i <= end; i += 1) pages.push(i);
    return pages;
  }

  // ── Zone selector output ─────────────────────────────────────
  onZoneSelected(sel: ZoneSelection): void {
    this.form.patchValue({
      ville:           sel.ville          ?? '',
      villeId:         sel.villeId        ?? '',
      arrondissement:  sel.arrondissement ?? '',
      arrondissementId:sel.arrondissementId ?? '',
      secteur:         sel.secteur        ?? '',
      secteurId:       sel.secteurId      ?? '',
      quartier:        sel.quartier       ?? '',
      quartierId:      sel.quartierId     ?? '',
    }, { emitEvent: true });
    this.zoneClientCount.set(sel.clientCount);
    this.zoneServiceLocationCount.set(sel.serviceLocationCount ?? null);
  }

  // ── Waste types ──────────────────────────────────────────────
  toggleWasteType(id: WasteType): void {
    const cur  = this.selectedWasteTypes();
    const next = cur.includes(id) ? cur.filter(w => w !== id) : [...cur, id];
    this.selectedWasteTypes.set(next);
    this.form.get('wasteTypes')?.setValue(next);
    // T30 — les déchets changent : revérifier les véhicules des équipes choisies.
    if (this.selectedTeamIds().length) this.runConflictCheck();
  }
  isWasteTypeSelected(id: WasteType): boolean { return this.selectedWasteTypes().includes(id); }

  // ── Conflict check ────────────────────────────────────────────
  runConflictCheck(): void {
    const teamIds = this.selectedTeamIds();
    const dateVal = this.formValue()['date'];
    if (!teamIds.length || !dateVal) { this.conflicts.set([]); return; }
    this.checkingConflicts.set(true);
    this.acknowledgeConflicts.set(false);
    const fv = this.formValue();
    this.svc.checkConflicts(
      this._dateToApiStr(dateVal), teamIds, this.editId() ?? undefined,
      {
        type: fv['type'],
        villeId: fv['villeId'],
        arrondissementId: fv['arrondissementId'],
        secteurId: fv['secteurId'],
        quartierId: fv['quartierId'],
        clientId: fv['clientId'],
        groupeId: this.groupMode() === 'existing' ? this.selectedExistingGroupId() ?? undefined : undefined,
        serviceLocationId: this.selectedServiceLocationId() ?? undefined,
        // T30 — véhicule de l'équipe adapté aux déchets choisis.
        typeDechets: this.selectedWasteTypes(),
        // T29 — le conflit d'équipe porte sur le créneau horaire.
        startTime: fv['startTime'] || undefined,
        endTime: fv['endTime'] || undefined,
      },
    ).subscribe({
      next:  res => { this.conflicts.set(res.conflicts ?? []); this.checkingConflicts.set(false); },
      error: ()  => { this.conflicts.set([]);                  this.checkingConflicts.set(false); },
    });
  }

  /** Identifiants des équipes d'un planning chargé, dans l'ordre. */
  private _teamIdsOf(planning: { teamId?: string | null; equipeIds?: string[] }): string[] {
    const ids = (planning.equipeIds ?? []).filter(Boolean);
    if (ids.length) return [...ids];
    return planning.teamId ? [planning.teamId] : [];
  }

  /** T25 — enregistre la nouvelle liste d'équipes (mode édition) ou la garde en local. */
  private _applyTeams(ids: string[], errorMsg: string): void {
    if (!this.isEditMode()) {
      this.selectedTeamIds.set(ids);
      this.form.get('teams')?.setValue(ids);
      return;
    }
    this.teamSaving.set(true);
    this.svc.updatePlanning(this.editId()!, this._buildEditBody(ids)).subscribe({
      next:  p   => { this.selectedTeamIds.set(this._teamIdsOf(p)); this.teamSaving.set(false); },
      error: err => {
        this.msgSvc.add({ severity: 'error', summary: 'Erreur', detail: err?.error?.message ?? err?.error?.error?.message ?? errorMsg });
        this.teamSaving.set(false);
      },
    });
  }

  addTeamChip(teamId: string): void {
    if (!teamId || this.teamSaving()) return;
    const cur = this.selectedTeamIds();
    if (cur.includes(teamId)) return;
    this._applyTeams(this.multiTeamAllowed() ? [...cur, teamId] : [teamId], 'Impossible d\'ajouter l\'équipe');
  }

  removeTeamChip(teamId?: string): void {
    if (this.teamSaving()) return;
    const next = teamId ? this.selectedTeamIds().filter(id => id !== teamId) : [];
    this._applyTeams(next, 'Impossible de retirer l\'équipe');
  }

  private _buildEditBody(teamIds: string[]): any {
    const v = this.form.getRawValue();
    const body: any = {
      type:        v.type,
      libelle:     v.libelle,
      frequency:   v.frequency,
      ...this._recurrenceBody(v),
      date:        this.pickedDateStr() || this._dateToApiStr(v.date),
      startTime:   v.startTime,
      endTime:     v.endTime || undefined,
      typeDechets: this.selectedWasteTypes(),
      teamId:      teamIds[0] ?? undefined,
      equipeIds:   teamIds,
      notes:       v.notes || undefined,
    };
    if (v.clientId) {
      body.clientId = v.clientId;
      if (this.selectedServiceLocationId()) body.serviceLocationId = this.selectedServiceLocationId();
    }
    if (v.groupName)         body.groupeId          = v.groupName;
    if (v.villeId)           body.villeId           = v.villeId;
    if (v.arrondissementId)  body.arrondissementId  = v.arrondissementId;
    if (v.secteurId)         body.secteurId         = v.secteurId;
    if (v.quartierId)        body.quartierId        = v.quartierId;

    const cc = this.estimatedHouseholds();
    if (cc !== null && cc > 0) {
      body.clientsCount = cc;
      body.estimatedDuration = Math.ceil((cc * 5) / Math.max(1, teamIds.length));
    }
    return body;
  }

  // ── Publication directe (mode édition) ───────────────────────
  publishDraft(): void {
    if (this.isPublishing() || !this.editId()) return;
    this.isPublishing.set(true);
    this.svc.publishPlanning(this.editId()!).subscribe({
      next: () => {
        this.msgSvc.add({ severity: 'success', summary: 'Publié', detail: 'Planning publié avec succès' });
        this.isPublishing.set(false);
        setTimeout(() => this.router.navigate(['/planning/dashboard']), 1500);
      },
      error: err => {
        const detail = err?.error?.message ?? err?.error?.error?.message ?? 'Erreur lors de la publication';
        this.msgSvc.add({ severity: 'error', summary: 'Erreur de publication', detail });
        this.isPublishing.set(false);
      },
    });
  }

  // ── Team conflict detector output ────────────────────────────
  onTeamsChange(ids: string[]): void {
    // Planning individuel : une seule équipe, la dernière choisie.
    const next = this.multiTeamAllowed() ? [...ids] : ids.slice(-1);
    this.selectedTeamIds.set(next);
    this.form.get('teams')?.setValue(next);
  }

  toggleTeam(id: string): void {
    const cur = this.selectedTeamIds();
    let next: string[];
    if (cur.includes(id)) next = cur.filter(x => x !== id);
    else next = this.multiTeamAllowed() ? [...cur, id] : [id];
    this.selectedTeamIds.set(next);
    this.form.get('teams')?.setValue(next);
  }
  isTeamSelected(id: string): boolean { return this.selectedTeamIds().includes(id); }

  // ── End time auto-calc ───────────────────────────────────────
  calculateEndTime(): void {
    const start = this.form.get('startTime')?.value as string;
    const h = this.estimatedHouseholds();

    if (!start || !h) return;
    const [hh, mm] = start.split(':').map(Number);
    const endMin   = hh * 60 + mm + (this.estimatedMinutes() ?? Math.ceil(h * 5));
    const eh = Math.floor(endMin / 60) % 24;
    const em = endMin % 60;
    this.form.get('endTime')?.setValue(`${String(eh).padStart(2,'0')}:${String(em).padStart(2,'0')}`);
  }

  // ── Publication toggle ───────────────────────────────────────
  toggleField(field: string): void {
    this.form.get(field)?.setValue(!this.form.get(field)?.value);
  }

  useAutoName(): void {
    this.form.get('libelle')?.setValue(this.autoName());
  }

  // ── Submit ───────────────────────────────────────────────────
  submitForm(): void {
    if (!this._isStepValid(6) || this.isSubmitting()) return;
    this.isSubmitting.set(true);

    const v         = this.form.value;
    const agencyId  = this.svc.agencyId;
    const managerId = this.svc.managerId;

    const teamIds = this.selectedTeamIds();
    const body: any = {
      type:        v.type as PlanningType,
      libelle:     v.libelle,
      frequency:   v.frequency,
      ...this._recurrenceBody(v),
      date:        this.pickedDateStr() || this._dateToApiStr(v.date),
      startTime:   v.startTime,
      endTime:     v.endTime || undefined,
      typeDechets: this.selectedWasteTypes(),
      teamId:      teamIds[0] ?? undefined,
      equipeIds:   teamIds,
      agencyId,
      managerId:   managerId || undefined,
      notes:       v.notes || undefined,
    };

    if (v.type === 'individuel') {
      body.clientId = v.clientId;
      // Optionnel — absent : le backend retombe sur le lieu isPrimary du client.
      if (this.selectedServiceLocationId()) body.serviceLocationId = this.selectedServiceLocationId();
    }
    if (v.villeId)          body.villeId          = v.villeId;
    if (v.arrondissementId) body.arrondissementId = v.arrondissementId;
    if (v.secteurId)        body.secteurId        = v.secteurId;
    if (v.quartierId)       body.quartierId       = v.quartierId;

    body.acknowledgeConflicts = this.acknowledgeConflicts();

    const clientsCount = this.estimatedHouseholds();
    if (clientsCount !== null && clientsCount > 0) {
      body.clientsCount      = clientsCount;
      body.estimatedDuration = this.estimatedMinutes() ?? Math.ceil(clientsCount * 5);
    }

    const doFinalize = (finalBody: any) => {
      if (this.isEditMode()) {
        this.svc.updatePlanning(this.editId()!, finalBody).subscribe({
          next: planning => {
            this.msgSvc.add({ severity: 'success', summary: 'Modifié', detail: `Planning ${planning.reference} mis à jour !` });
            this.isSubmitting.set(false);
            setTimeout(() => this.router.navigate(['/planning/dashboard']), 1500);
          },
          error: err => {
            const msg = err?.error?.error?.message ?? 'Impossible de mettre à jour le planning';
            this.msgSvc.add({ severity: 'error', summary: 'Erreur', detail: msg });
            this.isSubmitting.set(false);
          },
        });
      } else {
        this.svc.createPlanning(finalBody).subscribe({
          next: planning => {
            localStorage.removeItem('planning_draft');
            this.msgSvc.add({ severity: 'success', summary: 'Succès', detail: `Planning ${planning.reference} créé !` });
            if (v.publishImmediately && planning.status === 'brouillon') {
              this.svc.publishPlanning(planning.id).subscribe({
                next:  () => setTimeout(() => this.router.navigate(['/planning/dashboard']), 1500),
                error: () => setTimeout(() => this.router.navigate(['/planning/dashboard']), 1500),
              });
            } else {
              setTimeout(() => this.router.navigate(['/planning/dashboard']), 1500);
            }
            this.isSubmitting.set(false);
          },
          error: err => {
            const msg = err?.error?.error?.message ?? 'Impossible de créer le planning';
            this.msgSvc.add({ severity: 'error', summary: 'Erreur', detail: msg });
            this.isSubmitting.set(false);
          },
        });
      }
    };

    // Résolution du groupeId selon le mode
    if (v.type === 'groupe') {
      if (this.groupMode() === 'new') {
        this.svc.createClientGroup({
          name:      v.groupName,
          agencyId,
          clientIds: this.selectedClients().map(c => c.id),
        }).subscribe({
          next: group => { body.groupeId = group._id; doFinalize(body); },
          error: err => {
            const msg = err?.error?.message ?? err?.error?.error?.message ?? 'Impossible de créer le groupe de clients';
            this.msgSvc.add({ severity: 'error', summary: 'Erreur groupe', detail: msg });
            this.isSubmitting.set(false);
          },
        });
        return;
      }
      if (this.groupMode() === 'existing') {
        body.groupeId = this.selectedExistingGroupId() ?? undefined;
      }
    }

    doFinalize(body);
  }

  clearDraft(): void {
    localStorage.removeItem('planning_draft');
    this.form.reset({ startTime: '08:00', frequency: 'unique', recurrenceInterval: 2, recurrenceDays: [], recurrenceEndDate: null, publishImmediately: true, notifyClients: true, notifyTeams: true });
    this.selectedWasteTypes.set([]);
    this.selectedTeamIds.set([]);
    this.selectedClients.set([]);
    this.currentStep.set(0);
  }

  // ── UI helpers ───────────────────────────────────────────────
  formatDate(d: any): string {
    if (!d) return '—';
    const dt = d instanceof Date ? d : new Date(d);
    return `${String(dt.getDate()).padStart(2,'0')}/${String(dt.getMonth()+1).padStart(2,'0')}/${dt.getFullYear()}`;
  }

  private _formatDateToStr(d: any): string {
    if (!d) return '';
    const dt = d instanceof Date ? d : new Date(d);
    return isNaN(dt.getTime()) ? '' : `${String(dt.getDate()).padStart(2,'0')}/${String(dt.getMonth()+1).padStart(2,'0')}/${dt.getFullYear()}`;
  }

  /** Construit une Date locale depuis une ISO string pour éviter le décalage UTC du DatePicker. */
  private _parsePlanningDate(raw: string | null | undefined): Date | null {
    if (!raw) return null;
    const part = raw.includes('T') ? raw.split('T')[0] : raw;
    const [y, m, d] = part.split('-').map(Number);
    if (!y || !m || !d) return null;
    return new Date(y, m - 1, d);
  }

  // API expects YYYY-MM-DD
  private _dateToApiStr(d: any): string {
    if (!d) return '';
    const dt = d instanceof Date ? d : new Date(d);
    return isNaN(dt.getTime()) ? '' :
      `${dt.getFullYear()}-${String(dt.getMonth()+1).padStart(2,'0')}-${String(dt.getDate()).padStart(2,'0')}`;
  }

  getTypeOption(value: string)   { return this.planningTypes.find(t => t.value === value); }
  getWasteTypeLabel(id: string)  { return this.wasteTypeOpts.find(w => w.id === id)?.label ?? id; }
  getTeamById(id: string)        { return this.apiTeams().find(t => t._id === id); }
  getFrequencyLabel(v: string)   { return this.frequencies.find(f => f.value === v)?.label ?? v; }

  joinLocation(parts: (string | null | undefined)[]): string {
    return parts.filter(v => !!v).join(' › ');
  }

  teamStatusLabel(s: string): string {
    return ({ active: 'Disponible', inactive: 'Indisponible' } as Record<string,string>)[s] ?? s;
  }

  teamStatusColor(s: string): string {
    return ({ active: '#16a34a', inactive: '#ef4444' } as Record<string,string>)[s] ?? '#64748b';
  }
}
