import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { DOCUMENT } from '@angular/common';
import { Faq } from './faq';

describe('Faq', () => {
  function setup() {
    TestBed.configureTestingModule({ imports: [Faq], providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(Faq);
    fixture.detectChanges();
    return fixture;
  }

  it('recherche sans accents ni majuscules, tous les mots requis', () => {
    const c = setup().componentInstance;
    c.searchQuery = 'RESILIER';
    expect(c.getFilteredFAQ().map((f) => f.id)).toEqual(['resilier']);
    c.searchQuery = 'orange money';
    expect(c.getFilteredFAQ().map((f) => f.id)).toEqual(['paiement']);
    expect(c.getCategoryCount('payment')).toBe(1);
    expect(c.getCategoryCount('sorting')).toBe(0);
    c.clearFilters();
    expect(c.getFilteredFAQ().length).toBe(c.faqItems.length);
  });

  it('accordéon : une seule question ouverte à la fois, attributs ARIA', () => {
    const fixture = setup();
    const c = fixture.componentInstance;
    const [a, b] = c.faqItems;
    c.toggleFAQ(a);
    expect(c.isExpanded(a)).toBe(true);
    c.toggleFAQ(b);
    expect(c.isExpanded(a)).toBe(false);
    expect(c.isExpanded(b)).toBe(true);
    fixture.detectChanges();
    const btnA: HTMLButtonElement = fixture.nativeElement.querySelector('#q-' + a.id);
    const btnB: HTMLButtonElement = fixture.nativeElement.querySelector('#q-' + b.id);
    expect(btnA.getAttribute('aria-expanded')).toBe('false');
    expect(btnB.getAttribute('aria-expanded')).toBe('true');
    c.toggleFAQ(b);
    expect(c.isExpanded(b)).toBe(false);
  });

  it('lit les liens profonds du centre d’aide (?q, ?category, ?open)', async () => {
    TestBed.configureTestingModule({ imports: [Faq], providers: [provideRouter([{ path: 'faq', component: Faq }])] });
    const { RouterTestingHarness } = await import('@angular/router/testing');
    const harness = await RouterTestingHarness.create();
    const c = await harness.navigateByUrl('/faq?q=mobile%20money&category=payment&open=paiement', Faq);
    expect(c.searchQuery).toBe('mobile money');
    expect(c.selectedCategory).toBe('payment');
    expect(c.isExpanded(c.faqItems.find((f) => f.id === 'paiement')!)).toBe(true);
  });

  it('ajoute puis retire les données structurées FAQPage', () => {
    const fixture = setup();
    const doc = TestBed.inject(DOCUMENT);
    const script = doc.getElementById('faq-jsonld');
    expect(script).toBeTruthy();
    expect(JSON.parse(script!.textContent || '{}')['@type']).toBe('FAQPage');
    fixture.destroy();
    expect(doc.getElementById('faq-jsonld')).toBeNull();
  });
});
