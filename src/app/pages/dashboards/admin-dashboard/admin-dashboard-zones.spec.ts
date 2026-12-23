import { AdminDashboard } from './admin-dashboard';

/**
 * Zones d'intervention de la carte « Couverture territoriale » : tous niveaux territoriaux
 * (zoneDetails) + anciens quartiers (zoneActivite) + zones dessinées. Méthodes pures,
 * testées sans instancier le tableau de bord (nombreuses dépendances).
 */
describe('AdminDashboard — zones d’intervention de la carte', () => {
  const proto = AdminDashboard.prototype as any;
  const ctx: any = {
    mapZonesOf: proto.mapZonesOf,
    zoneLevelLabel: proto.zoneLevelLabel,
  };

  const BOBO = {
    name: 'Agence de Bobo-Dioulasso Propre',
    // Aucune zone de niveau quartier : zoneActivite reste vide côté backend.
    zoneActivite: [],
    zoneDetails: [
      { territoryLevel: 'city', territoryId: 'c1', territoryName: 'Bobo-Dioulasso', city: 'Bobo-Dioulasso' },
      { territoryLevel: 'sector', territoryId: 's4', territoryName: 'Secteur 4', city: 'Bobo-Dioulasso' },
    ],
    drawnZones: [{ name: 'Marché central', polygon: { type: 'Polygon', coordinates: [[[0, 0], [1, 0], [1, 1], [0, 0]]] } }],
  };

  it('compte les zones de tout niveau, pas seulement les quartiers de zoneActivite', () => {
    const zones = proto.mapZonesOf.call(ctx, BOBO);
    expect(zones.map((z: any) => z.level)).toEqual(['city', 'sector']);
    expect(proto.agencyZoneCount.call(ctx, BOBO)).toBe(3); // 2 unités + 1 zone dessinée
  });

  it('ne double pas un quartier présent à la fois dans zoneDetails et zoneActivite', () => {
    const agency = {
      zoneActivite: ['Wemtenga', 'Zogona'],
      zoneDetails: [{ territoryLevel: 'neighborhood', territoryId: 'n1', territoryName: 'Wemtenga' }],
    };
    const zones = proto.mapZonesOf.call(ctx, agency);
    expect(zones.map((z: any) => z.name)).toEqual(['Wemtenga', 'Zogona']);
    expect(proto.agencyZoneCount.call(ctx, agency)).toBe(2);
  });

  it('gère une agence sans aucune zone', () => {
    expect(proto.agencyZoneCount.call(ctx, {})).toBe(0);
    expect(proto.agencyZoneSummary.call(ctx, {})).toBe('Aucune zone');
  });

  it('libellés lisibles par niveau', () => {
    expect(proto.zoneDisplayName.call(ctx, { name: 'Bobo-Dioulasso', level: 'city' })).toBe('Ville · Bobo-Dioulasso');
    expect(proto.zoneDisplayName.call(ctx, { name: 'Secteur 4', level: 'sector' })).toBe('Secteur 4');
    expect(proto.zoneDisplayName.call(ctx, { name: 'Wemtenga', level: 'neighborhood' })).toBe('Wemtenga');
    expect(proto.agencyZoneSummary.call(ctx, BOBO)).toBe('1 ville, 1 secteur, 1 zone dessinée');
  });
});
