import { of } from 'rxjs';
import { MunicipalityDashboard, Incident } from './municipality-dashboard';

function buildIncident(overrides: Partial<Incident>): Incident {
  return {
    _id: 'incident-x',
    agencyName: 'Agence Test',
    type: 'missed_collection',
    comment: '',
    description: '',
    severity: 'Low',
    date: new Date(),
    status: 'open',
    createdAt: new Date(),
    ...overrides,
  };
}

describe('MunicipalityDashboard - filterIncidents', () => {
  let component: MunicipalityDashboard;

  beforeEach(() => {
    component = new MunicipalityDashboard(
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any
    );

    component.incidents = [
      buildIncident({ _id: '1', status: 'open', severity: 'Critical' }),
      buildIncident({ _id: '2', status: 'pending', severity: 'Medium' }),
      buildIncident({ _id: '3', status: 'resolved', severity: 'Low' }),
      buildIncident({ _id: '4', status: 'open', severity: 'High' }),
    ];
  });

  it('keeps every incident when both filters are "all" (this drives the visible incident count)', () => {
    component.incidentsFilter = 'all';
    component.severityFilter = 'all';
    component.filterIncidents();
    expect(component.filteredIncidents.length).toBe(4);
  });

  it('changing the status filter changes the rendered incident count', () => {
    component.incidentsFilter = 'open';
    component.severityFilter = 'all';
    component.filterIncidents();
    expect(component.filteredIncidents.length).toBe(2);
    expect(component.filteredIncidents.every((i) => i.status === 'open')).toBe(true);
  });

  it('changing the severity filter changes the rendered incident count (case must match Incident.severity)', () => {
    component.incidentsFilter = 'all';
    component.severityFilter = 'Critical';
    component.filterIncidents();
    expect(component.filteredIncidents.length).toBe(1);
    expect(component.filteredIncidents[0]._id).toBe('1');
  });

  it('combining both filters narrows the count further', () => {
    component.incidentsFilter = 'open';
    component.severityFilter = 'High';
    component.filterIncidents();
    expect(component.filteredIncidents.length).toBe(1);
    expect(component.filteredIncidents[0]._id).toBe('4');
  });

  it('returns an empty list when no incident matches the combination (empty-state case)', () => {
    component.incidentsFilter = 'resolved';
    component.severityFilter = 'Critical';
    component.filterIncidents();
    expect(component.filteredIncidents.length).toBe(0);
  });
});

describe('MunicipalityDashboard - getIncidentBreakdown', () => {
  let component: MunicipalityDashboard;

  beforeEach(() => {
    component = new MunicipalityDashboard(
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any
    );
  });

  it('returns an empty breakdown when no incidents are loaded (no divide-by-zero)', () => {
    component.incidents = [];
    expect(component.getIncidentBreakdown()).toEqual([]);
  });

  it('groups incidents by category and computes the exact percentage of each', () => {
    // Test fixtures only — not shipped in the component.
    component.incidents = [
      buildIncident({ _id: '1', type: 'missed_collection' }),
      buildIncident({ _id: '2', type: 'missed_collection' }),
      buildIncident({ _id: '3', type: 'compliance_issue' }),
      buildIncident({ _id: '4', type: 'complaint' }),
    ];

    expect(component.getIncidentBreakdown()).toEqual([
      { type: 'Collecte manquée', count: 2, percentage: 50 },
      { type: 'Non-conformité', count: 1, percentage: 25 },
      { type: 'Réclamation', count: 1, percentage: 25 },
    ]);
  });

  it('merges legacy "problem" incidents into the same "Collecte manquée" bucket as "missed_collection"', () => {
    component.incidents = [
      buildIncident({ _id: '1', type: 'missed_collection' }),
      buildIncident({ _id: '2', type: 'problem' as any }),
    ];

    expect(component.getIncidentBreakdown()).toEqual([
      { type: 'Collecte manquée', count: 2, percentage: 100 },
    ]);
  });
});

describe('MunicipalityDashboard - loadPerformanceOverview', () => {
  it('calls GET /municipality/performance-overview (adminService) and populates performanceOverview', () => {
    const adminService = {
      getPerformanceOverview$: () => of({ data: { averageSatisfaction: 4.1, complianceRate: 88 } }),
    };
    const component = new MunicipalityDashboard(
      {} as any,
      {} as any,
      adminService as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any
    );

    component.loadPerformanceOverview();

    expect(component.performanceOverview).toEqual({ averageSatisfaction: 4.1, complianceRate: 88 });
    expect(component.isLoadingPerformanceOverview).toBe(false);
  });
});

describe('MunicipalityDashboard - directives (T57)', () => {
  function build(adminService: any, notificationService: any = { showSuccess: () => {}, showError: () => {} }) {
    const agencyService = {
      getAllAgenciesFromApi: () => of({ data: [{ _id: 'a1', name: 'Agence 1' }, { _id: 'a2', name: 'Agence 2' }] }),
    };
    return new MunicipalityDashboard(
      {} as any,
      agencyService as any,
      adminService as any,
      {} as any,
      notificationService as any,
      {} as any,
      {} as any,
      { detectChanges: () => {} } as any
    );
  }

  it('loads agencies and own directives the first time the tab is opened, newest first', () => {
    const adminService = {
      getCommunications$: jasmine.createSpy().and.returnValue(of({ data: [
        { broadcastId: 'b1', title: 'Ancienne', message: 'm', priority: 'low', sentAt: '2026-12-01T10:00:00Z', recipientAgencyIds: ['a1'], readCount: 1 },
        { broadcastId: 'b2', title: 'Récente', message: 'm', priority: null, sentAt: '2026-12-20T10:00:00Z', recipientAgencyIds: ['a1', 'a2'], readCount: 0 },
      ] })),
    };
    const component = build(adminService);

    component.selectTab('directives');
    component.selectTab('overview');
    component.selectTab('directives');

    expect(adminService.getCommunications$).toHaveBeenCalledTimes(1);
    expect(component.directiveRecipientAgencies.map((a) => a.id)).toEqual(['a1', 'a2']);
    expect(component.sentDirectives.map((d) => d.id)).toEqual(['b2', 'b1']);
    expect(component.sentDirectives[0].priority).toBe('medium');
    expect(component.sentDirectives[0].recipientCount).toBe(2);
  });

  it('cannot send without title, message and at least one agency', () => {
    const component = build({});
    component.newDirective = { title: 'T', message: 'M', priority: 'medium', recipients: [] };
    expect(component.canSendDirective).toBe(false);
    component.toggleDirectiveRecipient('a1', true);
    expect(component.canSendDirective).toBe(true);
    component.newDirective.message = '   ';
    expect(component.canSendDirective).toBe(false);
  });

  it('sends a "directive" to the selected agencies and resets the form', () => {
    const adminService = {
      sendCommunication$: jasmine.createSpy().and.returnValue(of({ success: true })),
      getCommunications$: () => of({ data: [] }),
    };
    const component = build(adminService);
    component.directiveRecipientAgencies = [{ id: 'a1', name: 'Agence 1' }, { id: 'a2', name: 'Agence 2' }];
    component.newDirective = { title: ' Tri ', message: ' Respecter les horaires ', priority: 'urgent', recipients: [] };
    component.toggleAllDirectiveRecipients(true);

    component.sendDirective();

    expect(adminService.sendCommunication$).toHaveBeenCalledWith({
      title: 'Tri', message: 'Respecter les horaires', recipients: ['a1', 'a2'], priority: 'urgent', type: 'directive',
    });
    expect(component.newDirective.recipients).toEqual([]);
    expect(component.isSendingDirective).toBe(false);
  });
});
