import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, Router, RouterStateSnapshot, UrlTree, provideRouter } from '@angular/router';
import { BehaviorSubject, Observable, firstValueFrom, isObservable } from 'rxjs';
import { AuthService } from '../../services/auth.service';
import { UserRole } from '../../models/user.model';
import { adminGuard, adminOrManagerGuard, clientGuard, collectorGuard, municipalityGuard, planningModuleGuard } from './auth.guard';

// T82 — les gardes de rôle laissaient passer tout utilisateur connecté.
describe('Gardes de rôle (T82)', () => {
  const isAuth$ = new BehaviorSubject<boolean>(false);
  let role: string | null = null;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: { isAuthenticated$: isAuth$, getCurrentUser: () => (role ? { role } : null) } },
      ],
    });
  });

  function connecter(r: UserRole | null): void {
    role = r;
    isAuth$.next(!!r);
  }

  async function executer(guard: any): Promise<boolean | string> {
    const result = TestBed.runInInjectionContext(() => guard({} as ActivatedRouteSnapshot, {} as RouterStateSnapshot));
    const value = isObservable(result) ? await firstValueFrom(result as Observable<boolean | UrlTree>) : await result;
    return value instanceof UrlTree ? TestBed.inject(Router).serializeUrl(value) : value;
  }

  it('non connecté : renvoie vers /login', async () => {
    connecter(null);
    expect(await executer(adminGuard)).toBe('/login');
  });

  it('un client ne passe pas les gardes admin, manager, mairie, collecteur, planning', async () => {
    connecter(UserRole.CLIENT);
    for (const guard of [adminGuard, adminOrManagerGuard, municipalityGuard, collectorGuard, planningModuleGuard]) {
      expect(await executer(guard)).toBe('/dashboard/client');
    }
    expect(await executer(clientGuard)).toBeTrue();
  });

  it('un manager passe adminOrManager et planning, pas admin ni mairie', async () => {
    connecter(UserRole.MANAGER);
    expect(await executer(adminOrManagerGuard)).toBeTrue();
    expect(await executer(planningModuleGuard)).toBeTrue();
    expect(await executer(adminGuard)).toBe('/dashboard/agency');
    expect(await executer(municipalityGuard)).toBe('/dashboard/agency');
  });

  it('un collecteur accède à son tableau de bord et au module planning, pas au tableau de bord agence', async () => {
    connecter(UserRole.COLLECTOR);
    expect(await executer(collectorGuard)).toBeTrue();
    expect(await executer(planningModuleGuard)).toBeTrue();
    expect(await executer(adminOrManagerGuard)).toBe('/dashboard/collector');
  });

  it('super_admin passe admin, adminOrManager et mairie', async () => {
    connecter(UserRole.SUPER_ADMIN);
    for (const guard of [adminGuard, adminOrManagerGuard, municipalityGuard]) {
      expect(await executer(guard)).toBeTrue();
    }
  });

  it('la mairie passe sa garde, pas celle de l\'admin', async () => {
    connecter(UserRole.MUNICIPALITY);
    expect(await executer(municipalityGuard)).toBeTrue();
    expect(await executer(adminGuard)).toBe('/dashboard/municipality');
  });
});
