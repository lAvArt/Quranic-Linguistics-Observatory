/** Years (AH) in which the towns founded under Islam were laid out, by the start of the place's id. No map of an earlier year may name them. */
const FOUNDED: Record<string, number> = {
  BASRA: 14, KUFA: 17, QAYRAWAN: 50, WASIT: 84, RAMLA: 96, BAGHDAD: 145, FAS: 172, MURSIYA: 210, SAMARRA: 221, MAHDIYYA: 303, MARIYYA: 344, QAHIRA: 358, MARRAKUSH: 454,
};

export const standing = (place: string, year: number): boolean => year >= (FOUNDED[place.split("_")[0]] ?? 0);
