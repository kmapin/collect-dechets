import { HttpErrorResponse, HttpRequest } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { throwError } from 'rxjs';
import { authInterceptorInterceptor, resetSessionExpiryState } from './auth-interceptor-interceptor';
import { TERRITORIAL_IMPORT_RETURN_URL_KEY } from './core/territorial-import-return';
import { AuthService } from './services/auth.service';
import { NotificationService } from './services/notification.service';

describe('authInterceptorInterceptor', () => {
  let router: { url: string; navigateByUrl: jasmine.Spy };

  beforeEach(() => {
    localStorage.removeItem('currentUser');
    sessionStorage.removeItem(TERRITORIAL_IMPORT_RETURN_URL_KEY);
    router = { url: '/territorial/import/draft-123/preview', navigateByUrl: jasmine.createSpy() };

    TestBed.configureTestingModule({
      providers: [
        { provide: Router, useValue: router },
        { provide: AuthService, useValue: {} },
        { provide: NotificationService, useValue: {} },
      ],
    });
    spyOn(console, 'error');
  });

  afterEach(() => {
    sessionStorage.removeItem(TERRITORIAL_IMPORT_RETURN_URL_KEY);
  });

  it('conserve l’aperçu territorial et propage l’erreur réseau', () => {
    const request = new HttpRequest('GET', '/api/territory/units');
    const error = new HttpErrorResponse({ status: 0, url: request.url });
    let receivedError: unknown;

    TestBed.runInInjectionContext(() =>
      authInterceptorInterceptor(request, () => throwError(() => error)).subscribe({
        error: (caught) => { receivedError = caught; },
      }),
    );

    expect(sessionStorage.getItem(TERRITORIAL_IMPORT_RETURN_URL_KEY))
      .toBe('/territorial/import/draft-123/preview');
    expect(router.navigateByUrl).toHaveBeenCalledOnceWith('/indisponible');
    expect(receivedError).toBe(error);
  });

  it('ne conserve pas une route sans rapport avec l’aperçu territorial', () => {
    router.url = '/territorial/units';
    const request = new HttpRequest('GET', '/api/territory/units');
    const error = new HttpErrorResponse({ status: 503, url: request.url });

    TestBed.runInInjectionContext(() =>
      authInterceptorInterceptor(request, () => throwError(() => error)).subscribe({ error: () => undefined }),
    );

    expect(sessionStorage.getItem(TERRITORIAL_IMPORT_RETURN_URL_KEY)).toBeNull();
    expect(router.navigateByUrl).toHaveBeenCalledOnceWith('/indisponible');
  });
});

describe('authInterceptorInterceptor — session expirée', () => {
  let router: { url: string; navigateByUrl: jasmine.Spy; navigate: jasmine.Spy };
  let auth: { clearSession: jasmine.Spy };
  let notifications: { showWarning: jasmine.Spy };

  const run = (request: HttpRequest<unknown>, error: HttpErrorResponse) =>
    TestBed.runInInjectionContext(() =>
      authInterceptorInterceptor(request, () => throwError(() => error)).subscribe({ error: () => undefined }),
    );

  const unauthorized = (message: string, url = '/api/agencies') =>
    new HttpErrorResponse({ status: 401, url, error: { message } });

  beforeEach(() => {
    resetSessionExpiryState();
    localStorage.setItem('currentUser', JSON.stringify({ token: 'expired-jwt', user: { _id: 'u1' } }));
    router = {
      url: '/dashboard/admin?tab=agencies',
      navigateByUrl: jasmine.createSpy(),
      navigate: jasmine.createSpy().and.returnValue(new Promise<boolean>(() => undefined)),
    };
    auth = { clearSession: jasmine.createSpy() };
    notifications = { showWarning: jasmine.createSpy() };

    TestBed.configureTestingModule({
      providers: [
        { provide: Router, useValue: router },
        { provide: AuthService, useValue: auth },
        { provide: NotificationService, useValue: notifications },
      ],
    });
    spyOn(console, 'error');
  });

  afterEach(() => {
    localStorage.removeItem('currentUser');
    resetSessionExpiryState();
  });

  it('déconnecte et renvoie vers /login avec la page quittée', () => {
    run(new HttpRequest('GET', '/api/agencies'), unauthorized('Token invalide'));

    expect(auth.clearSession).toHaveBeenCalledTimes(1);
    expect(notifications.showWarning).toHaveBeenCalledTimes(1);
    expect(router.navigate).toHaveBeenCalledOnceWith(['/login'], {
      queryParams: { returnUrl: '/dashboard/admin?tab=agencies' },
      replaceUrl: true,
    });
  });

  it('ne redirige qu’une fois quand plusieurs requêtes échouent ensemble', () => {
    run(new HttpRequest('GET', '/api/agencies'), unauthorized('Token expiré'));
    run(new HttpRequest('GET', '/api/stats'), unauthorized('Token expiré'));

    expect(auth.clearSession).toHaveBeenCalledTimes(1);
    expect(router.navigate).toHaveBeenCalledTimes(1);
  });

  it('ne déconnecte pas sur un échec de connexion ni sur un autre 401', () => {
    run(new HttpRequest('POST', '/api/login', {}), unauthorized('Token invalide', '/api/login'));
    run(new HttpRequest('POST', '/api/password', {}), unauthorized('Mot de passe actuel incorrect'));

    expect(auth.clearSession).not.toHaveBeenCalled();
    expect(router.navigate).not.toHaveBeenCalled();
  });

  it('ne fait rien pour un visiteur sans jeton', () => {
    localStorage.removeItem('currentUser');
    run(new HttpRequest('GET', '/api/agencies'), unauthorized('Token manquant'));

    expect(auth.clearSession).not.toHaveBeenCalled();
  });
});
