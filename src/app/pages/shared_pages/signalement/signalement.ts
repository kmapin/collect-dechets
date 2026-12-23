import { ChangeDetectorRef, Component, EventEmitter, Input, Output, OnInit, OnDestroy } from '@angular/core';
import { Router, RouterModule } from '@angular/router';
import { NotificationService } from '../../../services/notification.service';
import { CommonModule, DatePipe, NgIf } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { AuthService } from '../../../services/auth.service';
import { AgencyService } from '../../../services/agency.service';
import { RegisterUserData } from '../../../models/user.model';
import { PLANNING_DETAIL_ROLES } from '../../../shared/notification-route.util';
import { ScrollLockDirective } from '../../../shared/scroll-lock.directive';
import { resolvePhotoUrl } from '../../../shared/photo-url.util';
import { PlanningSummaryDrawer } from '../../../components/planning-summary-drawer/planning-summary-drawer';
interface Incident {
  _id: string;
  agency?: {
    _id: string;
    name?: string;
  };
  agencyId?: {
    _id: string;
    name?: string;
  };
  clientId?:{
    _id: string;
    firstName?: string;
    lastName ?:string;
    email?:string
  };
  collectorId?: {
    _id: string;
    firstName?: string;
    lastName ?:string;
    email?:string
  }
  reportedBy?: {
    _id: string;
    firstName?: string;
    lastName?: string;
    email?: string;
    role?: string;
  };
  photos?: string[];
  agencyName?: string;
  type:
    | "missed_collection"
    | "compliance_issue"
    | "complaint"
    | "technical_issue";
  comment: string;
  description: string;
  severity: "Low" | "Medium" | "High" | "Critical";
  date: Date;
  status: "open" | "in_progress" | "pending" | "resolved" | 'Collected' | 'Reported' | 'Scheduled';
  resolutionTeamId?: { _id: string; name?: string } | null;
  resolutionStatus?: "pending" | "in_progress" | "resolved";
  createdAt?: Date;
  updatedAt?: Date;
  collecteId?: string | null;
  planningId?: { _id: string; reference?: string; libelle?: string; date?: Date } | null;
  origine?: "collecte" | "independant";
  // Renseigné par PATCH /signalements/:id/resolve une fois status='resolved'.
  resolutionComment?: string;
  resolvedAt?: Date;
}
@Component({
  selector: 'app-signalement',
  imports: [CommonModule, FormsModule, RouterModule, PlanningSummaryDrawer, ScrollLockDirective],
  templateUrl: './signalement.html',
  styleUrl: './signalement.scss',
})


export class Signalement implements OnDestroy {

  @Input() incidents: Incident[] = [];
  @Input() currentUser:RegisterUserData | null = null;
  @Input() resolvingIncidentIds: Set<string> = new Set();
  @Input() assigningIncidentIds: Set<string> = new Set();
  /** Affichage imposé par le parent (bascule Cartes / Tableau). Sans valeur : cartes pour
   *  un client, tableau pour les autres rôles (comportement historique). */
  @Input() viewMode: 'card' | 'table' | null = null;
  /** Masque la colonne Client du tableau (inutile dans l'espace du client lui-même). */
  @Input() hideClientColumn = false;

  get showTable(): boolean {
    return this.viewMode ? this.viewMode === 'table' : this.currentUser?.role !== 'client';
  }
  filteredIncidents: Incident[] = [];


  //Filter 

  incidentsFilter: "all" | "open" | "pending" | "resolved" = "all";
  severityFilter: "all" | "Low" | "Medium" | "High" | "Critical" = "all";


  //Loading states 

  @Output() isLoadingIncidents = new EventEmitter<boolean>()
  @Output() assignReportToTeam = new EventEmitter<{ incidentId: string; teamId: string }>();
  // resoudre un incident signaler emetter
  @Output() resolvedIncident = new EventEmitter<string>() ;

  showTeamPickerModal = false;
  teamPickerIncident: Incident | null = null;
  teams: any[] = [];
  selectedTeamId = '';
  isLoadingTeams = false;

