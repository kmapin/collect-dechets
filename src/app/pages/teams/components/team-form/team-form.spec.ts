import { TestBed } from '@angular/core/testing';
import { TeamForm } from './team-form';
import { Team } from '../../models/team.model';

const vehicle = { id: 'v1', plate: '11-AA', model: 'Dyna', type: 'camion' as const, capacityTons: 3, status: 'disponible' as const };

describe('TeamForm - champs obligatoires et fonctions (T15, T18)', () => {
  function create(team: Team | null = null): TeamForm {
    TestBed.configureTestingModule({ imports: [TeamForm] });
    const fixture = TestBed.createComponent(TeamForm);
    const cmp = fixture.componentInstance;
    cmp.availableVehicles = [vehicle];
    cmp.availableZones = [{ id: 'z1', name: 'Zogona', ville: 'Ouagadougou', householdsCount: 0 }];
    cmp.team = team;
    cmp.ngOnInit();
    return cmp;
  }

  function addMember(cmp: TeamForm, name: string): number {
    cmp.addMember();
    const i = cmp.membersArray.length - 1;
    cmp.membersArray.at(i).patchValue({ name, phone: `7000000${i}` });
    return i;
  }

  it('refuse la création sans chef, puis sans véhicule, puis sans zone', () => {
    const cmp = create();
    let saved = 0;
    cmp.save.subscribe(() => saved++);
    cmp.form.patchValue({ name: 'Équipe Nord' });
    const i = addMember(cmp, 'Awa');

    cmp.onSubmit();
    expect(cmp.submitError).toContain("chef d'équipe");
    expect(cmp.activeTab).toBe(1);

    cmp.setFonction(i, 'superviseur');
    cmp.onSubmit();
    expect(cmp.submitError).toContain('véhicule');
    expect(cmp.activeTab).toBe(2);

    cmp.form.patchValue({ vehicleId: 'v1' });
    cmp.onSubmit();
    expect(cmp.submitError).toContain('zone');

    cmp.toggleZone('z1');
    cmp.onSubmit();
    expect(cmp.submitError).toBe(null);
    expect(saved).toBe(1);
  });

  it('T18 : désigner un chauffeur ou un chef retire la fonction au membre qui l\'avait', () => {
    const cmp = create();
    const a = addMember(cmp, 'Awa');
    const b = addMember(cmp, 'Issa');
    cmp.setFonction(a, 'chauffeur');
    cmp.setFonction(b, 'chauffeur');
    expect(cmp.membersArray.at(a).get('fonction')!.value).toBe(null);
    expect(cmp.membersArray.at(b).get('fonction')!.value).toBe('chauffeur');

    cmp.setFonction(a, 'superviseur');
    expect(cmp.compositionError()).toBe(null);
    expect(cmp.chefLabel()).toBe('Awa');
  });

  it('une équipe créée avant la règle (sans véhicule, zone ni chef) reste modifiable', () => {
    const ancienne: Team = {
      id: 't1', code: 'EQ-001', name: 'Ancienne', status: 'active', color: '#3b82f6', zones: [],
      members: [{ id: 'm1', userId: null, name: 'Awa', phone: '70000001', role: 'collector', availability: 'disponible', joinedAt: '' }],
      workload: 0, completedMissions: 0, totalMissions: 0, successRate: 0, recentMissions: [], createdAt: '', updatedAt: '',
    };
    const cmp = create(ancienne);
    let saved = 0;
    cmp.save.subscribe(() => saved++);
    expect(cmp.vehicleOptional).toBe(true);
    expect(cmp.compositionError()).toBe(null);
    cmp.form.patchValue({ name: 'Ancienne renommée' });
    cmp.onSubmit();
    expect(saved).toBe(1);
  });
});
