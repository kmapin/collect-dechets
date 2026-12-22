import { environment } from '../../environments/environment';

/**
 * T47 — adresse affichable d'une photo de signalement. Les fichiers envoyés au
 * serveur sont enregistrés sous « /uploads/… » : relatifs au serveur d'API, pas au
 * front. Les adresses https (photos déjà hébergées) sont gardées telles quelles ;
 * toute autre valeur est ignorée (jamais de lien arbitraire dans un [src]).
 */
export function resolvePhotoUrl(photo: string | null | undefined, apiRoot: string = environment.apiRoot): string | null {
  const p = String(photo ?? '').trim();
  if (/^\/uploads\/[A-Za-z0-9._-]+$/.test(p)) return `${apiRoot.replace(/\/+$/, '')}${p}`;
  if (/^https:\/\//i.test(p)) return p;
  return null;
}

/** Photos affichables d'une liste, dans l'ordre. */
export function resolvePhotoUrls(photos: (string | null | undefined)[] | null | undefined): string[] {
  return (photos ?? []).map(p => resolvePhotoUrl(p)).filter((u): u is string => !!u);
}
