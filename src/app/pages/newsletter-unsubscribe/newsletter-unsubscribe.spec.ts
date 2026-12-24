import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { NewsletterUnsubscribe } from './newsletter-unsubscribe';
import { NewsletterService } from '../../services/newsletter.service';

describe('NewsletterUnsubscribe', () => {
  let service: jasmine.SpyObj<NewsletterService>;

  function setup(token: string | null) {
    service = jasmine.createSpyObj('NewsletterService', ['unsubscribe']);
    service.unsubscribe.and.returnValue(of({ success: true, message: 'ok' }));
    TestBed.configureTestingModule({
      imports: [NewsletterUnsubscribe],
      providers: [
        provideRouter([]),
        { provide: NewsletterService, useValue: service },
        { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: convertToParamMap(token ? { token } : {}) } } },
      ],
    });
    const fixture = TestBed.createComponent(NewsletterUnsubscribe);
    fixture.detectChanges();
    return fixture;
  }

  it('signale un lien sans jeton valide', () => {
    const fixture = setup('abc');
    expect(fixture.componentInstance.state()).toBe('invalid');
    expect(fixture.nativeElement.textContent).toContain('Lien incomplet');
  });

  it('désinscrit seulement après le clic de confirmation', () => {
    const token = 'a'.repeat(48);
    const fixture = setup(token);
    expect(service.unsubscribe).not.toHaveBeenCalled();
    fixture.nativeElement.querySelector('button.nu-btn').click();
    fixture.detectChanges();
    expect(service.unsubscribe).toHaveBeenCalledWith(token);
    expect(fixture.nativeElement.textContent).toContain("C'est fait");
  });
});