  // Pagination — locale par défaut (client, mairie : `incidents` = liste complète).
  // Pagination serveur si `serverTotal` est fourni (agence) : `incidents` est alors
  // déjà la page courante, et les changements de page sont émis via `pageChange`.
  @Input() serverTotal: number | null = null;
  @Input() set serverPage(p: number) { if (p) this.currentPage = p; }
  @Input() set serverPageSize(s: number) { if (s) this.pageSize = s; }
  @Output() pageChange = new EventEmitter<{ page: number; pageSize: number }>();

  pageSize = 10;
  currentPage = 1;

  get isServerPaginated(): boolean {
    return this.serverTotal !== null && this.serverTotal !== undefined;
  }

  get totalItems(): number {
    if (this.isServerPaginated) return this.serverTotal!;
    return this.filteredIncidents.length ? this.filteredIncidents.length : this.incidents.length;
  }

  get pagedIncidents(): Incident[] {
    if (this.isServerPaginated) return this.incidents;
    const source = this.filteredIncidents.length ? this.filteredIncidents : this.incidents;
    const start = (this.currentPage - 1) * this.pageSize;
    return source.slice(start, start + this.pageSize);
  }

  get totalPages(): number {
    return Math.ceil(this.totalItems / this.pageSize) || 1;
  }

  get pageEndItem(): number {
    return Math.min(this.currentPage * this.pageSize, this.totalItems);
  }

  get pageNumbers(): number[] {
    const max = 5;
    let start = Math.max(1, this.currentPage - Math.floor(max / 2));
    const end = Math.min(this.totalPages, start + max - 1);
    if (end - start + 1 < max) start = Math.max(1, end - max + 1);
    return Array.from({ length: end - start + 1 }, (_, i) => start + i);
  }

  goToPage(page: number): void {
    if (page < 1 || page > this.totalPages || page === this.currentPage) return;
    this.currentPage = page;
    if (this.isServerPaginated) this.pageChange.emit({ page, pageSize: this.pageSize });
  }

  changePageSize(size: number): void {
    this.pageSize = size;
    this.currentPage = 1;
    if (this.isServerPaginated) this.pageChange.emit({ page: 1, pageSize: size });
  }

  planningSummaryId: string | null = null;

  viewPlanning(planningId: string | undefined): void {
    if (!planningId) return;
    const role = this.currentUser?.role;
    if (role && PLANNING_DETAIL_ROLES.has(role)) {
      this.router.navigate(['/planning/detail', planningId]);
      return;
    }
    this.planningSummaryId = planningId;
  }

    constructor(
      private authService: AuthService,
      private agencyService: AgencyService,
      private notificationService: NotificationService,
      // private sharedService: SharedService,
      private router: Router,
      private cd: ChangeDetectorRef
    ) {
      this.currentUser = this.authService.getCurrentUser();
      console.log("currentUser", this.currentUser);
    }

  filterIncidents(): void {
    this.filteredIncidents = this.incidents.filter((incident) => {
      const statusMatch =
        this.incidentsFilter === "all" ||
        incident.status === this.incidentsFilter;
      const severityMatch =
        this.severityFilter === "all" ||
        incident.severity === this.severityFilter;
      return statusMatch && severityMatch;
    });
    this.currentPage = 1;
  }
  showPicture: boolean = false;
  showPictures(): void {
    this.showPicture = !this.showPicture
  }

  investigateIncident(incidentId: string): void {
    const incident = this.incidents.find((i) => i._id === incidentId);
    if (incident) {
      incident.status = "pending";
      this.filterIncidents();
      this.notificationService.showSuccess(
        "Enquête",
        "Incident pris en charge pour enquête"
      );
    }
  }

  getSeverityIcon(severity: string): string {
    const icons = {
      critical: "error",
      high: "warning",
      medium: "info",
      low: "help",
    };
    return icons[severity as keyof typeof icons] || "help";
  }

  getSeverityText(severity: string): string {
    const texts = {
      critical: "Critique",
      high: "Élevée",
      medium: "Moyenne",
      low: "Faible",
    };
    return texts[severity as keyof typeof texts] || severity;
  }

