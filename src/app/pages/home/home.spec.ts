import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { Home, computeFigures } from './home';
import { AgencyService } from '../../services/agency.service';
import { NotificationService } from '../../services/notification.service';
import { TerritoryHttpService } from '../../services/territory-http.service';
import { AuthService } from '../../services/auth.service';

const AGENCIES = [
  { _id: 'a1', name: 'Burkina Clean', rating: 4, ratingsCount: 2, address: { city: 'Ouagadougou' } },
  { _id: 'a2', name: 'OUAGA PROPRE', rating: 5, ratingsCount: 4, address: { city: 'ouagadougou ' } },
  { _id: 'a3', name: 'Agence Koudougou', rating: null, address: { city: 'Koudougou' } },
];

describe('Home', () => {
  it('computeFigures : chiffres réels (agences, villes distinctes, note moyenne)', () => {
    expect(computeFigures(AGENCIES as any)).toEqual({ agencies: 3, cities: 2, averageRating: 4.5 });
    expect(computeFigures([])).toEqual({ agencies: 0, cities: 0, averageRating: null });
  });

  describe('composant', () => {
    let searchAgencie: jasmine.Spy;

    beforeEach(async () => {
      searchAgencie = jasmine.createSpy('searchAgencie').and.returnValue(of({ data: AGENCIES }));
      await TestBed.configureTestingModule({
        imports: [Home],
        providers: [
          provideRouter([]),
          { provide: AgencyService, useValue: { searchAgencie, getSuggestions: () => of([]) } },
          { provide: NotificationService, useValue: { showInfo: () => {} } },
          { provide: TerritoryHttpService, useValue: { getAllCities: () => of([]) } },
          { provide: AuthService, useValue: { getCurrentUser: () => null } },
        ],
      }).compileComponents();
    });

    it('affiche les agences les mieux notées et les vrais chiffres', () => {
      const fixture = TestBed.createComponent(Home);
      fixture.detectChanges();
      const el: HTMLElement = fixture.nativeElement;

      const names = Array.from(el.querySelectorAll('app-agency-card h3')).map((h) => h.textContent?.trim());
      expect(names).toEqual(['OUAGA PROPRE', 'Burkina Clean', 'Agence Koudougou']);
      expect(el.querySelector('.hero__figures')?.textContent).toContain('3');
      expect(el.textContent).not.toContain('150+');
    });

    it("une recherche n'écrase pas les chiffres de la plateforme", () => {
      const fixture = TestBed.createComponent(Home);
      fixture.detectChanges();
      const c = fixture.componentInstance;
      searchAgencie.and.returnValue(of({ data: [AGENCIES[0]] }));
      c.searchQuery = 'Burkina';
      c.submitSearch();
      expect(c.agencies.length).toBe(1);
      expect(c.figures?.agencies).toBe(3);
      expect(searchAgencie.calls.mostRecent().args[0].term).toBe('Burkina');
    });
  });
});
