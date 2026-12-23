import { TestBed } from '@angular/core/testing';
import { FinPaginationComponent } from './fin-pagination.component';

describe('FinPaginationComponent', () => {
  function creer(page: number, total: number, pageSize = 10) {
    const fixture = TestBed.createComponent(FinPaginationComponent);
    Object.assign(fixture.componentInstance, { page, total, pageSize, singulier: 'paiement', pluriel: 'paiements' });
    fixture.detectChanges();
    return fixture;
  }

  it('affiche la plage et le total, au pluriel', () => {
    const f = creer(2, 42);
    expect(f.nativeElement.textContent).toContain('11–20 sur 42 paiements');
  });

  it("n'affiche rien sans élément", () => {
    expect(creer(1, 0).nativeElement.querySelector('.fin-pager')).toBeNull();
  });

  it('fenêtre de pages avec premières/dernières pages et ellipses', () => {
    const f = creer(10, 200);
    const libelles = Array.from(f.nativeElement.querySelectorAll('.fin-pager__nav button, .fin-pager__gap')).map((b: any) => b.textContent.trim());
    expect(libelles).toEqual(['chevron_left', '1', '…', '8', '9', '10', '11', '12', '…', '20', 'chevron_right']);
  });

  it('émet la page demandée, jamais la page courante ni hors limites', () => {
    const f = creer(1, 30);
    const pages: number[] = [];
    f.componentInstance.pageChange.subscribe((p: number) => pages.push(p));
    f.componentInstance.aller(1);
    f.componentInstance.aller(0);
    f.componentInstance.aller(4);
    f.componentInstance.aller(2);
    expect(pages).toEqual([2]);
  });
});