  getIncidentTypeText(type: string): string {
    const types = {
      missed_collection: "Collecte manquée",
      compliance_issue: "Non-conformité",
      complaint: "Réclamation",
      technical_issue: "Problème technique",
      problem: "Collecte manquée",
      regular: "Incident non précisé",
      other: "Autre",
    };
    return types[type as keyof typeof types] || type;
  }

  getIncidentStatusText(status: string): string {
    const statuses = {
      open: "Ouvert",
      pending: "En cours",
      in_progress: "En cours",
      resolved: "Résolu",
      reported : "En cours",
      scheduled: "Programmée",
      collected: "Effectuée",

    };
    return statuses[status as keyof typeof statuses] || status;
  }

  visibleIncidentDrawer = false;
  detailIncident: Incident | null = null;

  openIncidentDrawer(incident: Incident): void {
    this.detailIncident = incident;
    this.visibleIncidentDrawer = true;
    this.actualiserDrawerOuvertSurBody();
  }

  closeIncidentDrawer(): void {
    this.visibleIncidentDrawer = false;
    this.detailIncident = null;
    this.actualiserDrawerOuvertSurBody();
  }

  private actualiserDrawerOuvertSurBody(): void {
    const unDrawerEstOuvert = this.visibleIncidentDrawer || !!this.selectedImage || this.showTeamPickerModal;
    document.body.classList.toggle('signalement-drawer-open', unDrawerEstOuvert);
  }

  ngOnDestroy(): void {
    document.body.classList.remove('signalement-drawer-open');
  }

  selectedImage: string | null = null;
  incidentSelected: Incident | null = null;
  /** T47 — adresse affichable d'une photo (fichier envoyé au serveur ou https). */
  photoSrc(photo: string | null | undefined): string | null {
    return resolvePhotoUrl(photo);
  }

  openImageModal(imageUrl: string, incident: Incident): void {
    this.selectedImage = imageUrl;
    this.incidentSelected = incident;
    this.actualiserDrawerOuvertSurBody();
  }

  closeImageModal(): void {
    this.selectedImage = null;
    this.actualiserDrawerOuvertSurBody();
  }
  resolveIncident(incidentId: string): void {
    if (this.resolvingIncidentIds.has(incidentId)) return;
    this.resolvedIncident.emit(incidentId);
  }

  //For Actons butttons
  contactAgency(agencyId?: string): void {
    this.router.navigate(["/agencies", agencyId], { state: { fromDashboard: true } });
    this.notificationService.showInfo(
      "Contact",
      "Ouverture des informations de contact"
    );
  }

  contactAgencyForIncident(agencyId?: string): void {
    this.contactAgency(agencyId);
  }

  isTeamAvailable(team: any): boolean {
    return !team?.status || team.status === 'active';
  }

  getTeamStatusLabel(team: any): string {
    const labels: Record<string, string> = {
      inactive: 'Inactive',
      on_mission: 'En mission',
      maintenance: 'En maintenance',
    };
    return labels[team?.status] || 'Indisponible';
  }

  openTeamPicker(incident: Incident): void {
    this.teamPickerIncident = incident;
    this.selectedTeamId = incident.resolutionTeamId?._id ?? '';
    this.showTeamPickerModal = true;
    this.actualiserDrawerOuvertSurBody();
    this.teams = [];
    const agencyId = incident.agencyId?._id ?? incident.agency?._id;
    if (!agencyId) return;
    this.isLoadingTeams = true;
    this.agencyService.getTeamsV2$(agencyId).subscribe({
      next: (teams) => {
        this.teams = teams || [];
        this.isLoadingTeams = false;
      },
      error: () => {
        this.teams = [];
        this.isLoadingTeams = false;
      },
    });
  }

  closeTeamPicker(): void {
    this.showTeamPickerModal = false;
    this.teamPickerIncident = null;
    this.selectedTeamId = '';
    this.actualiserDrawerOuvertSurBody();
  }

  confirmAssignTeam(): void {
    if (!this.teamPickerIncident || !this.selectedTeamId) return;
    if (this.assigningIncidentIds.has(this.teamPickerIncident._id)) return;
    this.assignReportToTeam.emit({ incidentId: this.teamPickerIncident._id, teamId: this.selectedTeamId });
    this.closeTeamPicker();
  }

}
