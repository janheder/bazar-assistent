/**
 * Společné limity a pomocné funkce pro jednotlivé weby.
 * Drží se na jednom místě, aby se limity titulku nerozjely mezi promptem,
 * normalizací odpovědi a side panelem.
 */

export const TITLE_LIMITS = {
  bazos: 50,
  vinted: 80,
  aukro: 70,
};

/** Vrátí limit titulku pro web; neznámý web spadne na Bazos. */
export function titleLimit(site) {
  return TITLE_LIMITS[site] || TITLE_LIMITS.bazos;
}
