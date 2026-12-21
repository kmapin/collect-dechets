import { inject } from "@angular/core";
import { CanActivateFn, Router, UrlTree } from "@angular/router";
import { AuthService } from "../../services/auth.service";
import { UserRole } from "../../models/user.model";
import { dashboardRouteForRole, PLANNING_DETAIL_ROLES } from "../../shared/notification-route.util";
import { map, take } from "rxjs";


export const authGuard: CanActivateFn = () => {
  const authService = inject(AuthService);
  const router = inject(Router);

  return authService.isAuthenticated$.pipe(
    map((isAuth) => {
      if (isAuth) return true;

      console.warn("Accès refusé: Authentification requise");
      router.navigate(["/login"]);
      return false;
    }),
  );
};

/**
 * T82 — garde par rôle. Les anciennes gardes commençaient par `if (isAuth) return true;`
 * et laissaient donc passer tout utilisateur connecté, quel que soit son rôle.
 * Non connecté → /login ; connecté avec un autre rôle → son propre tableau de bord.
 * (Le serveur reste la vraie protection : ces gardes évitent d'afficher un écran
 * qui n'appartient pas au rôle.)
 */
export const roleGuard = (...roles: UserRole[]): CanActivateFn => () => {
  const authService = inject(AuthService);
  const router = inject(Router);

  return authService.isAuthenticated$.pipe(
    take(1),
    map((isAuth): boolean | UrlTree => {
      if (!isAuth) return router.createUrlTree(["/login"]);
      const role = authService.getCurrentUser()?.role as UserRole | undefined;
      if (role && roles.includes(role)) return true;
      console.warn(`Accès refusé : rôle ${roles.join(" ou ")} requis`);
      return router.createUrlTree([dashboardRouteForRole(role)]);
    }),
  );
};

export const clientGuard: CanActivateFn = roleGuard(UserRole.CLIENT);
export const managerGuard: CanActivateFn = roleGuard(UserRole.MANAGER);
export const collectorGuard: CanActivateFn = roleGuard(UserRole.COLLECTOR);
export const adminGuard: CanActivateFn = roleGuard(UserRole.SUPER_ADMIN);
export const municipalityGuard: CanActivateFn = roleGuard(UserRole.MUNICIPALITY, UserRole.SUPER_ADMIN);
export const adminOrManagerGuard: CanActivateFn = roleGuard(UserRole.MANAGER, UserRole.SUPER_ADMIN);
/** Module planning : la gestion pour le manager et super_admin, le détail d'une tournée pour le collecteur. */
export const planningModuleGuard: CanActivateFn = roleGuard(UserRole.MANAGER, UserRole.COLLECTOR, UserRole.SUPER_ADMIN);

export const guestGuard: CanActivateFn = () => {
  const authService = inject(AuthService);
  const router = inject(Router);

  return authService.isAuthenticated$.pipe(
    map((isAuth) => {
      if (!isAuth) return true;

      const role = authService.getCurrentUser()?.role;
      let dashboardRoute = '/';
      switch (role) {
        case UserRole.CLIENT: dashboardRoute = '/dashboard/client'; break;
        case UserRole.MANAGER: dashboardRoute = '/dashboard/agency'; break;
        case UserRole.COLLECTOR: dashboardRoute = '/dashboard/collector'; break;
        case UserRole.MUNICIPALITY: dashboardRoute = '/dashboard/municipality'; break;
        case UserRole.SUPER_ADMIN: dashboardRoute = '/dashboard/admin'; break;
      }

      router.navigate([dashboardRoute], { replaceUrl: true });
      return false;
    }),
  );
};

export const agencyStaffOnlyGuard: CanActivateFn = () => {
  const authService = inject(AuthService);
  const router = inject(Router);
  const user = authService.getCurrentUser();

  if (!user) {
    router.navigate(["/login"]);
    return false;
  }
  if (user.role && PLANNING_DETAIL_ROLES.has(user.role)) {
    return true;
  }

  console.warn("Accès refusé: page réservée au personnel de l'agence (manager/collecteur)");
  router.navigate([dashboardRouteForRole(user.role)]);
  return false;
};
