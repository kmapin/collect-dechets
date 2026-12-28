import {HttpErrorResponse, HttpEvent, HttpHandlerFn, HttpInterceptorFn, HttpRequest } from '@angular/common/http';
import { catchError, Observable, throwError } from 'rxjs';
import { NotificationService } from './services/notification.service';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from './services/auth.service';
import { rememberTerritorialImportReturnUrl } from './core/territorial-import-return';

/** Réponses 401 de middlewares/auth.js qui signifient que la session n'est plus
 * valable (jeton expiré ou altéré, compte supprimé ou désactivé). Les autres 401
 * (ex. mot de passe actuel erroné) ne déconnectent pas. */
const SESSION_ENDED_MESSAGES = ['Token expiré', 'Token invalide', 'Utilisateur non trouvé', 'Compte désactivé'];

/** Plusieurs requêtes partent en parallèle sur un dashboard : une seule doit
 * déclencher la déconnexion, la notification et la redirection. */
let sessionExpiryInProgress = false;

/** Pour les tests uniquement. */
export function resetSessionExpiryState(): void {
  sessionExpiryInProgress = false;
}

function isSessionEnded(error: HttpErrorResponse, req: HttpRequest<unknown>): boolean {
  if (error.status !== 401 || !req.headers.has('Authorization')) return false;
  // La connexion elle-même renvoie 401 sur de mauvais identifiants.
  if (/\/login$/.test(req.url.split('?')[0])) return false;
  const message = error.error?.message ?? error.error?.error;
  return SESSION_ENDED_MESSAGES.includes(message);
}

export const authInterceptorInterceptor: HttpInterceptorFn = (req: HttpRequest<unknown>, next: HttpHandlerFn): Observable<HttpEvent<unknown>>  => {
  const notificationService = inject(NotificationService);
  const router = inject(Router);
  const authService = inject(AuthService);
  const currentUser = localStorage.getItem('currentUser');
  if (currentUser) {
    const parsedUser = JSON.parse(currentUser);
    if (parsedUser?.token) {
      req = req.clone({
        headers: req.headers.set('Authorization', `Bearer ${parsedUser.token}`),
      });
    }
  }
  return next(req).pipe(
    catchError((error: HttpErrorResponse) => {
      console.error("[JWTI-ERROR] ", error)

      // Panne serveur (502/503/504) ou requête réseau qui n'aboutit pas du tout
      // (status 0 : "Failed to fetch", DNS, CORS bloqué...) — redirige vers une page
      // dédiée plutôt que de laisser chaque écran échouer silencieusement à sa façon.
      const estPanneServeur = error.status === 0 || [502, 503, 504].includes(error.status);
      if (estPanneServeur && !router.url.startsWith('/indisponible')) {
        rememberTerritorialImportReturnUrl(router.url);
        router.navigateByUrl('/indisponible');
      }

      // Session expirée : on déconnecte localement et on renvoie vers la connexion,
      // en gardant la page courante pour y revenir après reconnexion.
      if (isSessionEnded(error, req) && !sessionExpiryInProgress) {
        sessionExpiryInProgress = true;
        const message = error.error?.message ?? error.error?.error;
        const returnUrl = router.url && !router.url.startsWith('/login') ? router.url : undefined;
        authService.clearSession();
        notificationService.showWarning(
          message === 'Compte désactivé' ? 'Compte désactivé' : 'Session expirée',
          message === 'Compte désactivé'
            ? 'Votre compte a été désactivé. Contactez votre administrateur.'
            : 'Votre session a expiré. Veuillez vous reconnecter.',
        );
        router
          .navigate(['/login'], { queryParams: returnUrl ? { returnUrl } : {}, replaceUrl: true })
          .finally(() => { sessionExpiryInProgress = false; });
      }

      return throwError(() => error);
    })
  );
};
