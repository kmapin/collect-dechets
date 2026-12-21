// T91 — environnement de DÉVELOPPEMENT (`ng serve`, configuration "development").
// La production utilise environment.prod.ts (fileReplacements dans angular.json) :
// plus besoin de modifier ce fichier avant un déploiement.
export const environment = {
  production: false,
  apiUrl: 'http://localhost:3000/api',
  // Autres serveurs possibles pour tester en local :
  // apiUrl: 'http://213.32.120.11:3000/api',
  // apiUrl: 'https://api.zerodechets.sahelys.com/api',
  // apiUrl: 'http://62.210.173.100:4010/api',

  // Racine du serveur SANS le suffixe /api — WebSocket (core/services/webstockets.ts)
  // et ping de santé (pages/service-unavailable). À garder cohérente avec apiUrl.
  apiRoot: 'http://localhost:3000',
  walletUrl: 'https://waste-6k43.onrender.com/wallet',
};
