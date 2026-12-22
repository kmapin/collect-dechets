import {
  AfterViewInit, Component, ElementRef, Input, OnChanges, OnDestroy, SimpleChanges, ViewChild, computed, inject, signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import * as L from 'leaflet';
import { AgencyDrawnZonesService, DrawnZone, LatLngPoint } from '../../services/agency-drawn-zones.service';
import { NotificationService } from '../../services/notification.service';
import { MAX_DRAWN_ZONES, MAX_ZONE_NAME, nomDisponible, problemeContour } from './drawn-zone.util';

const COULEURS = ['#16a34a', '#2563eb', '#d97706', '#9333ea', '#dc2626', '#0891b2'];
/** Ouagadougou : centre par défaut quand l'agence n'a encore aucune zone. */
const CENTRE_DEFAUT: L.LatLngTuple = [12.3714, -1.5197];

/**
 * T12 — zones de couverture dessinées librement sur la carte. Complète le choix des
 * zones dans le découpage territorial : un lieu de collecte situé dans une zone
 * dessinée est couvert par l'agence.
 */
@Component({
  selector: 'app-agency-drawn-zones',
  standalone: true,
  imports: [FormsModule],
  templateUrl: './agency-drawn-zones.html',
  styleUrl: './agency-drawn-zones.css',
})
export class AgencyDrawnZones implements OnChanges, AfterViewInit, OnDestroy {
  private readonly service = inject(AgencyDrawnZonesService);
  private readonly notifications = inject(NotificationService);

  @Input() agencyId: string | null | undefined = null;
  /** false : consultation seule (pas de dessin ni d'enregistrement). */
  @Input() editable = true;

  @ViewChild('mapEl') mapEl?: ElementRef<HTMLDivElement>;

  readonly zones = signal<DrawnZone[]>([]);
  readonly loading = signal(false);
  readonly saving = signal(false);
  readonly dirty = signal(false);
  readonly drawing = signal(false);
  readonly draftPoints = signal<LatLngPoint[]>([]);
  readonly draftName = signal('');
  readonly selected = signal<number | null>(null);

  readonly maxZones = MAX_DRAWN_ZONES;
  readonly maxName = MAX_ZONE_NAME;
  readonly draftProblem = computed(() => problemeContour(this.draftPoints()));
  readonly canAdd = computed(() => this.editable && !this.drawing() && this.zones().length < MAX_DRAWN_ZONES);

  private map?: L.Map;
  private zonesLayer = L.layerGroup();
  private draftLayer = L.layerGroup();

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['agencyId'] && this.agencyId) this.load();
  }

  ngAfterViewInit(): void {
    if (!this.mapEl) return;
    this.map = L.map(this.mapEl.nativeElement, { center: CENTRE_DEFAUT, zoom: 12 });
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '© <a href="https://openstreetmap.org">OpenStreetMap</a>',
      maxZoom: 19,
    }).addTo(this.map);
    this.zonesLayer.addTo(this.map);
    this.draftLayer.addTo(this.map);
    this.map.on('click', (e: L.LeafletMouseEvent) => this.addDraftPoint(e.latlng));
    this.renderZones(true);
  }

  ngOnDestroy(): void {
    this.map?.remove();
  }

  color(i: number): string { return COULEURS[i % COULEURS.length]; }

  load(): void {
    if (!this.agencyId) return;
    this.loading.set(true);
    this.service.list(this.agencyId).subscribe({
      next: zones => {
        this.zones.set(zones);
        this.dirty.set(false);
        this.loading.set(false);
        this.renderZones(true);
      },
      error: () => {
        this.loading.set(false);
        this.notifications.showError('Zones dessinées', 'Impossible de charger les zones dessinées.');
      },
    });
  }

  // ── Dessin ──────────────────────────────────────────────────
  startDrawing(): void {
    if (!this.canAdd()) return;
    this.drawing.set(true);
    this.draftPoints.set([]);
    this.draftName.set(nomDisponible(this.zones().map(z => z.name)));
    this.selected.set(null);
    this.renderDraft();
  }

  addDraftPoint(latlng: { lat: number; lng: number }): void {
    if (!this.drawing()) return;
    const p = { lat: Math.round(latlng.lat * 1e7) / 1e7, lng: Math.round(latlng.lng * 1e7) / 1e7 };
    this.draftPoints.update(pts => [...pts, p]);
    this.renderDraft();
  }

  undoPoint(): void {
    this.draftPoints.update(pts => pts.slice(0, -1));
    this.renderDraft();
  }

  cancelDrawing(): void {
    this.drawing.set(false);
    this.draftPoints.set([]);
    this.renderDraft();
  }

  finishDrawing(): void {
    const probleme = this.draftProblem();
    const name = this.draftName().trim();
    if (probleme) { this.notifications.showError('Zone incomplète', probleme); return; }
    if (!name) { this.notifications.showError('Zone incomplète', 'Donnez un nom à la zone.'); return; }
    if (this.nameTaken(name)) { this.notifications.showError('Nom déjà pris', `Une zone s'appelle déjà « ${name} ».`); return; }
    this.zones.update(z => [...z, { name: name.slice(0, MAX_ZONE_NAME), points: this.draftPoints() }]);
    this.dirty.set(true);
    this.cancelDrawing();
    this.selected.set(this.zones().length - 1);
    this.renderZones(false);
  }

  // ── Liste ───────────────────────────────────────────────────
  rename(index: number, value: string): void {
    this.zones.update(z => z.map((zone, i) => (i === index ? { ...zone, name: value } : zone)));
    this.dirty.set(true);
  }

  remove(index: number): void {
    this.zones.update(z => z.filter((_, i) => i !== index));
    this.selected.set(null);
    this.dirty.set(true);
    this.renderZones(false);
  }

  focus(index: number): void {
    this.selected.set(index);
    const zone = this.zones()[index];
    if (zone && this.map) this.map.fitBounds(L.latLngBounds(zone.points.map(p => [p.lat, p.lng] as L.LatLngTuple)), { padding: [24, 24] });
    this.renderZones(false);
  }

  save(): void {
    if (!this.agencyId || this.saving()) return;
    const zones = this.zones().map(z => ({ ...z, name: z.name.trim() }));
    const vide = zones.findIndex(z => !z.name);
    if (vide >= 0) { this.notifications.showError('Nom manquant', `La zone n° ${vide + 1} n'a pas de nom.`); return; }
    const noms = zones.map(z => z.name.toLocaleLowerCase('fr'));
    if (new Set(noms).size !== noms.length) { this.notifications.showError('Noms en double', 'Deux zones portent le même nom.'); return; }
    this.saving.set(true);
    this.service.save(this.agencyId, zones).subscribe({
      next: r => {
        this.zones.set(r.zones);
        this.dirty.set(false);
        this.saving.set(false);
        this.renderZones(false);
        const suite = r.coverageRecomputed ? ` Couverture recalculée pour ${r.coverageRecomputed} lieu(x) de collecte.` : '';
        this.notifications.showSuccess('Zones enregistrées', `Les zones dessinées sont à jour.${suite}`);
      },
      error: (err: unknown) => {
        this.saving.set(false);
        const message = err instanceof HttpErrorResponse ? (err.error?.message || err.error?.error) : null;
        this.notifications.showError('Enregistrement impossible', message || 'Les zones n\'ont pas été enregistrées.');
      },
    });
  }

  private nameTaken(name: string): boolean {
    const cle = name.trim().toLocaleLowerCase('fr');
    return this.zones().some(z => z.name.trim().toLocaleLowerCase('fr') === cle);
  }

  // ── Rendu carte ─────────────────────────────────────────────
  private renderZones(fit: boolean): void {
    if (!this.map) return;
    this.zonesLayer.clearLayers();
    const all: L.LatLngTuple[] = [];
    this.zones().forEach((zone, i) => {
      const latlngs = zone.points.map(p => [p.lat, p.lng] as L.LatLngTuple);
      all.push(...latlngs);
      const actif = this.selected() === i;
      L.polygon(latlngs, { color: this.color(i), weight: actif ? 4 : 2, fillOpacity: actif ? 0.3 : 0.15 })
        .bindTooltip(zone.name, { sticky: true })
        .on('click', () => { if (!this.drawing()) this.focus(i); })
        .addTo(this.zonesLayer);
    });
    if (fit && all.length) this.map.fitBounds(L.latLngBounds(all), { padding: [24, 24] });
  }

  private renderDraft(): void {
    if (!this.map) return;
    this.draftLayer.clearLayers();
    const latlngs = this.draftPoints().map(p => [p.lat, p.lng] as L.LatLngTuple);
    if (latlngs.length >= 3) {
      L.polygon(latlngs, { color: '#0f172a', weight: 2, dashArray: '6 4', fillOpacity: 0.1 }).addTo(this.draftLayer);
    } else if (latlngs.length === 2) {
      L.polyline(latlngs, { color: '#0f172a', weight: 2, dashArray: '6 4' }).addTo(this.draftLayer);
    }
    latlngs.forEach(ll => L.circleMarker(ll, { radius: 5, color: '#0f172a', fillColor: '#fff', fillOpacity: 1, weight: 2 }).addTo(this.draftLayer));
  }
}
