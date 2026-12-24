import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Privacy } from '../../pages/privacy/privacy';
import { Terms } from '../../pages/terms/terms';

describe('Pages légales (gabarit commun)', () => {
  beforeEach(() => TestBed.configureTestingModule({ providers: [provideRouter([])] }));

  it('affiche titre, date fixe, sommaire et sections numérotées', () => {
    const fixture = TestBed.createComponent(Privacy);
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;
    expect(el.querySelector('h1')?.textContent).toContain('Politique de confidentialité');
    expect(el.textContent).toContain(fixture.componentInstance.updatedAt.slice(0, 4));
    const tocLinks = el.querySelectorAll('.legal__toc a');
    const sections = el.querySelectorAll('.legal__section');
    expect(tocLinks.length).toBe(fixture.componentInstance.sections.length);
    expect(sections.length).toBe(tocLinks.length);
    expect(tocLinks[0].getAttribute('href')).toBe('#' + sections[0].id);
  });

  it('nomme la plateforme ZéroDéchet+ (plus « WasteManager »)', () => {
    const fixture = TestBed.createComponent(Terms);
    fixture.detectChanges();
    const text: string = fixture.nativeElement.textContent;
    expect(text).toContain('ZéroDéchet+');
    expect(text).not.toContain('WasteManager');
  });
});
