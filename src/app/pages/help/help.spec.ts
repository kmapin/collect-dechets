import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { Help } from './help';
import { Faq } from '../faq/faq';

describe('Help', () => {
  function setup() {
    TestBed.configureTestingModule({ imports: [Help], providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(Help);
    fixture.detectChanges();
    return fixture;
  }

  it('la recherche ouvre la FAQ filtrée', () => {
    const c = setup().componentInstance;
    const router = TestBed.inject(Router);
    const nav = spyOn(router, 'navigate').and.resolveTo(true);
    c.query = '  mot de passe ';
    c.search();
    expect(nav).toHaveBeenCalledWith(['/faq'], { queryParams: { q: 'mot de passe' } });
    c.search('');
    expect(nav).toHaveBeenCalledWith(['/faq'], {});
  });

  it('chaque lien « open » de la FAQ désigne une question existante', () => {
    const c = setup().componentInstance;
    const faqIds = new Set(TestBed.createComponent(Faq).componentInstance.faqItems.map((f) => f.id));
    const opens = c.topics.flatMap((t) => t.links).map((l) => l.query?.['open']).filter(Boolean) as string[];
    expect(opens.length).toBeGreaterThan(0);
    opens.forEach((id) => expect(faqIds.has(id)).withContext(id).toBe(true));
  });

  it('tous les sujets sont des liens', () => {
    const el: HTMLElement = setup().nativeElement;
    const links = el.querySelectorAll('.topic__links a[href]');
    expect(links.length).toBe(16);
  });
});
