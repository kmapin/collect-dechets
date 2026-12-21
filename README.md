# ZéroDéchet+ — interface web

Application Angular de la plateforme de gestion de la collecte des déchets :
espaces ménage, agence (manager), mairie et administration (super_admin), pages
publiques (agences, types de déchets et consignes de tri, contact).

Les collecteurs utilisent l'application mobile ; aucun écran collecteur n'est
développé ici. L'API (Node.js / Express) est dans le dépôt `collecte-dechets-back`.

## Prérequis

- Node.js 22 ou plus récent, npm 10
- Chrome (ou Chromium) pour les tests

## Démarrage

```bash
npm ci
npm start          # http://localhost:4200
```

L'adresse de l'API est définie dans `src/environments/environment.ts`
(développement) et `src/environments/environment.prod.ts` (production).

## Commandes

| Commande | Rôle |
| --- | --- |
| `npm start` | serveur de développement |
| `npm run build` | compilation de production (vérifie aussi les templates) |
| `npx ng test --watch=false --browsers=ChromeHeadless` | tests unitaires |
| `npx ng test --watch=false --browsers=ChromeHeadless --include=<fichier.spec.ts>` | tests d'un seul fichier |
| `npx tsc -p tsconfig.app.json --noEmit` | contrôle de types rapide (hors templates) |

## Intégration continue

`.github/workflows/ci.yml` s'exécute à chaque envoi et à chaque pull request :
`npm ci`, `npm run build`, puis les tests avec le navigateur `ChromeHeadlessCI`
défini dans `karma.conf.js` (Chrome sans bac à sable, requis sur les runners Ubuntu).

## Organisation du code

| Dossier | Contenu |
| --- | --- |
| `src/app/pages/` | pages, regroupées par fonction (tableaux de bord, planning, équipes, contrats…) |
| `src/app/components/`, `src/app/shared/` | composants réutilisables |
| `src/app/services/` | accès à l'API et services applicatifs |
| `src/app/core/` | gardes de routes, intercepteurs, temps réel (WebSocket) |
| `src/app/models/` | types partagés |
| `src/app/app.routes.ts` | routes principales (les modules peuvent exposer des `*.routes.ts`) |

Conventions : composants standalone (`imports`, `templateUrl`, `styleUrl`), signals
pour l'état local, PrimeNG et Angular Material pour l'interface, locale `fr-FR`.
Voir aussi `.github/copilot-instructions.md`.

## Accès par rôle

Les routes sont protégées par les gardes de `src/app/core/guards/auth.guard.ts`
(`adminGuard` = super_admin, `municipalityGuard`, `adminOrManagerGuard`, etc.) ;
le serveur applique de son côté les mêmes restrictions.

## Comptes de test

Aucun identifiant n'est versionné. Utilisez les comptes créés par les données de
démonstration du serveur (`npm run seed:all` dans `collecte-dechets-back`, voir
`docs/seed.md`).

Le suivi des tâches du projet (fichier « Suivi des tâches v3 ») est tenu hors dépôt.
