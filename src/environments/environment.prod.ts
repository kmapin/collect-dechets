// T91 — environnement de PRODUCTION, utilisé par `ng build` (configuration
// "production" par défaut) grâce au fileReplacements d'angular.json, qui remplace
// environment.ts par ce fichier. Mêmes clés qu'environment.ts : le code est typé
// sur environment.ts.
export const environment = {
  production: true,
  apiUrl: 'https://api.zerodechets.sahelys.com/api',

  // Racine du serveur SANS le suffixe /api — WebSocket (core/services/webstockets.ts)
  // et ping de santé (pages/service-unavailable). Valeur explicite plutôt que dérivée
  // de apiUrl : un `.replace('/api', '')` retirait le mauvais "/api" avec le
  // sous-domaine api.zerodechets.sahelys.com.
  apiRoot: 'https://api.zerodechets.sahelys.com',
  walletUrl: 'https://waste-6k43.onrender.com/wallet',
};
