/**
 * The name of a day in the Tagesleiste. It starts with the visible text in its visible order
 * ("Mo 21", spec 0194, REQ-009, Y11-10), names the date once with its month, the shown entry and
 * the further ones as words ("1 weiterer" for "+1"), the kinds, and the trips touching the day
 * (spec 0205, REQ-005, Y12-05): "Fr 25. Dezember, Bouldern: Aktivität; Ganzer Haushalt unterwegs".
 */
export function dayStripLabel(props: {
  /** The visible head: "Mo", or "Heute" on a wide tile. */
  head: string;
  /** The day of the month, "21". */
  day: string;
  month: string;
  /** The tile's entry or "frei"; the phone's column shows none. */
  title?: string;
  /** Further entries of the day, "+1" on the tile. */
  more: number;
  kinds: string;
  trips: readonly string[];
}): string {
  const more = props.more === 1 ? '1 weiterer' : props.more > 1 ? `${props.more} weitere` : '';
  const seen = [`${props.head} ${props.day}. ${props.month}`, props.title, more]
    .filter(Boolean)
    .join(', ');
  const trips = props.trips.length > 0 ? `; ${props.trips.join(', ')}` : '';
  return `${seen}: ${props.kinds || 'nichts geplant'}${trips}`;
}
