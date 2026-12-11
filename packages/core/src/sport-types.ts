// Sportarten (spec 0111, REQ-003, Entscheidung 6): a fixed list in the code, the same for every
// household. A Trainingseinheit stores the key. The database checks the same keys
// (private.is_sport_key, a test keeps both equal): a key is never renamed or reused, a new sport
// is a migration extending the check plus an app version.

/** The 18 sports of the Startkatalog (docs/product/sport/startkatalog.md), in its order. */
export const SPORT_TYPES = [
  { key: 'strength', name: 'Krafttraining', icon: 'dumbbell' },
  { key: 'cardio', name: 'Kardio (Geräte)', icon: 'heart-pulse' },
  { key: 'functional', name: 'Functional', icon: 'flame' },
  { key: 'mat', name: 'Matte / Core', icon: 'square' },
  { key: 'mobility', name: 'Mobility', icon: 'person-standing' },
  { key: 'running', name: 'Laufen', icon: 'footprints' },
  { key: 'cycling', name: 'Radfahren', icon: 'bike' },
  { key: 'swimming', name: 'Schwimmen', icon: 'waves' },
  { key: 'hiking', name: 'Wandern', icon: 'mountain' },
  { key: 'walking', name: 'Spaziergang', icon: 'trees' },
  { key: 'bouldering', name: 'Bouldern', icon: 'mountain-snow' },
  { key: 'climbing', name: 'Klettern', icon: 'mountain-snow' },
  { key: 'tennis', name: 'Tennis', icon: 'circle-dot' },
  { key: 'table_tennis', name: 'Tischtennis', icon: 'circle-dot' },
  { key: 'badminton', name: 'Badminton', icon: 'feather' },
  { key: 'yoga', name: 'Yoga', icon: 'flower' },
  { key: 'class', name: 'Kurs', icon: 'users' },
  { key: 'other', name: 'Sonstiges', icon: 'sparkles' },
] as const;

export type SportKey = (typeof SPORT_TYPES)[number]['key'];
/** The symbols of the list; the app's icon set must contain each (checked where it is shown). */
export type SportIcon = (typeof SPORT_TYPES)[number]['icon'];

/** How a training shows its sport; `key` is always the stored one. */
export interface SportTypeView {
  key: string;
  name: string;
  icon: SportIcon;
  /** False for a key of a newer app version: it shows as "Sonstiges". */
  known: boolean;
}

const BY_KEY: ReadonlyMap<string, (typeof SPORT_TYPES)[number]> = new Map(
  SPORT_TYPES.map((sport) => [sport.key, sport]),
);
/** "Sonstiges", the last entry (the tuple type pins it to the key 'other'). */
const OTHER: { key: 'other'; name: string; icon: SportIcon } = SPORT_TYPES[17];

export function isSportKey(key: string): key is SportKey {
  return BY_KEY.has(key);
}

/**
 * AC-011: a key this version does not know (from a newer one) shows with name and symbol of
 * "Sonstiges" and keeps its key, so a change sends it back unchanged.
 */
export function sportType(key: string): SportTypeView {
  const sport = BY_KEY.get(key);
  return sport
    ? { key, name: sport.name, icon: sport.icon, known: true }
    : { key, name: OTHER.name, icon: OTHER.icon, known: false };
}
