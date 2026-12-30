/**
 * Longueur maximale de la description d'une agence (affichée sur sa fiche, ses cartes
 * et dans les partages). Même valeur côté API : collecte-dechets-back/utils/agencyDescription.js.
 */
export const AGENCY_DESCRIPTION_MAX = 500;

/**
 * Message de partage d'une agence : le lien d'abord (visible d'un coup d'œil, cliquable
 * dans WhatsApp/SMS), puis une seule ligne courte. Pas de description : message léger
 * (≈ 1 SMS), la fiche ouverte via le lien présente l'agence en détail.
 */
export function buildAgencyShareMessage(name: string | null | undefined, url: string): { url: string; text: string } {
  const label = (name ?? '').trim();
  const line = label ? `${label} – agence de collecte sur ZéroDéchet+` : 'Agence de collecte sur ZéroDéchet+';
  return { url, text: `${url}\n${line}` };
}

/** Message d'erreur si la description dépasse la limite, sinon null. */
export function agencyDescriptionError(value: string | null | undefined): string | null {
  const len = (value ?? '').trim().length;
  return len > AGENCY_DESCRIPTION_MAX
    ? `La description ne doit pas dépasser ${AGENCY_DESCRIPTION_MAX} caractères (actuellement ${len}).`
    : null;
}
