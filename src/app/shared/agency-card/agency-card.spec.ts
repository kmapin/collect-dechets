import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AgencyCardComponent, formatAgencyAddress, starIcons } from './agency-card';

describe('AgencyCardComponent', () => {
  it("formatAgencyAddress n'affiche que les niveaux renseignés, sans « - »", () => {
    expect(formatAgencyAddress({ address: { city: 'Koudougou', sector: 'Secteur 1', neighborhood: '' } } as any))
      .toBe('Secteur 1, Koudougou');
    expect(formatAgencyAddress({ address: { city: 'Ouagadougou', sector: '-', neighborhood: 'Wemtenga' } } as any))
      .toBe('Wemtenga, Ouagadougou');
    expect(formatAgencyAddress({ address: {} } as any)).toBe('');
    expect(formatAgencyAddress(null)).toBe('');
  });

  it('starIcons renvoie 5 étoiles pleines / demi / vides', () => {
    expect(starIcons(4.5)).toEqual(['star', 'star', 'star', 'star', 'star_half']);
    expect(starIcons(3)).toEqual(['star', 'star', 'star', 'star_border', 'star_border']);
    expect(starIcons(null)).toEqual(Array(5).fill('star_border'));
    expect(starIcons(9)).toEqual(Array(5).fill('star'));
  });

  it('affiche nom, note, adresse, badge et lien vers la fiche', async () => {
    await TestBed.configureTestingModule({
      imports: [AgencyCardComponent],
      providers: [provideRouter([])],
    }).compileComponents();
    const fixture = TestBed.createComponent(AgencyCardComponent);
    fixture.componentRef.setInput('agency', {
      _id: 'a1',
      name: 'Burkina Clean',
      rating: 4.5,
      ratingsCount: 3,
      agencyDescription: '',
      address: { city: 'Ouagadougou', sector: 'Secteur 18', neighborhood: 'Somgandé' },
    });
    fixture.componentRef.setInput('subscribed', true);
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;

    expect(el.querySelector('.agc__avatar')?.textContent?.trim()).toBe('BC');
    expect(el.querySelector('.agc__rating')?.textContent).toContain('(3 avis)');
    expect(el.textContent).toContain('Somgandé, Secteur 18, Ouagadougou');
    expect(el.querySelector('.agc__badge')).not.toBeNull();
    expect(el.querySelector('.agc__desc--empty')).not.toBeNull();
    expect(el.querySelector('a.agc__btn')?.getAttribute('href')).toBe('/agencies/a1');
  });
});
