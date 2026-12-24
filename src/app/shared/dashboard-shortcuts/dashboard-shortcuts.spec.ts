import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { DashboardShortcut, DashboardShortcutsComponent } from './dashboard-shortcuts';

const items: DashboardShortcut[] = [
  { id: 'go', label: 'Lien', icon: 'link', route: '/profile' },
  { id: 'act', label: 'Action', hint: 'Fait quelque chose', icon: 'bolt', badge: 3 },
  { id: 'menu', label: 'Menu', icon: 'business', menu: [{ label: 'Agence A', route: ['/agencies', 'a'] }] },
  { id: 'off', label: 'Indisponible', icon: 'block', disabled: true },
];

describe('DashboardShortcutsComponent', () => {
  function setup() {
    TestBed.configureTestingModule({ imports: [DashboardShortcutsComponent], providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(DashboardShortcutsComponent);
    fixture.componentRef.setInput('items', items);
    fixture.detectChanges();
    return fixture;
  }

  it('rend un lien pour une route et un bouton sinon, avec pastille', () => {
    const el: HTMLElement = setup().nativeElement;
    expect(el.querySelector('a.dsc-card')?.getAttribute('href')).toBe('/profile');
    expect(el.querySelectorAll('button.dsc-card').length).toBe(3);
    expect(el.querySelector('.dsc-card__badge')?.textContent?.trim()).toBe('3');
  });

  it('émet l’action, ouvre le menu et ignore une carte désactivée', () => {
    const fixture = setup();
    const emitted: string[] = [];
    fixture.componentInstance.action.subscribe((id) => emitted.push(id));
    const buttons: HTMLButtonElement[] = Array.from(fixture.nativeElement.querySelectorAll('button.dsc-card'));

    buttons[0].click();
    expect(emitted).toEqual(['act']);

    buttons[1].click();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.dsc-menu')?.textContent).toContain('Agence A');
    expect(emitted).toEqual(['act']);

    expect(buttons[2].disabled).toBeTrue();
  });
});
