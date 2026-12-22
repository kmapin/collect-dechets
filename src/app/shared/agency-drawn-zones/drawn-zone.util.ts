import { LatLngPoint } from '../../services/agency-drawn-zones.service';

/** T12 — mêmes limites que le serveur (services/agencyDrawnZones.js). */
export const MAX_DRAWN_ZONES = 20;
export const MAX_ZONE_POINTS = 200;
export const MAX_ZONE_NAME = 80;

function orientation(p: LatLngPoint, q: LatLngPoint, r: LatLngPoint): number {
  const v = (q.lat - p.lat) * (r.lng - q.lng) - (q.lng - p.lng) * (r.lat - q.lat);
  if (Math.abs(v) < 1e-14) return 0;
  return v > 0 ? 1 : 2;
}
function onSegment(p: LatLngPoint, q: LatLngPoint, r: LatLngPoint): boolean {
  return Math.min(p.lng, r.lng) <= q.lng && q.lng <= Math.max(p.lng, r.lng)
    && Math.min(p.lat, r.lat) <= q.lat && q.lat <= Math.max(p.lat, r.lat);
}
function segmentsIntersect(p1: LatLngPoint, q1: LatLngPoint, p2: LatLngPoint, q2: LatLngPoint): boolean {
  const o1 = orientation(p1, q1, p2), o2 = orientation(p1, q1, q2);
  const o3 = orientation(p2, q2, p1), o4 = orientation(p2, q2, q1);
  if (o1 !== o2 && o3 !== o4) return true;
  return (o1 === 0 && onSegment(p1, p2, q1)) || (o2 === 0 && onSegment(p1, q2, q1))
    || (o3 === 0 && onSegment(p2, p1, q2)) || (o4 === 0 && onSegment(p2, q1, q2));
}

/** Vrai si deux côtés non voisins du contour fermé se croisent. */
export function contourSeCroise(points: LatLngPoint[]): boolean {
  const n = points.length;
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      if ((j + 1) % n === i || j === (i + 1) % n) continue;
      if (segmentsIntersect(points[i], points[(i + 1) % n], points[j], points[(j + 1) % n])) return true;
    }
  }
  return false;
}

function surface(points: LatLngPoint[]): number {
  let s = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i], b = points[(i + 1) % points.length];
    s += a.lng * b.lat - b.lng * a.lat;
  }
  return Math.abs(s) / 2;
}

/** Raison pour laquelle le contour ne peut pas être fermé, ou null s'il est valable. */
export function problemeContour(points: LatLngPoint[]): string | null {
  if (points.length < 3) return 'Placez au moins 3 points sur la carte.';
  if (points.length > MAX_ZONE_POINTS) return `${MAX_ZONE_POINTS} points au plus par zone.`;
  if (contourSeCroise(points)) return 'Le contour se croise : déplacez ou retirez le dernier point.';
  if (surface(points) < 1e-10) return 'Les points sont alignés : la zone n\'a pas de surface.';
  return null;
}

/** Nom proposé pour une nouvelle zone (« Zone 1 », « Zone 2 »… non encore pris). */
export function nomDisponible(existants: string[]): string {
  const pris = new Set(existants.map(n => n.trim().toLocaleLowerCase('fr')));
  let i = existants.length + 1;
  while (pris.has(`zone ${i}`)) i++;
  return `Zone ${i}`;
}
