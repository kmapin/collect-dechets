const COULEURS_AVATAR = ['#2563eb', '#059669', '#d97706', '#7c3aed', '#db2777', '#0891b2', '#4f46e5', '#65a30d'];

/** Deux initiales au plus (« Awa Traoré » → « AT ») ; « ? » pour un nom vide. */
export function initiales(nom: string | null | undefined): string {
  return (nom ?? '').trim().split(/\s+/).slice(0, 2).map((m) => m.charAt(0).toUpperCase()).join('') || '?';
}

/** Couleur d'avatar stable : le même nom donne toujours la même couleur. */
export function couleurAvatar(nom: string | null | undefined): string {
  let h = 0;
  for (const c of nom ?? '') h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return COULEURS_AVATAR[h % COULEURS_AVATAR.length];
}
