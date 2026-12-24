import { TestBed } from '@angular/core/testing';
import { ViewToggleComponent, readViewMode, saveViewMode } from './view-toggle';

describe('ViewToggleComponent', () => {
  afterEach(() => localStorage.removeItem('test.view'));

  it('bascule entre cartes et tableau', () => {
    TestBed.configureTestingModule({ imports: [ViewToggleComponent] });
    const fixture = TestBed.createComponent(ViewToggleComponent);
    fixture.detectChanges();
    const [cards, table]: HTMLButtonElement[] = Array.from(fixture.nativeElement.querySelectorAll('button'));
    expect(table.classList).toContain('active');

    cards.click();
    fixture.detectChanges();
    expect(fixture.componentInstance.view()).toBe('card');
    expect(cards.getAttribute('aria-pressed')).toBe('true');
  });

  it('mémorise le choix et ignore une valeur inconnue', () => {
    expect(readViewMode('test.view', 'table')).toBe('table');
    saveViewMode('test.view', 'card');
    expect(readViewMode('test.view', 'table')).toBe('card');
    localStorage.setItem('test.view', 'cards');
    expect(readViewMode('test.view', 'table')).toBe('table');
  });
});
